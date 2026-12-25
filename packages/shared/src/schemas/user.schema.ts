import { z } from 'zod';
import { DIETARY_TAGS, USER_DIETS } from '../constants/index.js';
import { idSchema } from './common.schema.js';

export const userDietSchema = z.enum(USER_DIETS);
export const dietaryTagSchema = z.enum(DIETARY_TAGS);

export const allergenListSchema = z
  .array(z.string().trim().min(1).max(80).toLowerCase())
  .transform((items) => [...new Set(items)]);

export const addressSchema = z.object({
  id: idSchema,
  label: z.string().min(1).max(60),
  line1: z.string().min(1).max(200),
  line2: z.string().max(200).optional(),
  city: z.string().min(1).max(100),
  state: z.string().min(1).max(100),
  postalCode: z.string().regex(/^\d{6}$/, 'Postal code must be a 6-digit Indian PIN code'),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
  isDefault: z.boolean().default(false),
});

export const createAddressRequestSchema = z
  .object({
    label: z.string().trim().min(1).max(60),
    line1: z.string().trim().min(1).max(200),
    line2: z.string().trim().min(1).max(200).optional(),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().min(1).max(100),
    postalCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Postal code must be a 6-digit Indian PIN code'),
    lat: z.number().finite().min(-90).max(90).nullable().optional(),
    lng: z.number().finite().min(-180).max(180).nullable().optional(),
    isDefault: z.boolean().default(false),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasLat = data.lat !== undefined && data.lat !== null;
    const hasLng = data.lng !== undefined && data.lng !== null;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasLat ? 'lng' : 'lat'],
        message: 'Both lat and lng must be provided together, or omit both.',
      });
    }
  });

export const addressListResponseSchema = z.object({
  items: z.array(addressSchema),
  totalItems: z.number().int().min(0),
});

export const createAddressInputSchema = addressSchema.omit({ id: true }).partial({
  state: true,
  postalCode: true,
});

export const userProfileDetailsSchema = z.object({
  diet: userDietSchema.default('nonveg'),
  allergens: allergenListSchema.default([]),
  city: z.string().trim().min(1).max(100).optional(),
  defaultBudgetInr: z.number().positive().finite().optional(),
  spicePreference: z.enum(['mild', 'medium', 'hot']).optional(),
});

export const userProfileSchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(120),
  email: z.string().email(),
  phone: z.string().min(10).max(15).optional(),
  profile: userProfileDetailsSchema,
  addresses: z.array(addressSchema),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const registerRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
  phone: z.string().trim().min(10).max(15).optional(),
  diet: userDietSchema.default('nonveg'),
  allergens: allergenListSchema.default([]),
  city: z.string().trim().min(1).max(100).optional(),
  budget: z.number().positive().finite().optional(),
  address: addressSchema.omit({ id: true }).optional(),
});

export const loginRequestSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1).max(128),
});

export const evalTokenRequestSchema = z.object({
  diet: userDietSchema,
  allergens: allergenListSchema.default([]),
  city: z.string().trim().min(1).max(100),
  budget: z.number().positive().finite(),
});

export const evalTokenResponseSchema = z.object({
  token: z.string().min(1),
});

export const authResponseSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.literal('Bearer'),
  expiresIn: z.string().min(1),
  user: userProfileSchema,
});
