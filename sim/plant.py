"""Model of a hanging bag, a gravity drip and the load cell. All coefficients are assumptions, not measurements."""
import numpy as np

from core import PARAMS

SENSOR = PARAMS["sensor"]
HZ = PARAMS["alarm"]["sample_hz"]


def trace(duration_s, ml0=500.0, ml_h=100.0, profile=0, seed=0, head_droop=0.10, block_at=None,
          temp_c_per_h=0.0, knocks_per_h=0.0, sway_g=0.0, rate_step=None):
    """Return (time, load grams, true volume mL, true rate mL/h) sampled at HZ.

    head_droop: fraction of flow lost between a full and an empty bag as the fluid column drops.
    """
    rng = np.random.default_rng(seed)
    p = PARAMS["profiles"][profile]
    n = int(duration_s * HZ)
    t = np.arange(n) / HZ
    vol = np.empty(n)
    rate = np.empty(n)
    v = ml0
    for i in range(n):
        r = ml_h * (1 - head_droop * (1 - v / p["nominal_ml"]))
        if rate_step and t[i] >= rate_step[0]:
            r *= rate_step[1]
        if (block_at is not None and t[i] >= block_at) or v <= 0:
            r = 0.0
        vol[i], rate[i] = v, r
        v = max(0.0, v - r / 3600 / HZ)

    if n == 0:
        empty = np.array([], dtype=float)
        return empty, empty, empty, empty
    base_load = p["empty_g"] + vol * p["density"]
    load = base_load + rng.normal(0, SENSOR["noise_g_rms"], n)
    load += SENSOR["temp_drift_g_per_c"] * temp_c_per_h * t / 3600
    load += SENSOR["creep_fraction"] * base_load[0] * (1 - np.exp(-t / SENSOR["creep_tau_s"]))
    load += sway_g * np.sin(2 * np.pi * 0.9 * t)
    for _ in range(rng.poisson(knocks_per_h * duration_s / 3600)):
        start = rng.integers(0, n)
        k = np.arange(min(n - start, 4 * HZ))
        load[start:start + k.size] += rng.uniform(15, 120) * np.exp(-k / HZ) * np.cos(2 * np.pi * 1.3 * k / HZ)
    q = SENSOR["quantum_g"]
    return t, np.round(load / q) * q, vol, rate
