"""ngspice: buzzer driver, and whether the 3.3 V rail survives a Wi-Fi current burst. Component models are assumed."""
import json
import re
import subprocess
import tempfile
import pathlib

from core import ROOT


def spice(text):
    with tempfile.NamedTemporaryFile("w", suffix=".cir", delete=False) as f:
        f.write(text)
    out = subprocess.run(["ngspice", "-b", f.name], capture_output=True, text=True).stdout
    pathlib.Path(f.name).unlink()
    return {k: float(v) for k, v in re.findall(r"^(\w+)\s*=\s*([-+0-9.eE]+)", out, re.M)}


def rail(v_source, dropout, r_source=0.15):
    """Minimum of the 3.3 V rail during a 500 mA burst. Regulator: ideal 3.3 V limited by its dropout."""
    return spice(f"""regulator
V1 src 0 {v_source}
RS src vin {r_source}
CIN vin 0 100u
Breg raw 0 V = min(3.3, V(vin) - {dropout} - 0.1*I(Vsense))
Vsense raw out 0
COUT out 0 220u
ILOAD out 0 PULSE(0.08 0.5 1m 10u 10u 3m 10m)
.control
tran 5u 8m
meas tran vmin min v(out) from=1m to=6m
quit
.endc
.end
""")["vmin"]


def main():
    spice_dir = ROOT / "sim/spice"
    fixed = spice((spice_dir / "buzzer.cir").read_text())
    bare = spice((spice_dir / "buzzer_no_diode.cir").read_text())
    brownout = 3.0  # ESP32 module minimum supply
    cases = {"original: AMS1117 fed 4.6 V": (4.6, 1.1), "LDO from full cell 4.2 V": (4.2, 0.25),
             "LDO from nominal cell 3.7 V": (3.7, 0.25), "LDO from low cell 3.45 V": (3.45, 0.25),
             "LDO from empty cell 3.2 V": (3.2, 0.25)}
    rails = {name: round(rail(*args), 3) for name, args in cases.items()}
    res = {"simulated": True,
           "buzzer": {"on_current_mA": round(abs(fixed["i_on"]) * 1000, 1), "vce_sat_V": round(fixed["vce_sat"], 3),
                      "peak_V_with_diode": round(fixed["v_peak"], 1), "peak_V_without_diode": round(bare["v_peak"], 1)},
           "rail_min_V": rails, "rail_ok": {k: v >= brownout for k, v in rails.items()}}
    (ROOT / "results/circuit.json").write_text(json.dumps(res, indent=2) + "\n")
    print(json.dumps(res))


if __name__ == "__main__":
    main()
