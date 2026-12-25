import { stepCountIs, streamText, type LanguageModel, type ModelMessage } from 'ai';
import {
  ConflictError,
  ERROR_CODES,
  NotFoundError,
  ValidationError,
  type AgentSseEvent,
  type ConfirmConversationOrderRequest,
  type ConversationDetail,
  type ConversationListResponse,
  type ConversationSummary,
  type CreateConversationRequest,
  type OrderResponse,
  type SendMessageRequest,
  type UserProfile,
} from '@twiggy-genie/shared';
import { env } from '../config/env.js';
import type { ConversationRepository } from '../repositories/conversation.repository.js';
import type { CartService } from './cart.service.js';
import type { OrderService } from './order.service.js';
import { calculateOrderPricing } from './order-pricing.service.js';
import {
  evaluateBudgetWarnings,
  extractExplicitBudgetFromMessage,
  isExplicitOrderConfirmationMessage,
} from '../agent/budget-parser.js';
import { createMcpAgentBridge } from '../agent/mcp-bridge.js';
import { createConfiguredLanguageModel, LlmConfigurationError } from '../agent/provider.js';
import { createUserRateLimiter, type UserRateLimiter } from '../agent/rate-limiter.js';
import { buildGenieSystemPrompt } from '../agent/system-prompt.js';
import { hashToken } from '../utils/tokens.js';
import { logger } from '../utils/logger.js';

export interface ConversationServiceOptions {
  languageModel?: LanguageModel;
  rateLimiter?: UserRateLimiter;
  maxSteps?: number;
  timeoutMs?: number;
  maxRetries?: number;
  mcpUrl?: string;
  apiBaseUrl?: string;
}

export interface ConversationService {
  createConversation(
    userId: string,
    input: CreateConversationRequest,
  ): Promise<ConversationSummary>;
  listConversations(userId: string): Promise<ConversationListResponse>;
  getConversation(userId: string, conversationId: string): Promise<ConversationDetail>;
  assertCanSendMessage(userId: string, conversationId: string): Promise<void>;
  deleteConversation(userId: string, conversationId: string): Promise<void>;
  streamMessage(options: {
    userProfile: UserProfile;
    conversationId: string;
    bearerToken: string;
    input: SendMessageRequest;
    baseUrl: string;
    emit: (event: AgentSseEvent) => void;
    abortSignal: AbortSignal;
  }): Promise<void>;
  confirmOrderFromConversation(options: {
    userProfile: UserProfile;
    conversationId: string;
    input: ConfirmConversationOrderRequest;
  }): Promise<OrderResponse>;
}

function deriveTitleFromMessage(content: string): string {
  const cleaned = content.trim().replace(/\s+/g, ' ');
  return cleaned.length <= 60 ? cleaned : `${cleaned.slice(0, 57)}...`;
}

function toSafeProviderError(err: unknown): { code: string; message: string; retryable: boolean } {
  if (err instanceof LlmConfigurationError) {
    return { code: 'LLM_NOT_CONFIGURED', message: err.message, retryable: false };
  }

  if (err instanceof Error && err.name === 'AbortError') {
    return {
      code: 'LLM_TIMEOUT',
      message: 'The AI assistant timed out while responding. Please try again.',
      retryable: true,
    };
  }

  const rawMsg = err instanceof Error ? err.message : String(err);
  if (/429|rate\s*limit|quota/i.test(rawMsg)) {
    return {
      code: 'LLM_RATE_LIMITED',
      message: 'The AI provider rate limit was reached. Please wait a moment and try again.',
      retryable: true,
    };
  }

  logger.error('Genie agent provider error', { error: rawMsg });
  return {
    code: ERROR_CODES.INTERNAL_ERROR,
    message: 'Genie encountered an error while generating a response. Please try again.',
    retryable: true,
  };
}

