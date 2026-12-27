// Made-up beds so the screen can be shown without a hub or hardware. Always labelled as simulated.
import type { Bed } from './urgency.ts';

const START = [430, 46, 310, 180, 495, 260, 90, 0];
const RATE = [100, 80, 125, 0, 60, 100, 150, 0];

export function demoBeds(seconds: number): Bed[] {
  return START.map((start, i) => {
    const idle = i === 7;
    const blocked = i === 3;
    const volume = Math.max(0, start - (RATE[i] * seconds * 30) / 3600); // 30 times faster than life
    const alarms = [
      ...(blocked ? [{ id: 400, type: 'no_flow', raisedAt: 0, ackedAt: null }] : []),
      ...(!idle && volume <= 50 ? [{ id: 100 + i, type: volume <= 20 ? 'critical_empty' : 'nearly_empty', raisedAt: 0, ackedAt: null }] : []),
    ];
    const online = i !== 5;
    return {
      id: i + 1, label: `B-${i + 1}`, serial: `DEMO-${i + 1}`, infusionId: idle ? null : i + 1,
      expectedMlH: RATE[i] || 100, profile: 'NS 500 bag', nominalMl: 500, online, alarms,
      live: online && !idle ? { volumeMl: volume, rateMlH: RATE[i], minutesLeft: RATE[i] ? (volume / RATE[i]) * 60 : null,
        state: alarms.length ? 'alarm' : 'monitoring', battery: 88 - i * 6 } : null,
    };
  });
}
