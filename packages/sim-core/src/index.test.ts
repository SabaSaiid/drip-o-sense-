import { describe, expect, it } from "vitest";
import {
  SimulatedDripDevice,
  estimateFlowRateMlH,
  evaluateAlarms,
} from "./index.js";

describe("estimateFlowRateMlH", () => {
  it("recovers constant outflow slope accurately", () => {
    const start = 1_700_000_000_000;
    const rate = 120; // mL/h
    const samples = Array.from({ length: 20 }, (_, i) => ({
      atMs: start + i * 15_000,
      volumeMl: 500 - (rate * i * 15_000) / 3_600_000,
    }));
    const est = estimateFlowRateMlH(samples);
    expect(est).not.toBeNull();
    expect(est!).toBeCloseTo(120, 0);
  });

  it("returns null when sample window is too short", () => {
    const start = 1_700_000_000_000;
    expect(
      estimateFlowRateMlH([
        { atMs: start, volumeMl: 500 },
        { atMs: start + 2000, volumeMl: 499.9 },
      ]),
    ).toBeNull();
  });
});

describe("evaluateAlarms", () => {
  it("never misses nearly_empty_critical at <= 20 mL regardless of disturbed state", () => {
    for (const disturbed of [false, true]) {
      for (const vol of [0, 5, 19.9, 20]) {
        const res = evaluateAlarms({
          volumeMl: vol,
          rateMlH: disturbed ? null : 80,
          expectedMlH: 80,
          battery: 90,
          disturbed,
          sensorFault: false,
          activeInfusion: true,
          noFlowDurationMs: 0,
          fastFlowDurationMs: 0,
        });
        expect(res.activeAlarms).toContain("nearly_empty");
        expect(res.activeAlarms).toContain("nearly_empty_critical");
        expect(res.state).toBe("nearly_empty_critical");
      }
    }
  });

  it("flags no_flow when window exceeds scaled threshold", () => {
    const res = evaluateAlarms({
      volumeMl: 250,
      rateMlH: 0,
      expectedMlH: 100,
      battery: 80,
      disturbed: false,
      sensorFault: false,
      activeInfusion: true,
      noFlowDurationMs: 300_000,
      fastFlowDurationMs: 0,
    });
    expect(res.activeAlarms).toContain("no_flow");
    expect(res.state).toBe("no_flow");
  });

  it("flags fast_flow above 1.5x expected after 2 minutes", () => {
    const res = evaluateAlarms({
      volumeMl: 300,
      rateMlH: 155,
      expectedMlH: 100,
      battery: 80,
      disturbed: false,
      sensorFault: false,
      activeInfusion: true,
      noFlowDurationMs: 0,
      fastFlowDurationMs: 120_000,
    });
    expect(res.activeAlarms).toContain("fast_flow");
    expect(res.state).toBe("fast_flow");
  });
});

describe("SimulatedDripDevice", () => {
  it("drains volume monotonically and raises alarms on fault injection", () => {
    const dev = new SimulatedDripDevice(
      {
        serial: "DS-T1",
        bedLabel: "T-01",
        nominalMl: 500,
        expectedMlH: 100,
        initialVolumeMl: 100,
      },
      1_700_000_000_000,
      42,
    );
    const out1 = dev.step(60_000, 1_700_000_060_000);
    expect(out1.statePayload?.volumeMl).toBeLessThan(100);

    dev.setVolume(15);
    const out2 = dev.step(5_000, 1_700_000_065_000);
    expect(out2.statePayload?.state).toBe("nearly_empty_critical");
    expect(out2.alarmEvents.some((e) => e.type === "nearly_empty_critical" && e.active)).toBe(true);

    dev.setOnline(false);
    const out3 = dev.step(5_000, 1_700_000_070_000);
    expect(out3.online).toBe(false);
    expect(out3.statePayload).toBeNull();
  });
});
