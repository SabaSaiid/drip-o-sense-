import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE_NAME = "ds_session";
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h shift session

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  }).toString("hex");
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!n || !r || !p || !salt || !expectedHex) return false;

  const actual = scryptSync(password, salt, KEYLEN, { N: n, r, p });
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function createSessionToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: hashSessionToken(raw) };
}

export function hashSessionToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

// Simple in-memory login lockout tracker (per username+IP)
interface AttemptState {
  count: number;
  lockedUntil: number;
}

export class LoginLockoutTracker {
  private attempts = new Map<string, AttemptState>();
  private readonly maxAttempts = 5;
  private readonly lockMs = 5 * 60 * 1000;

  isLocked(key: string, nowMs = Date.now()): boolean {
    const entry = this.attempts.get(key);
    if (!entry) return false;
    if (entry.lockedUntil > nowMs) return true;
    if (entry.lockedUntil !== 0 && entry.lockedUntil <= nowMs) {
      this.attempts.delete(key);
    }
    return false;
  }

  recordFailure(key: string, nowMs = Date.now()): void {
    const cur = this.attempts.get(key) ?? { count: 0, lockedUntil: 0 };
    cur.count += 1;
    if (cur.count >= this.maxAttempts) {
      cur.lockedUntil = nowMs + this.lockMs;
    }
    this.attempts.set(key, cur);
  }

  recordSuccess(key: string): void {
    this.attempts.delete(key);
  }
}
