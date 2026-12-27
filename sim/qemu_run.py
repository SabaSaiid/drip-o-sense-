"""Build the firmware in simulation mode, boot it in Espressif's QEMU and check the alarms it prints.

Run after `. $IDF_PATH/export.sh`. QEMU does not model the HX711, OLED or Wi-Fi, so the build uses a scripted bag.
"""
import json
import re
import subprocess
import time

from core import ROOT

BUILD = ROOT / "build/fw-sim"
LOG = ROOT / "results/qemu.log"


def main():
    LOG.parent.mkdir(parents=True, exist_ok=True)
    idf = ["idf.py", "-C", str(ROOT / "firmware"), "-B", str(BUILD), "-D", f"SDKCONFIG={BUILD}/sdkconfig",
           "-D", "SDKCONFIG_DEFAULTS=sdkconfig.defaults;sdkconfig.sim"]
    for cmd, cwd in (([*idf, "build"], None),
                     (["esptool.py", "--chip", "esp32", "merge_bin", "-o", "flash.bin", "--fill-flash-size", "4MB",
                       "@flash_args"], BUILD)):
        proc = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
        if proc.returncode != 0:
            raise RuntimeError(f"Command failed ({' '.join(cmd)}):\n{proc.stderr or proc.stdout}")
    with LOG.open("w", encoding="utf-8") as log:
        qemu = subprocess.Popen(["qemu-system-xtensa", "-nographic", "-no-reboot", "-machine", "esp32", "-drive",
                                 f"file={BUILD}/flash.bin,if=mtd,format=raw"], stdout=log, stderr=log,
                                stdin=subprocess.DEVNULL)
        try:
            end = time.time() + 120
            while time.time() < end and "SIM DONE" not in LOG.read_text(encoding="utf-8", errors="ignore") and qemu.poll() is None:
                time.sleep(1)
        finally:
            qemu.terminate()
            try:
                qemu.wait(timeout=5)
            except subprocess.TimeoutExpired:
                qemu.kill()
                qemu.wait(timeout=5)
    text = LOG.read_text(encoding="utf-8", errors="ignore")
    events = [(int(t), name) for t, name in re.findall(r"t=(\d+) alarm (\w+) raised", text)]
    raised = {name for _, name in events}
    res = {"simulated": True, "booted": "SIM DONE" in text, "alarms": events,
           "passed": "SIM DONE" in text and {"no_flow", "nearly_empty", "critical_empty"} <= raised
           and "fast_flow" not in raised and "Guru Meditation" not in text}
    (ROOT / "results/qemu.json").write_text(json.dumps(res) + "\n", encoding="utf-8")
    print(json.dumps(res))
    raise SystemExit(0 if res["passed"] else 1)


if __name__ == "__main__":
    main()
