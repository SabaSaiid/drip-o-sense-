import { loadConfig } from "./config.js";
import { openDatabase, seedIfEmpty } from "./db.js";
import { buildHubApp } from "./app.js";

async function main() {
  const cfg = loadConfig();
  const db = openDatabase(cfg.databasePath);
  seedIfEmpty(db, cfg);

  const { app, runtime } = await buildHubApp({ db, cfg });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, "Shutting down Drip-Sense hub");
    runtime.stop();
    await app.close().catch(() => {});
    db.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  try {
    await app.listen({ port: cfg.port, host: cfg.host });
  } catch (err) {
    await app.close().catch(() => {});
    db.close();
    throw err;
  }
  runtime.start();
  app.log.info(
    {
      url: `http://${cfg.host}:${cfg.port}`,
      ingestMode: cfg.ingestMode,
      simulatorEnabled: cfg.simulatorEnabled,
    },
    "Drip-Sense Hub ready (prototype — not for patient use)",
  );
}

main().catch((err) => {
  console.error("Failed to start Drip-Sense Hub:", err);
  process.exit(1);
});
