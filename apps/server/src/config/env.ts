import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { LLM_PROVIDERS } from '@twiggy-genie/shared';

function loadDotEnvFiles(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
  ];

  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }
  }
}

loadDotEnvFiles();

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    HOST: z.string().min(1).default('0.0.0.0'),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
    DATABASE_URL: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .url('DATABASE_URL must be a valid URL')
        .refine(
          (val) => val.startsWith('postgres://') || val.startsWith('postgresql://'),
          'DATABASE_URL must use postgres:// or postgresql:// scheme',
        )
        .optional(),
    ),
    JWT_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32, 'JWT_SECRET must be at least 32 characters').optional(),
    ),
    JWT_EXPIRES_IN: z.string().min(1).default('1d'),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(14).default(10),
    DELIVERY_AVG_SPEED_KMH: z.coerce.number().positive().max(120).default(20),
    DELIVERY_ROAD_FACTOR: z.coerce.number().min(1).max(3).default(1.3),
    DELIVERY_HANDOFF_BUFFER_MINUTES: z.coerce.number().int().min(0).max(60).default(5),
    DELIVERY_MIN_TRAVEL_MINUTES: z.coerce.number().int().min(1).max(60).default(5),
    ORDER_TAX_RATE: z.coerce.number().min(0).max(0.5).default(0.05),
    ORDER_DELIVERY_FEE_INR: z.coerce.number().min(0).max(500).default(40),
    ORDER_CONFIRMATION_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
    ORDER_SIMULATOR_ENABLED: z.preprocess((value) => {
      if (value === 'true' || value === true) return true;
      if (value === 'false' || value === false) return false;
      return emptyToUndefined(value);
    }, z.boolean().optional()),
    ORDER_SIMULATOR_TICK_MS: z.coerce.number().int().min(500).max(300_000).default(5000),
    ORDER_SIMULATOR_STAGE_DELAY_SECONDS: z.coerce.number().int().min(1).max(3600).default(30),
    LLM_PROVIDER: z.preprocess(emptyToUndefined, z.enum(LLM_PROVIDERS).optional()),
    LLM_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    LLM_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    LLM_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(30_000),
    LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    AGENT_MAX_STEPS: z.coerce.number().int().min(1).max(12).default(6),
    AGENT_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(200).default(20),
    AGENT_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
    MCP_INTERNAL_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    MCP_SERVER_NAME: z.string().min(1).default('twiggy-mcp-server'),
    MCP_SERVER_VERSION: z.string().min(1).default('0.1.0'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (!data.DATABASE_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL is required in production',
        });
      }
      if (!data.JWT_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET is required in production',
        });
      }
    }
  });

export type ServerEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv): ServerEnv {
  const result = envSchema.safeParse(raw);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid server environment configuration: ${formatted}`);
  }

  return result.data;
}

export const env: ServerEnv = parseEnv(process.env);

export function getAllowedOrigins(corsOrigin: string): string[] {
  return corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}
