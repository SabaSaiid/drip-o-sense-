"""Loads the firmware's C++ alarm logic so simulations exercise the real code."""
import ctypes as C
import json
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parents[1]
PARAMS = json.loads((ROOT / "design/params.json").read_text())
CORE = ROOT / "firmware/components/core"
LIB = ROOT / "build/libdscore.so"

BITS = {"nearly_empty": 1, "critical_empty": 2, "no_flow": 4, "fast_flow": 8, "sensor_fault": 16,
        "low_battery": 32, "disturbed": 64}


def _build():
    sources = [CORE / "src/monitor.cpp", CORE / "src/capi.cpp"]
    deps = sources + list((CORE / "include/ds").glob("*.h"))
    if LIB.exists() and LIB.stat().st_mtime > max(p.stat().st_mtime for p in deps):
        return
    LIB.parent.mkdir(exist_ok=True)
    subprocess.run(["g++", "-std=c++17", "-O2", "-shared", "-fPIC", f"-I{CORE / 'include'}", *map(str, sources),
                    "-o", str(LIB)], check=True)


_build()
_lib = C.CDLL(str(LIB))
_lib.ds_new.restype = C.c_void_p
for name, args in {"ds_free": [], "ds_start": [C.c_int, C.c_float, C.c_float, C.c_double],
                   "ds_sample": [C.c_float, C.c_double], "ds_tick": [C.c_double], "ds_battery": [C.c_int],
                   "ds_ack": [C.c_double], "ds_buzzer": [C.c_double], "ds_read": [C.POINTER(C.c_float)]}.items():
    getattr(_lib, name).argtypes = [C.c_void_p, *args]


class Monitor:
    def __init__(self, profile=0, expected=100.0, low=PARAMS["alarm"]["low_ml"], now=0.0):
        self._m = _lib.ds_new()
        self._out = (C.c_float * 5)()
        _lib.ds_start(self._m, profile, expected, low, now)

    def __del__(self):
        _lib.ds_free(self._m)

    def sample(self, grams, now):
        _lib.ds_sample(self._m, grams, now)

    def tick(self, now):
        _lib.ds_tick(self._m, now)

    def read(self):
        _lib.ds_read(self._m, self._out)
        v, r, m, valid, alarms = self._out
        return {"volume_ml": v, "rate_ml_h": r, "minutes_left": m, "rate_valid": bool(valid), "alarms": int(alarms)}