export function createConversationService(
  conversationRepository: ConversationRepository,
  cartService: CartService,
  orderService: OrderService,
  options: ConversationServiceOptions = {},
): ConversationService {
  const rateLimiter =
    options.rateLimiter ??
    createUserRateLimiter({
      maxRequests: env.AGENT_RATE_LIMIT_MAX_REQUESTS,
      windowMs: env.AGENT_RATE_LIMIT_WINDOW_MS,
    });
  const maxSteps = options.maxSteps ?? env.AGENT_MAX_STEPS;
  const timeoutMs = options.timeoutMs ?? env.LLM_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? env.LLM_MAX_RETRIES;

  return {
    async createConversation(
      userId: string,
      input: CreateConversationRequest,
    ): Promise<ConversationSummary> {
      const record = await conversationRepository.create(userId, input.title ?? 'New order chat');
      return {
        id: record.id,
        userId: record.userId,
        title: record.title,
        explicitBudgetInr: record.explicitBudgetInr,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      };
    },

    async listConversations(userId: string): Promise<ConversationListResponse> {
      const items = await conversationRepository.listByUserId(userId);
      return { items, totalItems: items.length };
    },

    async getConversation(userId: string, conversationId: string): Promise<ConversationDetail> {
      const detail = await conversationRepository.findDetailByIdForUser(userId, conversationId);
      if (!detail) {
        throw new NotFoundError(`Conversation not found: ${conversationId}`);
      }
      return detail;
    },

    async assertCanSendMessage(userId: string, conversationId: string): Promise<void> {
      const existing = await conversationRepository.findByIdForUser(userId, conversationId);
      if (!existing) {
        throw new NotFoundError(`Conversation not found: ${conversationId}`);
      }
      rateLimiter.consume(userId);
    },

    async deleteConversation(userId: string, conversationId: string): Promise<void> {
      const deleted = await conversationRepository.deleteForUser(userId, conversationId);
      if (!deleted) {
        throw new NotFoundError(`Conversation not found: ${conversationId}`);
      }
    },

    async streamMessage({
      userProfile,
      conversationId,
      bearerToken,
      input,
      baseUrl,
      emit,
      abortSignal,
    }): Promise<void> {
      const record = await conversationRepository.findByIdForUser(userProfile.id, conversationId);
      const detail = await conversationRepository.findDetailByIdForUser(
        userProfile.id,
        conversationId,
      );
      if (!record || !detail) {
        throw new NotFoundError(`Conversation not found: ${conversationId}`);
      }

      // Extract & persist explicit budget limits deterministically across turns.
      const extractedBudget = extractExplicitBudgetFromMessage(input.content);
      let effectiveExplicitBudget = detail.explicitBudgetInr;
      if (extractedBudget === 'clear') {
        effectiveExplicitBudget = null;
        await conversationRepository.updateState({
          conversationId,
          userId: userProfile.id,
          explicitBudgetInr: null,
        });
      } else if (typeof extractedBudget === 'number') {
        effectiveExplicitBudget = extractedBudget;
        await conversationRepository.updateState({
          conversationId,
          userId: userProfile.id,
          explicitBudgetInr: extractedBudget,
        });
      }

      const nextTitle =
        detail.messages.length === 0 && detail.title === 'New order chat'
          ? deriveTitleFromMessage(input.content)
          : undefined;
      if (nextTitle) {
        await conversationRepository.updateState({
          conversationId,
          userId: userProfile.id,
          title: nextTitle,
        });
      }

      const userMessage = await conversationRepository.appendMessage({
        conversationId,
        role: 'user',
        content: input.content,
      });

      emit({
        type: 'message_start',
        conversationId,
        userMessageId: userMessage.id,
      });

      let model: LanguageModel;
      try {
        model = createConfiguredLanguageModel(options.languageModel);
      } catch (err) {
        const safeErr = toSafeProviderError(err);
        emit({ type: 'error', ...safeErr });
        return;
      }

      const timeoutController = new AbortController();
      const timeoutHandle = setTimeout(() => timeoutController.abort(), timeoutMs);
      const onParentAbort = () => timeoutController.abort();
      abortSignal.addEventListener('abort', onParentAbort, { once: true });

      const apiBaseUrl = options.apiBaseUrl ?? baseUrl;
      const mcpUrl = options.mcpUrl ?? env.MCP_INTERNAL_URL ?? `${baseUrl}/mcp`;
      const isExplicitConfirmationTurn = isExplicitOrderConfirmationMessage(input.content);

      const bridge = await createMcpAgentBridge({
        mcpUrl,
        apiBaseUrl,
        bearerToken,
        userProfile,
        explicitBudgetInr: effectiveExplicitBudget,
        pendingConfirmationIdHash: record.pendingConfirmationIdHash,
        isExplicitConfirmationTurn,
        ...(input.addressId ? { defaultAddressId: input.addressId } : {}),
        emit,
        abortSignal: timeoutController.signal,
        onPreviewCreated: async (_preview, tokenHash) => {
          await conversationRepository.updateState({
            conversationId,
            userId: userProfile.id,
            pendingConfirmationIdHash: tokenHash,
          });
        },
        onConfirmationConsumed: async () => {
          await conversationRepository.updateState({
            conversationId,
            userId: userProfile.id,
            pendingConfirmationIdHash: null,
          });
        },
      });

      const historyMessages: ModelMessage[] = [
        ...detail.messages.slice(-20).map((msg) => ({
          role: msg.role as 'user' | 'assistant',
          content: msg.content,
        })),
        { role: 'user', content: input.content },
      ];

      let fullText = '';
      let finishReason = 'stop';
      let streamHadError = false;

      try {
        const stream = streamText({
          model,
          system: buildGenieSystemPrompt({
            userProfile,
            explicitBudgetInr: effectiveExplicitBudget,
          }),
          messages: historyMessages,
          tools: bridge.tools,
          stopWhen: stepCountIs(maxSteps),
          maxRetries,
          abortSignal: timeoutController.signal,
        });

        for await (const part of stream.fullStream) {
          if (timeoutController.signal.aborted) {
            break;
          }
          if (part.type === 'text-delta') {
            fullText += part.text;
            emit({ type: 'text_delta', delta: part.text });
          } else if (part.type === 'error') {
            streamHadError = true;
            finishReason = 'error';
            if (!abortSignal.aborted) {
              const safeErr = toSafeProviderError(part.error);
              emit({ type: 'error', ...safeErr });
            }
            break;
          }
        }

        if (!timeoutController.signal.aborted && !streamHadError) {
          finishReason = await stream.finishReason;
        } else if (timeoutController.signal.aborted) {
          finishReason = 'aborted';
          if (!abortSignal.aborted) {
            emit({
              type: 'error',
              code: 'LLM_TIMEOUT',
              message: 'The AI assistant timed out while responding. Please try again.',
              retryable: true,
            });
          }
        }
      } catch (err) {
        finishReason = 'error';
        if (!abortSignal.aborted) {
          const safeErr = toSafeProviderError(err);
          emit({ type: 'error', ...safeErr });
        }
      } finally {
        clearTimeout(timeoutHandle);
        abortSignal.removeEventListener('abort', onParentAbort);
        await bridge.close();
      }

      if (fullText.length > 0 || bridge.traces.length > 0) {
        const wasInterrupted =
          streamHadError || finishReason === 'error' || finishReason === 'aborted';
        const persistedContent =
          wasInterrupted && fullText.length > 0
            ? `${fullText}\n\n[Response interrupted before completion. Please try again.]`
            : fullText;

        const assistantMessage = await conversationRepository.appendMessage({
          conversationId,
          role: 'assistant',
          content: persistedContent,
          toolTraces: bridge.traces.length > 0 ? bridge.traces : null,
        });

        if (!abortSignal.aborted) {
          emit({
            type: 'done',
            assistantMessageId: assistantMessage.id,
            finishReason,
          });
        }
      }
    },

    async confirmOrderFromConversation({
      userProfile,
      conversationId,
      input,
    }): Promise<OrderResponse> {
      const conversation = await conversationRepository.findByIdForUser(
        userProfile.id,
        conversationId,
      );
      if (!conversation) {
        throw new NotFoundError(`Conversation not found: ${conversationId}`);
      }

      // Bind explicit confirmation button click to this conversation's latest pending preview.
      if (
        !conversation.pendingConfirmationIdHash ||
        conversation.pendingConfirmationIdHash !== hashToken(input.confirmationId)
      ) {
        throw new ConflictError(
          'This confirmation does not match the latest active preview for this conversation.',
        );
      }

      // Deterministic hard budget enforcement before order placement.
      if (conversation.explicitBudgetInr !== null) {
        const cart = await cartService.getCart(userProfile.id);
        const pricing = calculateOrderPricing(cart.items);
        const budgetCheck = evaluateBudgetWarnings({
          orderTotalInr: pricing.totalInr,
          explicitBudgetInr: conversation.explicitBudgetInr,
          defaultBudgetInr: userProfile.profile.defaultBudgetInr,
        });
        if (budgetCheck.blockedByExplicitBudget) {
          throw new ValidationError(
            budgetCheck.warnings[0]?.message ?? 'Order total exceeds your explicit budget limit.',
            [{ path: 'budget', message: 'explicit_budget_exceeded' }],
          );
        }
      }

      const order = await orderService.placeOrder(userProfile, {
        confirmationId: input.confirmationId,
        ...(input.highValueApprovalToken
          ? { highValueApprovalToken: input.highValueApprovalToken }
          : {}),
        ...(input.addressId ? { addressId: input.addressId } : {}),
        ...(input.deliveryInstructions ? { deliveryInstructions: input.deliveryInstructions } : {}),
      });

      await conversationRepository.updateState({
        conversationId,
        userId: userProfile.id,
        pendingConfirmationIdHash: null,
      });

      return order;
    },
  };
}
