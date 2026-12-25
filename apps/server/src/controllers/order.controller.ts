import type { Response } from 'express';
import {
  HTTP_STATUS,
  UnauthorizedError,
  cancelOrderRequestSchema,
  highValueApprovalRequestSchema,
  orderParamsSchema,
  orderPreviewRequestSchema,
  placeOrderRequestSchema,
  type HighValueApprovalResponse,
  type OrderListResponse,
  type OrderPreviewResponse,
  type OrderResponse,
} from '@twiggy-genie/shared';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { OrderService } from '../services/order.service.js';

export function createOrderController(orderService: OrderService) {
  return {
    async previewOrder(
      req: AuthenticatedRequest,
      res: Response<OrderPreviewResponse>,
    ): Promise<void> {
      if (!req.userProfile) {
        throw new UnauthorizedError('Authentication required');
      }
      const input = orderPreviewRequestSchema.parse(req.body ?? {});
      const preview = await orderService.previewOrder(req.userProfile, input);
      res.status(HTTP_STATUS.OK).json(preview);
    },

    async approveHighValueOrder(
      req: AuthenticatedRequest,
      res: Response<HighValueApprovalResponse>,
    ): Promise<void> {
      if (!req.userProfile) {
        throw new UnauthorizedError('Authentication required');
      }
      const input = highValueApprovalRequestSchema.parse(req.body);
      const approval = await orderService.approveHighValueOrder(req.userProfile, input);
      res.status(HTTP_STATUS.OK).json(approval);
    },

    async placeOrder(req: AuthenticatedRequest, res: Response<OrderResponse>): Promise<void> {
      if (!req.userProfile) {
        throw new UnauthorizedError('Authentication required');
      }
      const input = placeOrderRequestSchema.parse(req.body);
      const order = await orderService.placeOrder(req.userProfile, input);
      res.status(HTTP_STATUS.CREATED).json(order);
    },

    async listOrders(req: AuthenticatedRequest, res: Response<OrderListResponse>): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const orders = await orderService.listOrders(req.auth.userId);
      res.status(HTTP_STATUS.OK).json(orders);
    },

    async getOrderById(req: AuthenticatedRequest, res: Response<OrderResponse>): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const { orderId } = orderParamsSchema.parse(req.params);
      const order = await orderService.getOrderById(req.auth.userId, orderId);
      res.status(HTTP_STATUS.OK).json(order);
    },

    async cancelOrder(req: AuthenticatedRequest, res: Response<OrderResponse>): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const { orderId } = orderParamsSchema.parse(req.params);
      const input = cancelOrderRequestSchema.parse(req.body ?? {});
      const order = await orderService.cancelOrder(req.auth.userId, orderId, input);
      res.status(HTTP_STATUS.OK).json(order);
    },
  };
}
