import { z } from 'zod';
import {
  HIGH_VALUE_ORDER_THRESHOLD_INR,
  MAX_CART_ITEM_QUANTITY,
  ORDER_CONFIRMATION_STATUSES,
  ORDER_STATUSES,
  ORDER_STATUS_ACTORS,
} from '../constants/index.js';
import { allergenInfoStatusSchema, deliveryEtaSchema } from './catalog.schema.js';
import { currencyCodeSchema, idSchema } from './common.schema.js';
import { dishIdSchema, dishVegTypeSchema, restaurantIdSchema } from './dataset.schema.js';
import { addressSchema } from './user.schema.js';

export const orderStatusSchema = z.enum(ORDER_STATUSES);
export const orderStatusActorSchema = z.enum(ORDER_STATUS_ACTORS);
export const orderConfirmationStatusSchema = z.enum(ORDER_CONFIRMATION_STATUSES);

export const cartItemQuantitySchema = z
  .number({
    required_error: 'Quantity is required',
    invalid_type_error: 'Quantity must be a number',
  })
  .int('Quantity must be an integer')
  .min(1, 'Quantity must be at least 1')
  .max(MAX_CART_ITEM_QUANTITY, `Quantity cannot exceed ${MAX_CART_ITEM_QUANTITY}`);

export const addCartItemRequestSchema = z.object({
  dishId: dishIdSchema,
  quantity: cartItemQuantitySchema.default(1),
});

export const updateCartItemRequestSchema = z.object({
  quantity: cartItemQuantitySchema,
});

export const cartItemParamsSchema = z.object({
  itemId: idSchema,
});

export const selectedCustomizationSchema = z.object({
  groupId: idSchema,
  optionId: idSchema,
  name: z.string().min(1).max(100),
  priceDeltaInr: z.number().min(0),
});

export const cartItemContractSchema = z.object({
  id: idSchema,
  dishId: dishIdSchema,
  dishName: z.string().min(1).max(200),
  unitPriceInr: z.number().nonnegative(),
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
  selectedCustomizations: z.array(selectedCustomizationSchema).default([]),
  lineTotalInr: z.number().nonnegative(),
});

export const cartItemResponseSchema = z.object({
  id: idSchema,
  dishId: dishIdSchema,
  restaurantId: restaurantIdSchema,
  dishName: z.string().min(1).max(200),
  vegType: dishVegTypeSchema,
  jainFriendly: z.boolean(),
  allergens: z.array(z.string().min(1).max(80)).nullable(),
  allergenInfoStatus: allergenInfoStatusSchema,
  unitPriceInr: z.number().nonnegative(),
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
  lineTotalInr: z.number().nonnegative(),
  isAvailable: z.boolean(),
  prepMinutes: z.number().int().positive(),
});

export const priceBreakdownSchema = z.object({
  subtotalInr: z.number().nonnegative(),
  deliveryFeeInr: z.number().nonnegative(),
  taxesInr: z.number().nonnegative(),
  discountInr: z.number().nonnegative().default(0),
  totalInr: z.number().nonnegative(),
  currency: currencyCodeSchema.default('INR'),
});

export const cartResponseSchema = z.object({
  id: idSchema,
  userId: idSchema,
  restaurantId: restaurantIdSchema.nullable(),
  restaurantName: z.string().min(1).max(200).nullable(),
  restaurantIsOpen: z.boolean().nullable(),
  version: z.number().int().min(1),
  items: z.array(cartItemResponseSchema),
  itemCount: z.number().int().min(0),
  pricing: priceBreakdownSchema,
  updatedAt: z.string().datetime(),
});

export const cartContractSchema = z.object({
  id: idSchema,
  userId: idSchema,
  restaurantId: restaurantIdSchema.nullable(),
  version: z.number().int().min(1),
  items: z.array(cartItemContractSchema),
  pricing: priceBreakdownSchema,
  updatedAt: z.string().datetime(),
});

export const orderPreviewRequestSchema = z.object({
  addressId: idSchema.optional(),
  deliveryInstructions: z.string().trim().max(300).optional(),
});

export const orderDeliveryAddressSnapshotSchema = z.object({
  id: idSchema.optional(),
  label: z.string().min(1).max(60),
  line1: z.string().min(1).max(200),
  line2: z.string().max(200).optional(),
  city: z.string().min(1).max(100),
  state: z.string().min(1).max(100),
  postalCode: z.string().min(1).max(10),
  lat: z.number().finite().min(-90).max(90).nullable(),
  lng: z.number().finite().min(-180).max(180).nullable(),
});

