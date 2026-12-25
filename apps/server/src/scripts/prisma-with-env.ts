import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.resolve(currentDir, '../..');
const repoRootDir = path.resolve(serverDir, '../..');

// Load package-local .env first (if present), then fall back to repo root .env.
// Existing process environment variables are never overwritten by dotenv.
const envCandidates = [path.join(serverDir, '.env'), path.join(repoRootDir, '.env')];
for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}

const require = createRequire(import.meta.url);
const prismaPkgPath = require.resolve('prisma/package.json');
const prismaPkg = JSON.parse(fs.readFileSync(prismaPkgPath, 'utf8')) as {
  bin?: string | { prisma?: string };
};
const prismaBinRel = typeof prismaPkg.bin === 'string' ? prismaPkg.bin : prismaPkg.bin?.prisma;
if (!prismaBinRel) {
  process.stderr.write('Unable to locate Prisma CLI entrypoint in prisma/package.json.\n');
  process.exit(1);
}
const prismaEntrypoint = path.resolve(path.dirname(prismaPkgPath), prismaBinRel);

const prismaArgs = process.argv.slice(2);
const result = spawnSync(process.execPath, [prismaEntrypoint, ...prismaArgs], {
  cwd: serverDir,
  stdio: 'inherit',
  env: process.env,
});

if (result.error) {
  process.stderr.write(`Failed to execute Prisma CLI: ${result.error.message}\n`);
  process.exit(1);
}

process.exit(result.status ?? 1);
