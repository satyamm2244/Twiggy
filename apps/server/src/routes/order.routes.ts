import { Router, type RequestHandler, type Router as ExpressRouter } from 'express';
import { createOrderController } from '../controllers/order.controller.js';
import type { OrderService } from '../services/order.service.js';

export function createOrderRouter(
  orderService: OrderService,
  requireAuth: RequestHandler,
): ExpressRouter {
  const router: ExpressRouter = Router();
  const controller = createOrderController(orderService);

  router.use(requireAuth);
  router.post('/preview', controller.previewOrder);
  router.post('/high-value-approval', controller.approveHighValueOrder);
  router.post('/', controller.placeOrder);
  router.get('/', controller.listOrders);
  router.get('/:orderId', controller.getOrderById);
  router.post('/:orderId/cancel', controller.cancelOrder);

  return router;
}
