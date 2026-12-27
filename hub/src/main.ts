import { readFileSync } from 'node:fs';
import mqtt from 'mqtt';
import { buildApp } from './app.ts';
import { openDb } from './db.ts';
import { Ingest } from './ingest.ts';

const env = process.env;
const db = openDb(env.DS_DB ?? 'drip-sense.db');
const ingest = new Ingest(db);

const client = mqtt.connect(env.DS_MQTT_URL ?? 'mqtt://127.0.0.1:1883', {
  username: env.DS_MQTT_USER, password: env.DS_MQTT_PASSWORD,
  ca: env.DS_MQTT_CA ? readFileSync(env.DS_MQTT_CA) : undefined,
});
client.on('connect', () => client.subscribe(['ds/+/state', 'ds/+/alarm', 'ds/+/status'], { qos: 1 }, (err) => {
  if (err) console.error('mqtt subscribe:', err.message);
}));
client.on('message', (topic, payload) => {
  if (payload.length > 4096) return;
  try { ingest.handle(topic, payload.toString('utf8')); }
  catch (err) { console.error('ingest:', err instanceof Error ? err.message : err); }
});
client.on('error', (error) => console.error('mqtt:', error.message));

const app = buildApp(db, ingest,
  (serial, config) => client.publish(`ds/${serial}/config`, config === null ? '' : JSON.stringify(config), { qos: 1, retain: true }, (err) => {
    if (err) console.error('mqtt publish:', err.message);
  }),
  env.DS_HTTPS === '1');
const pruneTimer = setInterval(() => ingest.prune(), 86_400_000);
pruneTimer.unref();
ingest.prune();

let closing = false;
const shutdown = async () => {
  if (closing) return;
  closing = true;
  clearInterval(pruneTimer);
  client.end(true);
  await app.close().catch(() => {});
  db.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

await app.listen({ port: Number(env.DS_PORT ?? 8080), host: env.DS_HOST ?? '127.0.0.1' });
console.log(`hub listening on ${env.DS_HOST ?? '127.0.0.1'}:${env.DS_PORT ?? 8080}`);
