"""Loads the firmware's C++ alarm logic so simulations exercise the real code."""
import ctypes as C
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
PARAMS_PATH = ROOT / "design/params.json"
PARAMS = json.loads(PARAMS_PATH.read_text(encoding="utf-8"))
CORE = ROOT / "firmware/components/core"
EXT = ".dll" if sys.platform == "win32" else ".dylib" if sys.platform == "darwin" else ".so"
LIB = ROOT / f"build/libdscore{EXT}"

BITS = {"nearly_empty": 1, "critical_empty": 2, "no_flow": 4, "fast_flow": 8, "sensor_fault": 16,
        "low_battery": 32, "disturbed": 64}

_lib = None


def _build():
    sources = [CORE / "src/monitor.cpp", CORE / "src/capi.cpp"]
    deps = sources + [PARAMS_PATH] + list((CORE / "include/ds").glob("*.h"))
    if LIB.exists() and LIB.stat().st_mtime > max(p.stat().st_mtime for p in deps):
        return
    if PARAMS_PATH.stat().st_mtime > (CORE / "include/ds/params.h").stat().st_mtime:
        subprocess.run([sys.executable, str(ROOT / "tools/gen_params.py")], check=True)
    LIB.parent.mkdir(exist_ok=True)
    cmd = ["g++", "-std=c++17", "-O2", "-shared"]
    if sys.platform != "win32":
        cmd.append("-fPIC")
    cmd += [f"-I{CORE / 'include'}", *map(str, sources), "-o", str(LIB)]
    subprocess.run(cmd, check=True)


def _load_lib():
    global _lib
    if _lib is not None:
        return _lib
    _build()
    lib = C.CDLL(str(LIB))
    lib.ds_new.restype = C.c_void_p
    for name, args in {"ds_free": [], "ds_start": [C.c_int, C.c_float, C.c_float, C.c_double],
                       "ds_sample": [C.c_float, C.c_double], "ds_tick": [C.c_double], "ds_battery": [C.c_int],
                       "ds_ack": [C.c_double], "ds_buzzer": [C.c_double], "ds_read": [C.POINTER(C.c_float)]}.items():
        getattr(lib, name).argtypes = [C.c_void_p, *args]
    _lib = lib
    return lib


class Monitor:
    def __init__(self, profile=0, expected=100.0, low=PARAMS["alarm"]["low_ml"], now=0.0):
        self._lib = _load_lib()
        self._m = self._lib.ds_new()
        self._out = (C.c_float * 5)()
        self._lib.ds_start(self._m, profile, expected, low, now)

    def __del__(self):
        m = getattr(self, "_m", None)
        lib = getattr(self, "_lib", None)
        if m and lib:
            lib.ds_free(m)
            self._m = None

    def sample(self, grams, now):
        self._lib.ds_sample(self._m, grams, now)

    def tick(self, now):
        self._lib.ds_tick(self._m, now)

    def read(self):
        self._lib.ds_read(self._m, self._out)
        v, r, m, valid, alarms = self._out
        return {"volume_ml": v, "rate_ml_h": r, "minutes_left": m, "rate_valid": bool(valid), "alarms": int(alarms)}
