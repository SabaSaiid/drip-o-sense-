import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addUser, openDb } from '../src/db.ts';
import { Ingest } from '../src/ingest.ts';
import { buildApp } from '../src/app.ts';

async function setup() {
  const db = openDb(':memory:');
  let now = 1_800_000_000_000;
  const ingest = new Ingest(db, () => now);
  const sent: any[] = [];
  const app = buildApp(db, ingest, (serial, config) => sent.push({ serial, config }));
  addUser(db, 'admin', 'admin-password', 'admin');
  addUser(db, 'nurse', 'nurse-password', 'nurse');
  const login = async (username: string) => {
    const res = await app.inject({ method: 'POST', url: '/api/login', payload: { username, password: `${username}-password` } });
    return { ds_session: res.cookies[0].value };
  };
  const admin = await login('admin');
  const dev = await app.inject({ method: 'POST', url: '/api/admin/devices', cookies: admin, payload: { serial: 'DS-0001' } });
  await app.inject({ method: 'POST', url: '/api/admin/beds', cookies: admin, payload: { label: 'B-1', deviceId: dev.json().id } });
  return { db, ingest, app, sent, admin, nurse: await login('nurse'), advance: (ms: number) => (now += ms) };
}

const state = (extra = {}) => JSON.stringify({ v: 1, at: 0, volumeMl: 200, rateMlH: 100, minutesLeft: 120, state: 'monitoring', battery: 90, ...extra });
const alarm = (active: boolean, seq = 1) => JSON.stringify({ v: 1, seq, type: 'no_flow', at: 0, active });

test('rejects requests without a session and nurse access to admin routes', async () => {
  const { app, nurse } = await setup();
  assert.equal((await app.inject('/api/beds')).statusCode, 401);
  const res = await app.inject({ method: 'POST', url: '/api/admin/devices', cookies: nurse, payload: { serial: 'X' } });
  assert.equal(res.statusCode, 403);
});

test('locks a username after five wrong passwords', async () => {
  const { app } = await setup();
  const attempt = (password: string) => app.inject({ method: 'POST', url: '/api/login', payload: { username: 'nurse', password } });
  for (let i = 0; i < 5; i++) assert.equal((await attempt('wrong')).statusCode, 401);
  assert.equal((await attempt('nurse-password')).statusCode, 403);
});

test('rejects bad and unknown-device messages', async () => {
  const { ingest } = await setup();
  assert.equal(ingest.handle('ds/DS-0001/state', 'not json'), false);
  assert.equal(ingest.handle('ds/DS-0001/state', state({ volumeMl: -5 })), false);
  assert.equal(ingest.handle('ds/UNKNOWN/state', state()), false);
  assert.equal(ingest.handle('ds/DS-0001/config', state()), false);
});

test('shows live state, marks a silent device offline', async () => {
  const { app, ingest, nurse, advance } = await setup();
  ingest.handle('ds/DS-0001/state', state());
  let [bed] = (await app.inject({ url: '/api/beds', cookies: nurse })).json();
  assert.equal(bed.online, true);
  assert.equal(bed.live.volumeMl, 200);
  advance(16_000);
  [bed] = (await app.inject({ url: '/api/beds', cookies: nurse })).json();
  assert.equal(bed.online, false);
});

test('stores a repeated alarm once, then acknowledges and clears it', async () => {
  const { app, ingest, nurse, db } = await setup();
  ingest.handle('ds/DS-0001/alarm', alarm(true));
  ingest.handle('ds/DS-0001/alarm', alarm(true));
  let history = (await app.inject({ url: '/api/alarms', cookies: nurse })).json();
  assert.equal(history.length, 1);
  const ack = () => app.inject({ method: 'POST', url: `/api/alarms/${history[0].id}/ack`, cookies: nurse });
  assert.equal((await ack()).statusCode, 200);
  assert.equal((await ack()).statusCode, 404);
  ingest.handle('ds/DS-0001/alarm', alarm(false, 2));
  history = (await app.inject({ url: '/api/alarms', cookies: nurse })).json();
  assert.ok(history[0].clearedAt);
  assert.equal(history[0].ackedBy, 'nurse');
  assert.throws(() => db.exec('DELETE FROM audit_log'), /append-only/);
});

test('starts one infusion per bed, sends config, refuses a low threshold under the floor and patient names', async () => {
  const { app, nurse, admin, sent } = await setup();
  const start = (payload: object) => app.inject({ method: 'POST', url: '/api/beds/1/infusions', cookies: nurse, payload });
  assert.equal((await start({ profileId: 1, lowMl: 5 })).statusCode, 400);
  assert.equal((await start({ profileId: 1, expectedMlH: 100 })).statusCode, 200);
  assert.equal((await start({ profileId: 1 })).statusCode, 409);
  assert.deepEqual(sent, [{ serial: 'DS-0001', config: { v: 1, profile: 0, expectedMlH: 100, lowMl: 50 } }]);
  const named = await app.inject({ method: 'POST', url: '/api/admin/beds', cookies: admin, payload: { label: 'Ramesh' } });
  assert.equal(named.statusCode, 400);
});
