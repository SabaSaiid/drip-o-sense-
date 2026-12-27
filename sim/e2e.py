"""End to end on this computer: virtual devices -> real Mosquitto broker -> real hub -> HTTP API.

Each virtual device runs the firmware alarm code on a simulated bag, 60 times faster than life.
"""
import json
import os
import pathlib
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request
from http.cookiejar import CookieJar

import paho.mqtt.client as mqtt

from core import BITS, Monitor, ROOT
from plant import HZ, trace

MQTT_PORT, HTTP_PORT = 18830, 18080
BEDS = [("DS-0001", "B-1", 60, 100, None), ("DS-0002", "B-2", 400, 100, 600), ("DS-0003", "B-3", 450, 80, None)]
MOSQUITTO = shutil.which("mosquitto")


def _wait_port(host, port, timeout_s=10.0):
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        with socket.socket() as sock:
            sock.settimeout(0.25)
            if sock.connect_ex((host, port)) == 0:
                return
        time.sleep(0.1)
    raise TimeoutError(f"Timed out waiting for {host}:{port}")


def main():
    if not MOSQUITTO:
        raise RuntimeError("mosquitto binary not found in PATH")
    tmp = pathlib.Path(tempfile.mkdtemp())
    (tmp / "mosquitto.conf").write_text(f"listener {MQTT_PORT} 127.0.0.1\nallow_anonymous true\n", encoding="utf-8")
    env = {**os.environ, "DS_DB": str(tmp / "e2e.db"), "DS_PORT": str(HTTP_PORT),
           "DS_MQTT_URL": f"mqtt://127.0.0.1:{MQTT_PORT}", "DS_PASSWORD": "e2e-password-only"}
    procs = []
    client = None
    try:
        procs.append(subprocess.Popen([MOSQUITTO, "-c", str(tmp / "mosquitto.conf")], stderr=subprocess.DEVNULL))
        _wait_port("127.0.0.1", MQTT_PORT)
        subprocess.run(["node", "src/add-user.ts", "admin", "admin"], cwd=ROOT / "hub", env=env, check=True,
                       capture_output=True)
        procs.append(subprocess.Popen(["node", "src/main.ts"], cwd=ROOT / "hub", env=env,
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        _wait_port("127.0.0.1", HTTP_PORT)
        web = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))

        def call(path, body=None):
            req = urllib.request.Request(f"http://127.0.0.1:{HTTP_PORT}/api{path}",
                                         data=None if body is None else json.dumps(body).encode(),
                                         headers={"content-type": "application/json"} if body is not None else {})
            with web.open(req, timeout=5) as res:
                return json.load(res)

        call("/login", {"username": "admin", "password": env["DS_PASSWORD"]})
        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        client.connect("127.0.0.1", MQTT_PORT)
        client.loop_start()
        devices = []
        for serial, label, ml0, rate, block in BEDS:
            dev = call("/admin/devices", {"serial": serial})["id"]
            bed = call("/admin/beds", {"label": label, "deviceId": dev})["id"]
            call(f"/beds/{bed}/infusions", {"profileId": 1, "expectedMlH": rate})
            t, load, _, _ = trace(1800, ml0=ml0, ml_h=rate, block_at=block, seed=bed)
            devices.append({"serial": serial, "m": Monitor(0, rate), "t": t, "load": load, "prev": 0, "seq": 0})

        for second in range(1800):
            for d in devices:
                for i in range(second * HZ, (second + 1) * HZ):
                    d["m"].sample(d["load"][i], d["t"][i])
                d["m"].tick(d["t"][(second + 1) * HZ - 1])
                r = d["m"].read()
                changed = r["alarms"] ^ d["prev"]
                for name, bit in BITS.items():
                    if changed & bit:
                        d["seq"] += 1
                        client.publish(f"ds/{d['serial']}/alarm", json.dumps(
                            {"v": 1, "seq": d["seq"], "type": name, "at": 0, "active": bool(r["alarms"] & bit)}), qos=1)
                d["prev"] = r["alarms"]
                if second % 60 == 59:
                    client.publish(f"ds/{d['serial']}/state", json.dumps(
                        {"v": 1, "at": 0, "volumeMl": round(r["volume_ml"], 1),
                         "rateMlH": round(r["rate_ml_h"], 1) if r["rate_valid"] else None,
                         "minutesLeft": round(r["minutes_left"]) if r["minutes_left"] >= 0 else None,
                         "state": "alarm" if r["alarms"] & ~BITS["disturbed"] else "monitoring", "battery": 90}))
            if second % 60 == 59:
                time.sleep(0.05)
        time.sleep(1)
        beds = {b["label"]: sorted(a["type"] for a in b["alarms"]) for b in call("/beds")}
        history = call("/alarms")
        expected = {"B-1": "nearly_empty", "B-2": "no_flow"}
        ok = all(kind in beds[label] for label, kind in expected.items()) and beds["B-3"] == []
        res = {"simulated": True, "passed": ok, "open_alarms": beds, "alarm_events_logged": len(history)}
        out_path = ROOT / "results/e2e.json"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(res, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(res))
        raise SystemExit(0 if ok else 1)
    finally:
        if client is not None:
            client.disconnect()
            client.loop_stop()
        for p in procs:
            p.terminate()
        for p in procs:
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait(timeout=5)
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
