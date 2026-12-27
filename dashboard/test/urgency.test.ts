import { test } from 'node:test';
import assert from 'node:assert/strict';
import { urgency, type Bed } from '../src/urgency.ts';

const bed = (extra: Partial<Bed>): Bed => ({ id: 1, label: 'B-1', serial: 'S', infusionId: 1, expectedMlH: 100,
  profile: 'x', nominalMl: 500, online: true, alarms: [], live: null, ...extra });
const alarm = (type: string) => [{ id: 1, type, raisedAt: 0, ackedAt: null }];
const left = (minutesLeft: number) => ({ volumeMl: 100, rateMlH: 100, minutesLeft, state: 'monitoring', battery: 90 });

test('orders empty, blocked, offline, then soonest to finish, then idle', () => {
  const order = [bed({ alarms: alarm('critical_empty') }), bed({ alarms: alarm('no_flow') }), bed({ online: false }),
    bed({ live: left(20) }), bed({ live: left(200) }), bed({ infusionId: null })].map(urgency);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('keeps offline active infusion above low_battery and clamps huge minutesLeft', () => {
  assert.equal(urgency(bed({ online: false, alarms: alarm('low_battery') })), 5000);
  assert.ok(urgency(bed({ live: left(100_000) })) < urgency(bed({ live: null })));
});
