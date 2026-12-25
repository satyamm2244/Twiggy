import { Router, type RequestHandler, type Router as ExpressRouter } from 'express';
import { createOptionalAuth, createRequireAuth } from '../middleware/auth.js';
import type { AddressRepository } from '../repositories/address.repository.js';
import type { CartRepository } from '../repositories/cart.repository.js';
import type { ConversationRepository } from '../repositories/conversation.repository.js';
import type { OrderRepository } from '../repositories/order.repository.js';
import type { RestaurantRepository } from '../repositories/restaurant.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import { createAddressService } from '../services/address.service.js';
import { createAuthService } from '../services/auth.service.js';
import { createCartService, type CartService } from '../services/cart.service.js';
import {
  createConversationService,
  type ConversationServiceOptions,
} from '../services/conversation.service.js';
import {
  createOrderService,
  type OrderService,
  type OrderServiceOptions,
} from '../services/order.service.js';
import { createRestaurantService, type RestaurantService } from '../services/restaurant.service.js';
import { createAddressRouter } from './address.routes.js';
import { createAuthRouter } from './auth.routes.js';
import { createCartRouter } from './cart.routes.js';
import { createConversationRouter } from './conversation.routes.js';
import { createEvalRouter } from './eval.routes.js';
import { healthRouter } from './health.routes.js';
import { createOrderRouter } from './order.routes.js';
import { createRestaurantRouter } from './restaurant.routes.js';

export interface ApiRouterDependencies {
  userRepository: UserRepository;
  addressRepository: AddressRepository;
  restaurantRepository: RestaurantRepository;
  cartRepository: CartRepository;
  orderRepository: OrderRepository;
  conversationRepository: ConversationRepository;
  restaurantService?: RestaurantService;
  cartService?: CartService;
  orderService?: OrderService;
  requireAuth?: RequestHandler;
  orderServiceOptions?: OrderServiceOptions;
  conversationServiceOptions?: ConversationServiceOptions;
}

export function createApiRouter(deps: ApiRouterDependencies): ExpressRouter {
  const apiRouter: ExpressRouter = Router();
  const authService = createAuthService(deps.userRepository);
  const addressService = createAddressService(deps.addressRepository);
  const restaurantService =
    deps.restaurantService ?? createRestaurantService(deps.restaurantRepository);
  const cartService = deps.cartService ?? createCartService(deps.cartRepository);
  const orderService =
    deps.orderService ?? createOrderService(deps.orderRepository, deps.orderServiceOptions);
  const conversationService = createConversationService(
    deps.conversationRepository,
    cartService,
    orderService,
    deps.conversationServiceOptions,
  );
  const requireAuth = deps.requireAuth ?? createRequireAuth(deps.userRepository);
  const optionalAuth = createOptionalAuth(deps.userRepository);

  apiRouter.use('/health', healthRouter);
  apiRouter.use('/auth', createAuthRouter(authService, requireAuth));
  apiRouter.use('/eval', createEvalRouter(authService));
  apiRouter.use('/addresses', createAddressRouter(addressService, requireAuth));
  apiRouter.use('/restaurants', createRestaurantRouter(restaurantService, optionalAuth));
  apiRouter.use('/cart', createCartRouter(cartService, requireAuth));
  apiRouter.use('/orders', createOrderRouter(orderService, requireAuth));
  apiRouter.use('/conversations', createConversationRouter(conversationService, requireAuth));

  return apiRouter;
}
