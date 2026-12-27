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
client.on('connect', () => client.subscribe(['ds/+/state', 'ds/+/alarm', 'ds/+/status'], { qos: 1 }));
client.on('message', (topic, payload) => ingest.handle(topic, payload.toString()));
client.on('error', (error) => console.error('mqtt:', error.message));

const app = buildApp(db, ingest,
  (serial, config) => client.publish(`ds/${serial}/config`, JSON.stringify(config), { qos: 1, retain: true }),
  env.DS_HTTPS === '1');
setInterval(() => ingest.prune(), 86_400_000).unref();
await app.listen({ port: Number(env.DS_PORT ?? 8080), host: env.DS_HOST ?? '127.0.0.1' });
console.log(`hub listening on ${env.DS_HOST ?? '127.0.0.1'}:${env.DS_PORT ?? 8080}`);
