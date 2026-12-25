import { z } from 'zod';
import { CONVERSATION_ROLES, TOOL_TRACE_SOURCES } from '../constants/index.js';
import { idSchema } from './common.schema.js';
import { orderPreviewResponseSchema } from './order.schema.js';

export const conversationRoleSchema = z.enum(CONVERSATION_ROLES);
export const toolTraceSourceSchema = z.enum(TOOL_TRACE_SOURCES);

export const toolTraceEntrySchema = z.object({
  callId: z.string().min(1),
  toolName: z.string().min(1),
  source: toolTraceSourceSchema,
  args: z.record(z.unknown()),
  ok: z.boolean(),
  durationMs: z.number().int().nonnegative(),
  summary: z.string(),
  errorCode: z.string().optional(),
  errorMessage: z.string().optional(),
});

export const conversationSummarySchema = z.object({
  id: idSchema,
  userId: idSchema,
  title: z.string().min(1).max(120),
  explicitBudgetInr: z.number().positive().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const conversationMessageSchema = z.object({
  id: idSchema,
  conversationId: idSchema,
  role: conversationRoleSchema,
  content: z.string(),
  toolTraces: z.array(toolTraceEntrySchema).nullable(),
  createdAt: z.string().datetime(),
});

export const conversationDetailSchema = conversationSummarySchema.extend({
  messages: z.array(conversationMessageSchema),
});

export const conversationListResponseSchema = z.object({
  items: z.array(conversationSummarySchema),
  totalItems: z.number().int().min(0),
});

export const createConversationRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export const conversationParamsSchema = z.object({
  conversationId: idSchema,
});

export const sendMessageRequestSchema = z
  .object({
    content: z.string().trim().min(1).max(4000),
    addressId: idSchema.optional(),
  })
  .strict();

export const confirmConversationOrderRequestSchema = z
  .object({
    confirmationId: z.string().trim().min(1),
    highValueApprovalToken: z.string().trim().min(1).optional(),
    addressId: idSchema.optional(),
    deliveryInstructions: z.string().trim().max(300).optional(),
  })
  .strict();

export const budgetCheckWarningSchema = z.object({
  kind: z.enum(['explicit_budget_exceeded', 'profile_budget_exceeded']),
  budgetInr: z.number().positive(),
  orderTotalInr: z.number().nonnegative(),
  message: z.string(),
});

export const agentSseEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('message_start'),
    conversationId: idSchema,
    userMessageId: idSchema,
  }),
  z.object({
    type: z.literal('text_delta'),
    delta: z.string(),
  }),
  z.object({
    type: z.literal('tool_call_start'),
    callId: z.string(),
    toolName: z.string(),
    source: toolTraceSourceSchema,
    args: z.record(z.unknown()),
  }),
  z.object({
    type: z.literal('tool_call_result'),
    trace: toolTraceEntrySchema,
  }),
  z.object({
    type: z.literal('order_preview'),
    preview: orderPreviewResponseSchema,
  }),
  z.object({
    type: z.literal('budget_warning'),
    warning: budgetCheckWarningSchema,
  }),
  z.object({
    type: z.literal('error'),
    code: z.string(),
    message: z.string(),
    retryable: z.boolean(),
  }),
  z.object({
    type: z.literal('done'),
    assistantMessageId: idSchema,
    finishReason: z.string(),
  }),
]);
