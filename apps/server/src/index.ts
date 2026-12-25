import http from 'node:http';
import { createApp } from './app.js';
import { disconnectPrisma, getPrismaClient } from './config/database.js';
import { env } from './config/env.js';
import { createPrismaOrderRepository } from './repositories/order.repository.js';
import { createOrderSimulator, isSimulatorEnabledByEnv } from './simulator/order-simulator.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = http.createServer(app);
const simulator = isSimulatorEnabledByEnv()
  ? createOrderSimulator(createPrismaOrderRepository(getPrismaClient()))
  : null;

let isShuttingDown = false;

function shutdown(signal: string): void {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info('Shutting down server', { signal });
  simulator?.stop();

  server.close(async (err) => {
    await disconnectPrisma().catch((dbErr: unknown) => {
      logger.error('Error while disconnecting Prisma', {
        error: dbErr instanceof Error ? dbErr.message : String(dbErr),
      });
    });

    if (err) {
      logger.error('Error while closing HTTP server', { error: err.message });
      process.exit(1);
    }
    logger.info('HTTP server closed cleanly');
    process.exit(0);
  });

  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    reason: reason instanceof Error ? reason.message : String(reason),
  });
  shutdown('unhandledRejection');
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { error: err.message, stack: err.stack });
  process.exit(1);
});

server.on('error', (err) => {
  logger.error('HTTP server failed to start', { error: err.message });
  process.exit(1);
});

server.listen(env.PORT, env.HOST, () => {
  simulator?.start();
  logger.info('Twiggy Genie server started', {
    host: env.HOST,
    port: env.PORT,
    environment: env.NODE_ENV,
    healthUrl: `http://localhost:${env.PORT}/api/health`,
  });
});
