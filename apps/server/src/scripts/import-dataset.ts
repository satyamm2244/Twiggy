import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { disconnectPrisma, getPrismaClient } from '../config/database.js';
import { env } from '../config/env.js';
import {
  createPrismaDatasetStore,
  DatasetValidationError,
  importDataset,
  type DatasetSourceFormat,
} from '../services/dataset.service.js';
import { logger } from '../utils/logger.js';

function resolveDefaultDataDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(currentDir, '../../../../data/raw');
}

function getPreferredFormatFromArgs(argv: string[]): DatasetSourceFormat {
  if (argv.includes('--format=csv')) return 'csv';
  return 'json';
}

async function main(): Promise<void> {
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL must be configured in .env before running dataset import.');
  }

  const dataDir = resolveDefaultDataDir();
  const preferredFormat = getPreferredFormatFromArgs(process.argv.slice(2));
  const prisma = getPrismaClient();
  const store = createPrismaDatasetStore(prisma);

  logger.info('Starting dataset import', { dataDir, preferredFormat });
  const summary = await importDataset({ dataDir, store, preferredFormat });
  logger.info('Dataset import completed', { ...summary });
}

main()
  .catch((err) => {
    if (err instanceof DatasetValidationError) {
      logger.error('Dataset validation failed', {
        issueCount: err.issues.length,
        sampleIssues: err.issues.slice(0, 20),
      });
    } else {
      logger.error('Dataset import failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
