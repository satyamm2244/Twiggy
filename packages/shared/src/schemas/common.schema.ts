import { z } from 'zod';
import { ERROR_CODES } from '../constants/index.js';

export const idSchema = z.string().uuid();

export const currencyCodeSchema = z.literal('INR');

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const paginationMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  totalItems: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});

export const errorDetailSchema = z.object({
  path: z.string(),
  message: z.string(),
});

export const apiErrorResponseSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.enum([
      ERROR_CODES.VALIDATION_ERROR,
      ERROR_CODES.UNAUTHORIZED,
      ERROR_CODES.FORBIDDEN,
      ERROR_CODES.NOT_FOUND,
      ERROR_CODES.CONFLICT,
      ERROR_CODES.BAD_REQUEST,
      ERROR_CODES.INTERNAL_ERROR,
    ]),
    message: z.string(),
    details: z.array(errorDetailSchema).optional(),
  }),
  timestamp: z.string().datetime(),
});

export const createApiSuccessSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    success: z.literal(true),
    data: dataSchema,
    timestamp: z.string().datetime(),
  });

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  environment: z.enum(['development', 'test', 'production']),
  version: z.string(),
  timestamp: z.string().datetime(),
  uptimeSeconds: z.number().int().min(0),
});
