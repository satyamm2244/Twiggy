import { z } from 'zod';
import { DISH_VEG_TYPES } from '../constants/index.js';

export const restaurantIdSchema = z
  .string()
  .trim()
  .regex(/^R\d{3,}$/, 'Restaurant ID must match format R001');

export const dishIdSchema = z
  .string()
  .trim()
  .regex(/^D\d{4,}$/, 'Dish ID must match format D0001');

export const dishVegTypeSchema = z.enum(DISH_VEG_TYPES);

export const rawRestaurantSchema = z.object({
  id: restaurantIdSchema,
  name: z.string().trim().min(1).max(200),
  city: z.string().trim().min(1).max(100),
  cuisine: z.string().trim().min(1).max(100),
  description: z.string().max(4000),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  rating: z.number().finite().min(0).max(5),
  open_hours: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/, 'open_hours must match HH:MM-HH:MM'),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

export const rawDishSchema = z.object({
  id: dishIdSchema,
  restaurant_id: restaurantIdSchema,
  name: z.string().trim().min(1).max(200),
  veg_type: dishVegTypeSchema,
  jain_friendly: z.boolean(),
  // Actual dataset includes spice_level 0 (e.g., desserts) through 5.
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string().trim().min(1).max(80)),
  price: z.number().finite().positive(),
  prep_minutes: z.number().int().positive().max(240),
  rating: z.number().finite().min(0).max(5),
});
