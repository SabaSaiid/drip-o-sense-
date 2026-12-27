export type Alarm = { id: number; type: string; raisedAt: number; ackedAt: number | null };
export type Bed = {
  id: number; label: string; serial: string | null; infusionId: number | null; expectedMlH: number | null;
  profile: string | null; nominalMl: number | null; online: boolean; alarms: Alarm[];
  live: { volumeMl: number; rateMlH: number | null; minutesLeft: number | null; state: string; battery: number } | null;
};

export const LABELS: Record<string, string> = {
  critical_empty: 'Bag empty', nearly_empty: 'Nearly empty', no_flow: 'No flow', fast_flow: 'Flow too fast',
  sensor_fault: 'Sensor fault', low_battery: 'Low battery', disturbed: 'Disturbed',
};
const RANK: Record<string, number> = { critical_empty: 0, no_flow: 1, fast_flow: 2, sensor_fault: 3, nearly_empty: 4, low_battery: 6 };

/** Lower sorts first. A silent device during an infusion ranks with the alarms. */
export function urgency(bed: Bed): number {
  const worst = Math.min(...bed.alarms.map((a) => RANK[a.type] ?? 9), 9);
  const alarmScore = worst < 9 ? worst * 1000 : Infinity;
  const offlineScore = !bed.online && bed.infusionId ? 5000 : Infinity;
  if (alarmScore < Infinity || offlineScore < Infinity) return Math.min(alarmScore, offlineScore);
  if (bed.live?.minutesLeft != null) return 10_000 + Math.min(Math.max(0, bed.live.minutesLeft), 39_999);
  return bed.infusionId || bed.live?.state === 'monitoring' ? 50_000 : 90_000;
}

export function toneOf(bed: Bed): 'alarm' | 'offline' | 'normal' {
  if (bed.alarms.some((a) => a.type !== 'low_battery' && a.type !== 'disturbed')) return 'alarm';
  return !bed.online && bed.infusionId ? 'offline' : 'normal';
}
