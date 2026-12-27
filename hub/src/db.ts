import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { argon2Sync, randomBytes, timingSafeEqual } from 'node:crypto';

const MIGRATIONS = new URL('../migrations/', import.meta.url);
const PARAMS = new URL('../../design/params.json', import.meta.url);

export function openDb(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)');
  for (const name of readdirSync(MIGRATIONS).sort()) {
    if (db.prepare('SELECT 1 FROM schema_migrations WHERE name = ?').get(name)) continue;
    db.exec(`BEGIN; ${readFileSync(new URL(name, MIGRATIONS), 'utf8')}; COMMIT;`);
    db.prepare('INSERT INTO schema_migrations VALUES (?)').run(name);
  }
  if (!db.prepare('SELECT 1 FROM container_profiles').get()) {
    // Ids match the firmware's profile index plus one.
    const add = db.prepare('INSERT INTO container_profiles VALUES (?, ?, ?, ?, ?)');
    JSON.parse(readFileSync(PARAMS, 'utf8')).profiles.forEach((p: any, i: number) =>
      add.run(i + 1, p.name, p.nominal_ml, p.empty_g, p.density));
  }
  return db;
}

const ARGON = { parallelism: 1, tagLength: 32, memory: 19456, passes: 2 };

export function hashPassword(password: string, salt = randomBytes(16)): string {
  const hash = argon2Sync('argon2id', { ...ARGON, message: password, nonce: salt });
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function checkPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  const again = hashPassword(password, Buffer.from(salt, 'hex')).split(':')[1];
  return timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(again, 'hex'));
}

export function addUser(db: DatabaseSync, username: string, password: string, role: 'nurse' | 'admin') {
  if (password.length < 10) throw new Error('password must be at least 10 characters');
  db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)')
    .run(username, hashPassword(password), role);
}
