import { Router, type RequestHandler, type Router as ExpressRouter } from 'express';
import { createConversationController } from '../controllers/conversation.controller.js';
import type { ConversationService } from '../services/conversation.service.js';

export function createConversationRouter(
  conversationService: ConversationService,
  requireAuth: RequestHandler,
): ExpressRouter {
  const router: ExpressRouter = Router();
  const controller = createConversationController(conversationService);

  router.use(requireAuth);
  router.post('/', controller.createConversation);
  router.get('/', controller.listConversations);
  router.get('/:conversationId', controller.getConversation);
  router.delete('/:conversationId', controller.deleteConversation);
  router.post('/:conversationId/messages', controller.sendMessage);
  router.post('/:conversationId/confirm-order', controller.confirmOrder);

  return router;
}
