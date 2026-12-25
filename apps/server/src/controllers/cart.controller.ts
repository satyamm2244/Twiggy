import type { Response } from 'express';
import {
  HTTP_STATUS,
  UnauthorizedError,
  addCartItemRequestSchema,
  cartItemParamsSchema,
  updateCartItemRequestSchema,
  type CartResponse,
} from '@twiggy-genie/shared';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { CartService } from '../services/cart.service.js';

export function createCartController(cartService: CartService) {
  return {
    async getCart(req: AuthenticatedRequest, res: Response<CartResponse>): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const cart = await cartService.getCart(req.auth.userId);
      res.status(HTTP_STATUS.OK).json(cart);
    },

    async addItem(req: AuthenticatedRequest, res: Response<CartResponse>): Promise<void> {
      if (!req.userProfile) {
        throw new UnauthorizedError('Authentication required');
      }
      const input = addCartItemRequestSchema.parse(req.body);
      const cart = await cartService.addItem(req.userProfile, input);
      res.status(HTTP_STATUS.OK).json(cart);
    },

    async updateItem(req: AuthenticatedRequest, res: Response<CartResponse>): Promise<void> {
      if (!req.userProfile) {
        throw new UnauthorizedError('Authentication required');
      }
      const { itemId } = cartItemParamsSchema.parse(req.params);
      const input = updateCartItemRequestSchema.parse(req.body);
      const cart = await cartService.updateItem(req.userProfile, itemId, input);
      res.status(HTTP_STATUS.OK).json(cart);
    },

    async removeItem(req: AuthenticatedRequest, res: Response<CartResponse>): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const { itemId } = cartItemParamsSchema.parse(req.params);
      const cart = await cartService.removeItem(req.auth.userId, itemId);
      res.status(HTTP_STATUS.OK).json(cart);
    },

    async clearCart(req: AuthenticatedRequest, res: Response<CartResponse>): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const cart = await cartService.clearCart(req.auth.userId);
      res.status(HTTP_STATUS.OK).json(cart);
    },
  };
}