export const orderRestaurantSnapshotSchema = z.object({
  id: restaurantIdSchema,
  name: z.string().min(1).max(200),
  city: z.string().min(1).max(100),
  cuisine: z.string().min(1).max(100),
  openHours: z.string().min(1).max(40),
  isOpen: z.boolean(),
});

export const orderPreviewItemSchema = z.object({
  dishId: dishIdSchema,
  dishName: z.string().min(1).max(200),
  vegType: dishVegTypeSchema,
  jainFriendly: z.boolean(),
  unitPriceInr: z.number().nonnegative(),
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
  lineTotalInr: z.number().nonnegative(),
  prepMinutes: z.number().int().positive(),
});

export const orderPreviewResponseSchema = z.object({
  confirmationId: z.string().min(32),
  expiresAt: z.string().datetime(),
  cartId: idSchema,
  cartVersion: z.number().int().min(1),
  restaurant: orderRestaurantSnapshotSchema,
  deliveryAddress: orderDeliveryAddressSnapshotSchema.nullable(),
  deliveryEta: deliveryEtaSchema,
  items: z.array(orderPreviewItemSchema).min(1),
  pricing: priceBreakdownSchema,
  requiresHighValueApproval: z.boolean(),
  highValueThresholdInr: z.number().positive().default(HIGH_VALUE_ORDER_THRESHOLD_INR),
});

export const highValueApprovalRequestSchema = z.object({
  confirmationId: z.string().trim().min(1),
  confirmHighValue: z.literal(true, {
    errorMap: () => ({ message: 'Explicit confirmHighValue: true approval is required' }),
  }),
});

export const highValueApprovalResponseSchema = z.object({
  approvalToken: z.string().min(32),
  expiresAt: z.string().datetime(),
  totalInr: z.number().positive(),
  highValueThresholdInr: z.number().positive().default(HIGH_VALUE_ORDER_THRESHOLD_INR),
});

export const placeOrderRequestSchema = z.object({
  confirmationId: z.string().trim().min(1),
  highValueApprovalToken: z.string().trim().min(1).optional(),
  addressId: idSchema.optional(),
  deliveryInstructions: z.string().trim().max(300).optional(),
});

export const orderParamsSchema = z.object({
  orderId: idSchema,
});

export const orderResponseItemSchema = z.object({
  id: idSchema,
  dishId: dishIdSchema,
  dishName: z.string().min(1).max(200),
  unitPriceInr: z.number().nonnegative(),
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
  lineTotalInr: z.number().nonnegative(),
});

export const orderStatusHistoryEntrySchema = z.object({
  id: idSchema,
  fromStatus: orderStatusSchema.nullable(),
  toStatus: orderStatusSchema,
  actor: orderStatusActorSchema,
  reason: z.string().max(300).optional(),
  createdAt: z.string().datetime(),
});

export const cancelOrderRequestSchema = z.object({
  reason: z.string().trim().min(1).max(300).optional(),
});

export const orderResponseSchema = z.object({
  id: idSchema,
  userId: idSchema,
  restaurant: orderRestaurantSnapshotSchema,
  status: orderStatusSchema,
  deliveryAddress: orderDeliveryAddressSnapshotSchema,
  deliveryInstructions: z.string().max(300).optional(),
  items: z.array(orderResponseItemSchema).min(1),
  pricing: priceBreakdownSchema,
  statusHistory: z.array(orderStatusHistoryEntrySchema),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const orderListResponseSchema = z.object({
  items: z.array(orderResponseSchema),
  totalItems: z.number().int().min(0),
});

export const createOrderRequestSchema = z.object({
  addressId: idSchema,
  confirmationId: idSchema,
  deliveryInstructions: z.string().max(300).optional(),
});

export const orderItemContractSchema = cartItemContractSchema;

export const orderConfirmationContractSchema = z.object({
  id: idSchema,
  userId: idSchema,
  cartId: idSchema,
  cartVersion: z.number().int().min(1),
  status: orderConfirmationStatusSchema,
  expiresAt: z.string().datetime(),
  confirmedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime(),
});

export const orderContractSchema = z.object({
  id: idSchema,
  userId: idSchema,
  restaurantId: restaurantIdSchema,
  status: orderStatusSchema,
  items: z.array(orderItemContractSchema).min(1),
  deliveryAddress: addressSchema,
  deliveryInstructions: z.string().max(300).optional(),
  pricing: priceBreakdownSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
