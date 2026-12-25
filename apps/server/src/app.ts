import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { getPrismaClient } from './config/database.js';
import { env, getAllowedOrigins } from './config/env.js';
import { createMcpRouter } from './mcp/mcp.router.js';
import { createRequireAuth } from './middleware/auth.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFoundHandler } from './middleware/not-found.js';
import { requestLogger } from './middleware/request-logger.js';
import {
  createPrismaAddressRepository,
  type AddressRepository,
} from './repositories/address.repository.js';
import { createPrismaCartRepository, type CartRepository } from './repositories/cart.repository.js';
import {
  createPrismaConversationRepository,
  type ConversationRepository,
} from './repositories/conversation.repository.js';
import {
  createPrismaOrderRepository,
  type OrderRepository,
} from './repositories/order.repository.js';
import {
  createPrismaRestaurantRepository,
  type RestaurantRepository,
} from './repositories/restaurant.repository.js';
import { createPrismaUserRepository, type UserRepository } from './repositories/user.repository.js';
import { createApiRouter } from './routes/index.js';
import { createCartService } from './services/cart.service.js';
import type { ConversationServiceOptions } from './services/conversation.service.js';
import { createOrderService, type OrderServiceOptions } from './services/order.service.js';
import { createRestaurantService } from './services/restaurant.service.js';

export interface AppDependencies {
  userRepository?: UserRepository;
  addressRepository?: AddressRepository;
  restaurantRepository?: RestaurantRepository;
  cartRepository?: CartRepository;
  orderRepository?: OrderRepository;
  conversationRepository?: ConversationRepository;
  orderServiceOptions?: OrderServiceOptions;
  conversationServiceOptions?: ConversationServiceOptions;
}

export function createApp(deps: AppDependencies = {}): Express {
  const app = express();
  const allowedOrigins = getAllowedOrigins(env.CORS_ORIGIN);
  const needsPrisma =
    !deps.userRepository ||
    !deps.addressRepository ||
    !deps.restaurantRepository ||
    !deps.cartRepository ||
    !deps.orderRepository ||
    !deps.conversationRepository;
  const prisma = needsPrisma ? getPrismaClient() : undefined;
  const userRepository = deps.userRepository ?? createPrismaUserRepository(prisma!);
  const addressRepository = deps.addressRepository ?? createPrismaAddressRepository(prisma!);
  const restaurantRepository =
    deps.restaurantRepository ?? createPrismaRestaurantRepository(prisma!);
  const cartRepository = deps.cartRepository ?? createPrismaCartRepository(prisma!);
  const orderRepository = deps.orderRepository ?? createPrismaOrderRepository(prisma!);
  const conversationRepository =
    deps.conversationRepository ?? createPrismaConversationRepository(prisma!);

  // Share the exact same service and auth middleware instances between /api and /mcp.
  const restaurantService = createRestaurantService(restaurantRepository);
  const cartService = createCartService(cartRepository);
  const orderService = createOrderService(orderRepository, deps.orderServiceOptions);
  const requireAuth = createRequireAuth(userRepository);

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'Mcp-Protocol-Version', 'Mcp-Session-Id'],
      exposedHeaders: ['Mcp-Session-Id'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger);

  app.use(
    '/api',
    createApiRouter({
      userRepository,
      addressRepository,
      restaurantRepository,
      cartRepository,
      orderRepository,
      conversationRepository,
      restaurantService,
      cartService,
      orderService,
      requireAuth,
      conversationServiceOptions: deps.conversationServiceOptions,
    }),
  );

  app.use('/mcp', createMcpRouter({ restaurantService, cartService, orderService }, requireAuth));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
