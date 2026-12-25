import type { Response } from 'express';
import {
  HTTP_STATUS,
  UnauthorizedError,
  confirmConversationOrderRequestSchema,
  conversationParamsSchema,
  createConversationRequestSchema,
  sendMessageRequestSchema,
  type AgentSseEvent,
  type ConversationDetail,
  type ConversationListResponse,
  type ConversationSummary,
  type OrderResponse,
} from '@twiggy-genie/shared';
import { env } from '../config/env.js';
import { extractBearerToken, type AuthenticatedRequest } from '../middleware/auth.js';
import type { ConversationService } from '../services/conversation.service.js';

function writeSseEvent(res: Response, event: AgentSseEvent): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }
  res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

function getLocalBaseUrl(req: AuthenticatedRequest): string {
  const port = req.socket.localPort || env.PORT;
  return `http://127.0.0.1:${port}`;
}

export function createConversationController(conversationService: ConversationService) {
  return {
    async createConversation(
      req: AuthenticatedRequest,
      res: Response<ConversationSummary>,
    ): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const input = createConversationRequestSchema.parse(req.body ?? {});
      const created = await conversationService.createConversation(req.auth.userId, input);
      res.status(HTTP_STATUS.CREATED).json(created);
    },

    async listConversations(
      req: AuthenticatedRequest,
      res: Response<ConversationListResponse>,
    ): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const result = await conversationService.listConversations(req.auth.userId);
      res.status(HTTP_STATUS.OK).json(result);
    },

    async getConversation(
      req: AuthenticatedRequest,
      res: Response<ConversationDetail>,
    ): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const { conversationId } = conversationParamsSchema.parse(req.params);
      const detail = await conversationService.getConversation(req.auth.userId, conversationId);
      res.status(HTTP_STATUS.OK).json(detail);
    },

    async deleteConversation(req: AuthenticatedRequest, res: Response): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const { conversationId } = conversationParamsSchema.parse(req.params);
      await conversationService.deleteConversation(req.auth.userId, conversationId);
      res.status(HTTP_STATUS.NO_CONTENT).send();
    },

    async sendMessage(req: AuthenticatedRequest, res: Response): Promise<void> {
      if (!req.auth || !req.userProfile) {
        throw new UnauthorizedError('Authentication required');
      }
      const { conversationId } = conversationParamsSchema.parse(req.params);
      const input = sendMessageRequestSchema.parse(req.body);
      const bearerToken = extractBearerToken(req.headers.authorization);

      // Verify ownership and rate limits BEFORE opening SSE headers so HTTP 404/429 stay JSON.
      await conversationService.assertCanSendMessage(req.auth.userId, conversationId);

      res.status(HTTP_STATUS.OK);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const abortController = new AbortController();
      const onDisconnect = () => {
        if (!res.writableEnded) {
          abortController.abort();
        }
      };
      req.once('close', onDisconnect);
      res.once('close', onDisconnect);

      try {
        await conversationService.streamMessage({
          userProfile: req.userProfile,
          conversationId,
          bearerToken,
          input,
          baseUrl: getLocalBaseUrl(req),
          emit: (event) => writeSseEvent(res, event),
          abortSignal: abortController.signal,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to process message.';
        writeSseEvent(res, {
          type: 'error',
          code: 'STREAM_ERROR',
          message,
          retryable: true,
        });
      } finally {
        req.off('close', onDisconnect);
        res.off('close', onDisconnect);
        if (!res.writableEnded) {
          res.end();
        }
      }
    },

    async confirmOrder(req: AuthenticatedRequest, res: Response<OrderResponse>): Promise<void> {
      if (!req.userProfile) {
        throw new UnauthorizedError('Authentication required');
      }
      const { conversationId } = conversationParamsSchema.parse(req.params);
      const input = confirmConversationOrderRequestSchema.parse(req.body);
      const order = await conversationService.confirmOrderFromConversation({
        userProfile: req.userProfile,
        conversationId,
        input,
      });
      res.status(HTTP_STATUS.CREATED).json(order);
    },
  };
}
