import { buildApp } from './app.js';
import { type AppConfig, ConfigError, parseEnv } from './config/env.js';
import { createPrismaClient } from './lib/prisma.js';

/** Force exit if in-flight requests have not finished by then. */
const SHUTDOWN_TIMEOUT_MS = 10_000;

/** Cleanup job (ADR 031): first run a minute after start, then every hour. */
const CLEANUP_FIRST_RUN_MS = 60_000;
const CLEANUP_INTERVAL_MS = 60 * 60_000;

function loadConfig(): AppConfig {
  try {
    return parseEnv(process.env);
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`${error.message}\nSee backend/.env.example for every variable.`);
      process.exit(1);
    }
    throw error;
  }
}

const config = loadConfig();
const prisma = createPrismaClient(config.databaseUrl);
const app = buildApp(config, { prisma });

let shuttingDown = false;
let cleanupRun: Promise<void> | null = null;

function runCleanup(): void {
  if (shuttingDown || cleanupRun) return; // never two runs at once from this process
  cleanupRun = app.cleanup
    .run()
    .then((report) => app.log.info({ cleanup: report }, 'cleanup finished'))
    .catch((error: unknown) => app.log.error({ err: error }, 'cleanup failed'))
    .finally(() => {
      cleanupRun = null;
    });
}

// Timers are unref'd: they never keep the process alive on their own.
const cleanupTimers = {
  first: setTimeout(runCleanup, CLEANUP_FIRST_RUN_MS).unref(),
  hourly: setInterval(runCleanup, CLEANUP_INTERVAL_MS).unref(),
};

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, 'shutting down');

  const forceExit = setTimeout(() => {
    app.log.error('graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  clearTimeout(cleanupTimers.first);
  clearInterval(cleanupTimers.hourly);

  try {
    await app.close(); // stops accepting connections, waits for in-flight requests
    await cleanupRun; // a running cleanup finishes before the database connection closes
    await prisma.$disconnect();
    app.log.info('shutdown complete');
  } catch (error) {
    app.log.error({ err: error }, 'error during shutdown');
    process.exitCode = 1;
  } finally {
    clearTimeout(forceExit);
  }
}

// `on`, not `once`: Ctrl+C under `tsx watch` delivers SIGINT twice (terminal + tsx relay).
// Repeated signals are ignored while shutting down; the timeout above still bounds it.
process.on('SIGINT', (signal) => void shutdown(signal));
process.on('SIGTERM', (signal) => void shutdown(signal));

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.fatal({ err: error }, 'failed to start');
  await prisma.$disconnect();
  process.exit(1);
}
