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
    idf = ["idf.py", "-C", str(ROOT / "firmware"), "-B", str(BUILD), "-D", f"SDKCONFIG={BUILD}/sdkconfig",
           "-D", "SDKCONFIG_DEFAULTS=sdkconfig.defaults;sdkconfig.sim"]
    subprocess.run([*idf, "build"], check=True, capture_output=True)
    subprocess.run(["esptool.py", "--chip", "esp32", "merge_bin", "-o", "flash.bin", "--fill-flash-size", "4MB",
                    "@flash_args"], cwd=BUILD, check=True, capture_output=True)
    with LOG.open("w") as log:
        qemu = subprocess.Popen(["qemu-system-xtensa", "-nographic", "-no-reboot", "-machine", "esp32", "-drive",
                                 f"file={BUILD}/flash.bin,if=mtd,format=raw"], stdout=log, stderr=log,
                                stdin=subprocess.DEVNULL)
        try:
            end = time.time() + 120
            while time.time() < end and "SIM DONE" not in LOG.read_text(errors="ignore") and qemu.poll() is None:
                time.sleep(1)
        finally:
            qemu.terminate()
    text = LOG.read_text(errors="ignore")
    events = [(int(t), name) for t, name in re.findall(r"t=(\d+) alarm (\w+) raised", text)]
    raised = {name for _, name in events}
    res = {"simulated": True, "booted": "SIM DONE" in text, "alarms": events,
           "passed": "SIM DONE" in text and {"no_flow", "nearly_empty", "critical_empty"} <= raised
           and "fast_flow" not in raised and "Guru Meditation" not in text}
    (ROOT / "results/qemu.json").write_text(json.dumps(res) + "\n")
    print(json.dumps(res))
    raise SystemExit(0 if res["passed"] else 1)


if __name__ == "__main__":
    main()
