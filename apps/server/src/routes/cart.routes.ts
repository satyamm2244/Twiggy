import { Router, type RequestHandler, type Router as ExpressRouter } from 'express';
import { createCartController } from '../controllers/cart.controller.js';
import type { CartService } from '../services/cart.service.js';

export function createCartRouter(
  cartService: CartService,
  requireAuth: RequestHandler,
): ExpressRouter {
  const router: ExpressRouter = Router();
  const controller = createCartController(cartService);

  router.use(requireAuth);
  router.get('/', controller.getCart);
  router.post('/items', controller.addItem);
  router.patch('/items/:itemId', controller.updateItem);
  router.delete('/items/:itemId', controller.removeItem);
  router.delete('/', controller.clearCart);

  return router;
}
