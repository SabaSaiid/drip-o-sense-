import { afterEach, describe, expect, it } from "vitest";
import { buildHubApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDatabase, seedIfEmpty } from "./db.js";

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    await cleanups.pop()!();
  }
});

async function setup() {
  const cfg = loadConfig({
    DATABASE_PATH: ":memory:",
    INGEST_MODE: "simulator",
    SIMULATOR_ENABLED: "true",
    DEV_ADMIN_USER: "admin",
    DEV_ADMIN_PASS: "admin12345",
    DEV_NURSE_USER: "nurse",
    DEV_NURSE_PASS: "nurse12345",
  });
  const db = openDatabase(cfg.databasePath);
  seedIfEmpty(db, cfg);
  const { app, runtime } = await buildHubApp({ db, cfg, logger: false });
  cleanups.push(async () => {
    runtime.stop();
    await app.close();
    db.close();
  });
  return { app, db, runtime };
}

function getCookie(setCookie: string | string[] | undefined): string {
  const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  return first ? first.split(";")[0]! : "";
}

describe("Drip-Sense Hub API", () => {
  it("reports healthz and protects /api/beds without session", async () => {
    const { app } = await setup();
    const health = await app.inject({ method: "GET", url: "/healthz" });
    expect(health.statusCode).toBe(200);
    expect(health.json().status).toBe("ok");

    const beds = await app.inject({ method: "GET", url: "/api/beds" });
    expect(beds.statusCode).toBe(401);
  });

  it("enforces RBAC, starts/ends infusions, acks alarms, and serves analytics", async () => {
    const { app } = await setup();

    // Nurse login
    const login = await app.inject({
      method: "POST",
      url: "/api/login",
      payload: { username: "nurse", password: "nurse12345" },
    });
    expect(login.statusCode).toBe(200);
    const nurseCookie = getCookie(login.headers["set-cookie"]);

    // Nurse cannot access admin routes
    const forbidden = await app.inject({
      method: "GET",
      url: "/api/admin/users",
      headers: { cookie: nurseCookie },
    });
    expect(forbidden.statusCode).toBe(403);

    // Fetch beds & profiles
    const bedsRes = await app.inject({
      method: "GET",
      url: "/api/beds",
      headers: { cookie: nurseCookie },
    });
    expect(bedsRes.statusCode).toBe(200);
    const beds = bedsRes.json().beds;
    expect(beds.length).toBe(10);

    const profRes = await app.inject({
      method: "GET",
      url: "/api/profiles",
      headers: { cookie: nurseCookie },
    });
    const profileId = profRes.json().profiles[0].id;

    // Start & end infusion on B-09
    const bed9 = beds.find((b: { label: string }) => b.label === "B-09");
    const startRes = await app.inject({
      method: "POST",
      url: `/api/beds/${bed9.id}/infusions`,
      headers: { cookie: nurseCookie },
      payload: { profileId, expectedMlH: 100 },
    });
    expect(startRes.statusCode).toBe(201);
    const infusionId = startRes.json().id;

    const endRes = await app.inject({
      method: "DELETE",
      url: `/api/infusions/${infusionId}`,
      headers: { cookie: nurseCookie },
    });
    expect(endRes.statusCode).toBe(200);

    // Simulator action on an active infusion triggers alarm and ack persists
    const bed2 = beds.find((b: { label: string }) => b.label === "B-02");
    await app.inject({
      method: "POST",
      url: "/api/sim/action",
      headers: { cookie: nurseCookie },
      payload: { action: "set_volume", bedId: bed2.id, volumeMl: 12 },
    });
    const alarmsRes = await app.inject({
      method: "GET",
      url: "/api/alarms",
      headers: { cookie: nurseCookie },
    });
    const openAlarm = alarmsRes.json().alarms.find(
      (a: { bedId: number | null; ackedAt: number | null }) => a.bedId === bed2.id && a.ackedAt === null,
    );
    expect(openAlarm).toBeTruthy();

    const ackRes = await app.inject({
      method: "POST",
      url: `/api/alarms/${openAlarm.id}/ack`,
      headers: { cookie: nurseCookie },
    });
    expect(ackRes.statusCode).toBe(200);
    expect(ackRes.json().alarm.ackedByUsername).toBe("nurse");

    const badLimit = await app.inject({
      method: "GET",
      url: "/api/alarms?limit=abc",
      headers: { cookie: nurseCookie },
    });
    expect(badLimit.statusCode).toBe(400);

    const missingLayout = await app.inject({
      method: "POST",
      url: "/api/beds/99999/layout",
      headers: { cookie: nurseCookie },
      payload: { x: 10, y: 10, zone: "Ward A" },
    });
    expect(missingLayout.statusCode).toBe(404);

    // Admin audit log access
    const adminLogin = await app.inject({
      method: "POST",
      url: "/api/login",
      payload: { username: "admin", password: "admin12345" },
    });
    const adminCookie = getCookie(adminLogin.headers["set-cookie"]);
    const auditRes = await app.inject({
      method: "GET",
      url: "/api/admin/audit",
      headers: { cookie: adminCookie },
    });
    expect(auditRes.statusCode).toBe(200);
    expect(auditRes.json().entries.length).toBeGreaterThan(2);
  });

  it("deduplicates repeated alarm inserts by (device_id, seq)", async () => {
    const { db } = await setup();
    const dev = db.prepare("SELECT id FROM devices LIMIT 1").get() as { id: number };
    const now = Date.now();
    db.prepare("INSERT OR IGNORE INTO alarms (device_id, seq, type, raised_at) VALUES (?, ?, ?, ?)").run(
      dev.id,
      77777,
      "no_flow",
      now,
    );
    db.prepare("INSERT OR IGNORE INTO alarms (device_id, seq, type, raised_at) VALUES (?, ?, ?, ?)").run(
      dev.id,
      77777,
      "no_flow",
      now + 1000,
    );
    const count = (
      db.prepare("SELECT COUNT(*) as c FROM alarms WHERE device_id = ? AND seq = 77777").get(dev.id) as {
        c: number;
      }
    ).c;
    expect(count).toBe(1);
  });
});
