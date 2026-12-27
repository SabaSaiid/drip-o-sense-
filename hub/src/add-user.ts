// Usage: DS_PASSWORD=... npm run add-user -- <username> <nurse|admin>
import { addUser, openDb } from './db.ts';

const [username, role] = process.argv.slice(2);
const password = process.env.DS_PASSWORD;
if (!username || username.trim().length === 0 || username.length > 64 || (role !== 'nurse' && role !== 'admin') || !password || password.length > 128) {
  console.error('usage: DS_PASSWORD=... npm run add-user -- <username> <nurse|admin>');
  process.exit(1);
}
addUser(openDb(process.env.DS_DB ?? 'drip-sense.db'), username.trim(), password, role);
console.log(`added ${role} ${username}`);
