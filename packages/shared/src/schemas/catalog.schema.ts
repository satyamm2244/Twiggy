import { z } from 'zod';
import { currencyCodeSchema, idSchema, paginationMetaSchema } from './common.schema.js';
import { dishIdSchema, dishVegTypeSchema, restaurantIdSchema } from './dataset.schema.js';
import { dietaryTagSchema, userDietSchema } from './user.schema.js';

const booleanQuerySchema = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  return value;
}, z.boolean());

export const coordinatesSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

export const deliveryEtaUnavailableReasonSchema = z.enum([
  'customer_coordinates_unavailable',
  'invalid_customer_coordinates',
  'invalid_restaurant_coordinates',
]);

export const deliveryEtaSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('estimated'),
    distanceKm: z.number().nonnegative(),
    prepMinutes: z.number().int().nonnegative(),
    travelMinutes: z.number().int().nonnegative(),
    totalMinutes: z.number().int().nonnegative(),
    speedKmh: z.number().positive(),
    roadFactor: z.number().positive(),
  }),
  z.object({
    status: z.literal('unavailable'),
    reason: deliveryEtaUnavailableReasonSchema,
    prepMinutes: z.number().int().nonnegative().optional(),
  }),
]);

export const restaurantListQuerySchema = z.object({
  city: z.string().trim().min(1).max(100).optional(),
  cuisine: z.string().trim().min(1).max(100).optional(),
  veg: booleanQuerySchema.optional(),
  minRating: z.coerce.number().finite().min(0).max(5).optional(),
  maxPriceBand: z.coerce.number().int().min(1).max(4).optional(),
  maxDeliveryMinutes: z.coerce.number().int().min(1).max(240).optional(),
  search: z.string().trim().min(1).max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const restaurantParamsSchema = z.object({
  restaurantId: z.string().trim().min(1).max(32),
});

export const restaurantMenuQuerySchema = z.object({
  vegType: dishVegTypeSchema.optional(),
  jainFriendly: booleanQuerySchema.optional(),
  maxPrice: z.coerce.number().finite().positive().optional(),
  maxSpiceLevel: z.coerce.number().int().min(0).max(5).optional(),
  search: z.string().trim().min(1).max(200).optional(),
});

export const menuSummarySchema = z.object({
  totalDishes: z.number().int().min(0),
  availableDishes: z.number().int().min(0),
  vegCount: z.number().int().min(0),
  eggCount: z.number().int().min(0),
  nonvegCount: z.number().int().min(0),
  jainFriendlyCount: z.number().int().min(0),
  minPriceInr: z.number().nonnegative().nullable(),
  maxPriceInr: z.number().nonnegative().nullable(),
  minPrepMinutes: z.number().int().nonnegative().nullable(),
  avgPrepMinutes: z.number().nonnegative().nullable(),
});

export const allergenInfoStatusSchema = z.enum(['provided', 'unknown']);

export const menuDishResponseSchema = z.object({
  id: dishIdSchema,
  restaurantId: restaurantIdSchema,
  name: z.string().min(1).max(200),
  vegType: dishVegTypeSchema,
  jainFriendly: z.boolean(),
  spiceLevel: z.number().int().min(0).max(5),
  allergens: z.array(z.string().min(1).max(80)).nullable(),
  allergenInfoStatus: allergenInfoStatusSchema,
  priceInr: z.number().nonnegative(),
  currency: currencyCodeSchema.default('INR'),
  prepMinutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
  isAvailable: z.boolean(),
  dietaryTags: z.array(dietaryTagSchema),
  deliveryEta: deliveryEtaSchema,
});

export const restaurantDiscoveryItemSchema = z.object({
  id: restaurantIdSchema,
  name: z.string().min(1).max(200),
  cuisine: z.string().min(1).max(100),
  city: z.string().min(1).max(100),
  description: z.string().max(4000),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  openHours: z.string().min(1).max(40),
  priceBand: z.number().int().min(1).max(4),
  rating: z.number().min(0).max(5),
  isOpen: z.boolean(),
  canOrder: z.boolean(),
  deliveryEta: deliveryEtaSchema,
  menuSummary: menuSummarySchema,
});

export const restaurantListResponseSchema = z.object({
  items: z.array(restaurantDiscoveryItemSchema),
  pagination: paginationMetaSchema,
  appliedDefaults: z.object({
    city: z.string().optional(),
    diet: userDietSchema.optional(),
    etaMode: z.enum(['coordinates', 'prep_time_only_no_coordinates']),
  }),
});

export const restaurantDetailResponseSchema = restaurantDiscoveryItemSchema;

export const restaurantMenuResponseSchema = z.object({
  restaurantId: restaurantIdSchema,
  restaurantName: z.string().min(1).max(200),
  isOpen: z.boolean(),
  canOrder: z.boolean(),
  items: z.array(menuDishResponseSchema),
  totalItems: z.number().int().min(0),
});

export const customizationOptionSchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(100),
  priceDeltaInr: z.number().min(0),
});

export const dishCustomizationGroupSchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(100),
  required: z.boolean().default(false),
  maxSelections: z.number().int().min(1).default(1),
  options: z.array(customizationOptionSchema),
});

export const dishContractSchema = z.object({
  id: dishIdSchema,
  restaurantId: restaurantIdSchema,
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  category: z.string().min(1).max(100).optional(),
  vegType: dishVegTypeSchema,
  jainFriendly: z.boolean(),
  spiceLevel: z.number().int().min(0).max(5),
  allergens: z.array(z.string().min(1).max(80)),
  priceInr: z.number().nonnegative(),
  currency: currencyCodeSchema.default('INR'),
  prepMinutes: z.number().int().positive(),
  dietaryTags: z.array(dietaryTagSchema).default([]),
  isAvailable: z.boolean().default(true),
  imageUrl: z.string().url().optional(),
  rating: z.number().min(0).max(5).optional(),
  customizationGroups: z.array(dishCustomizationGroupSchema).default([]),
});

export const restaurantSummarySchema = z.object({
  id: restaurantIdSchema,
  name: z.string().min(1).max(200),
  cuisine: z.string().min(1).max(100),
  city: z.string().min(1).max(100),
  description: z.string().max(4000),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  openHours: z.string().min(1).max(40),
  priceBand: z.number().int().min(1).max(4),
  rating: z.number().min(0).max(5).optional(),
  isOpen: z.boolean(),
  imageUrl: z.string().url().optional(),
});

export const restaurantDetailSchema = restaurantSummarySchema.extend({
  dishes: z.array(dishContractSchema),
});
