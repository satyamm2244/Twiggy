import { z } from 'zod';
import { MCP_TOOL_NAMES } from '../constants/index.js';
import {
  restaurantListQuerySchema,
  restaurantListResponseSchema,
  restaurantMenuQuerySchema,
  restaurantMenuResponseSchema,
} from './catalog.schema.js';
import { restaurantIdSchema } from './dataset.schema.js';
import {
  addCartItemRequestSchema,
  cartResponseSchema,
  orderParamsSchema,
  orderPreviewRequestSchema,
  orderPreviewResponseSchema,
  orderResponseSchema,
  placeOrderRequestSchema,
} from './order.schema.js';

export const mcpToolNameSchema = z.enum(MCP_TOOL_NAMES);

export const mcpToolErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  details: z
    .array(
      z.object({
        path: z.string(),
        message: z.string(),
      }),
    )
    .optional(),
});

// Strict Zod input schemas: reject any unexpected arguments (e.g., userId, price, totalInr, role).
export const mcpSearchRestaurantsInputSchema = restaurantListQuerySchema.strict();
export const mcpSearchRestaurantsOutputSchema = restaurantListResponseSchema;

export const mcpGetMenuInputSchema = restaurantMenuQuerySchema
  .extend({
    restaurantId: restaurantIdSchema,
  })
  .strict();
export const mcpGetMenuOutputSchema = restaurantMenuResponseSchema;

export const mcpAddToCartInputSchema = addCartItemRequestSchema.strict();
export const mcpAddToCartOutputSchema = cartResponseSchema;

export const mcpViewCartInputSchema = z.object({}).strict();
export const mcpViewCartOutputSchema = cartResponseSchema;

export const mcpPreviewOrderInputSchema = orderPreviewRequestSchema.strict();
export const mcpPreviewOrderOutputSchema = orderPreviewResponseSchema;

export const mcpPlaceOrderInputSchema = placeOrderRequestSchema.strict();
export const mcpPlaceOrderOutputSchema = orderResponseSchema;

export const mcpTrackOrderInputSchema = orderParamsSchema.strict();
export const mcpTrackOrderOutputSchema = orderResponseSchema;

export const mcpCancelOrderInputSchema = orderParamsSchema
  .extend({
    reason: z.string().trim().min(1).max(300).optional(),
  })
  .strict();
export const mcpCancelOrderOutputSchema = orderResponseSchema;
