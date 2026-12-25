import type { Prisma, PrismaClient } from '@prisma/client';
import {
  ConflictError,
  type DishVegType,
  type OrderConfirmationStatus,
  type OrderDeliveryAddressSnapshot,
  type OrderRestaurantSnapshot,
  type OrderStatus,
  type OrderStatusActor,
  type PriceBreakdown,
} from '@twiggy-genie/shared';

export interface OrderCartDishRecord {
  id: string;
  restaurantId: string;
  name: string;
  vegType: DishVegType;
  jainFriendly: boolean;
  allergens: string[] | null;
  priceInr: number;
  prepMinutes: number;
  isAvailable: boolean;
}

export interface OrderCartRestaurantRecord {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  openHours: string;
  isOpen: boolean;
  lat: number;
  lng: number;
}

export interface OrderCartSnapshot {
  id: string;
  userId: string;
  version: number;
  restaurant: OrderCartRestaurantRecord | null;
  items: Array<{
    id: string;
    dishId: string;
    quantity: number;
    dish: OrderCartDishRecord;
  }>;
}

export interface OrderConfirmationRecord {
  id: string;
  tokenHash: string;
  userId: string;
  cartId: string;
  cartVersion: number;
  expectedTotalInr: number;
  requiresHighValueApproval: boolean;
  highValueApprovalHash: string | null;
  highValueApprovedAt: Date | null;
  orderId: string | null;
  status: OrderConfirmationStatus;
  expiresAt: Date;
  confirmedAt: Date | null;
}

export interface OrderStatusHistoryRecord {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actor: OrderStatusActor;
  reason?: string;
  createdAt: Date;
}

export interface PersistedOrderRecord {
  id: string;
  userId: string;
  restaurant: OrderRestaurantSnapshot;
  status: OrderStatus;
  deliveryAddress: OrderDeliveryAddressSnapshot;
  deliveryInstructions?: string;
  items: Array<{
    id: string;
    dishId: string;
    dishName: string;
    unitPriceInr: number;
    quantity: number;
    lineTotalInr: number;
  }>;
  pricing: PriceBreakdown;
  statusHistory: OrderStatusHistoryRecord[];
  createdAt: Date;
  updatedAt: Date;
}

export interface EligibleSimulationOrder {
  id: string;
  status: OrderStatus;
  updatedAt: Date;
}

export interface TransitionOrderStatusInput {
  orderId: string;
  expectedFromStatus?: OrderStatus;
  toStatus: OrderStatus;
  actor: OrderStatusActor;
  reason?: string;
  userId?: string;
  transitionedAt: Date;
  validateTransition: (currentStatus: OrderStatus) => void;
}

export interface CreateConfirmationInput {
  tokenHash: string;
  userId: string;
  cartId: string;
  cartVersion: number;
  expectedTotalInr: number;
  requiresHighValueApproval: boolean;
  expiresAt: Date;
}

export interface CreateOrderInput {
  userId: string;
  restaurantId: string;
  addressId: string | null;
  deliveryAddressSnapshot: OrderDeliveryAddressSnapshot;
  deliveryInstructions?: string;
  pricing: PriceBreakdown;
  items: Array<{
    dishId: string;
    dishNameSnapshot: string;
    unitPriceInr: number;
    quantity: number;
    lineTotalInr: number;
  }>;
}

export interface OrderTransactionClient {
  getLockedCart(userId: string): Promise<OrderCartSnapshot | null>;
  findUserAddress(userId: string, addressId?: string): Promise<OrderDeliveryAddressSnapshot | null>;
  cancelPendingConfirmationsForCart(cartId: string): Promise<void>;
  createConfirmation(input: CreateConfirmationInput): Promise<OrderConfirmationRecord>;
  findLockedConfirmationByHash(tokenHash: string): Promise<OrderConfirmationRecord | null>;
  markConfirmationExpired(confirmationId: string): Promise<void>;
  recordHighValueApproval(options: {
    confirmationId: string;
    approvalHash: string;
    approvedAt: Date;
  }): Promise<void>;
  consumeConfirmationAndCreateOrder(options: {
    confirmationId: string;
    cartId: string;
    expectedCartVersion: number;
    confirmedAt: Date;
    orderInput: CreateOrderInput;
  }): Promise<PersistedOrderRecord>;
}

export interface OrderRepository {
  withOrderTransaction<T>(
    userId: string,
    fn: (tx: OrderTransactionClient) => Promise<T>,
  ): Promise<T>;
  findOrdersByUserId(userId: string): Promise<PersistedOrderRecord[]>;
  findOrderByIdForUser(userId: string, orderId: string): Promise<PersistedOrderRecord | null>;
  transitionOrderStatus(input: TransitionOrderStatusInput): Promise<PersistedOrderRecord | null>;
  findOrdersEligibleForSimulation(options: {
    statuses: readonly OrderStatus[];
    cutoffByStatus: Partial<Record<OrderStatus, Date>>;
    limit: number;
  }): Promise<EligibleSimulationOrder[]>;
}

function toNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

const orderInclude = {
  restaurant: {
    select: {
      id: true,
      name: true,
      city: true,
      cuisine: true,
      openHours: true,
      isOpen: true,
    },
  },
  items: {
    orderBy: [{ id: 'asc' as const }],
    select: {
      id: true,
      dishId: true,
      dishNameSnapshot: true,
      unitPriceInr: true,
      quantity: true,
      lineTotalInr: true,
    },
  },
  statusHistory: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
    select: {
      id: true,
      fromStatus: true,
      toStatus: true,
      actor: true,
      reason: true,
      createdAt: true,
    },
  },
} satisfies Prisma.OrderInclude;

type PrismaOrderWithRelations = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

function mapOrder(row: PrismaOrderWithRelations): PersistedOrderRecord {
  return {
    id: row.id,
    userId: row.userId,
    restaurant: {
      id: row.restaurant.id,
      name: row.restaurant.name,
      city: row.restaurant.city,
      cuisine: row.restaurant.cuisine,
      openHours: row.restaurant.openHours,
      isOpen: row.restaurant.isOpen,
    },
    status: row.status,
    deliveryAddress: row.deliveryAddressSnapshot as unknown as OrderDeliveryAddressSnapshot,
    ...(row.deliveryInstructions ? { deliveryInstructions: row.deliveryInstructions } : {}),
    items: row.items.map((item) => ({
      id: item.id,
      dishId: item.dishId,
      dishName: item.dishNameSnapshot,
      unitPriceInr: toNumber(item.unitPriceInr),
      quantity: item.quantity,
      lineTotalInr: toNumber(item.lineTotalInr),
    })),
    pricing: {
      subtotalInr: toNumber(row.subtotalInr),
      deliveryFeeInr: toNumber(row.deliveryFeeInr),
      taxesInr: toNumber(row.taxesInr),
      discountInr: toNumber(row.discountInr),
      totalInr: toNumber(row.totalInr),
      currency: 'INR',
    },
    statusHistory: row.statusHistory.map((entry) => ({
      id: entry.id,
      fromStatus: entry.fromStatus,
      toStatus: entry.toStatus,
      actor: entry.actor,
      ...(entry.reason ? { reason: entry.reason } : {}),
      createdAt: entry.createdAt,
    })),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapConfirmation(row: {
  id: string;
  tokenHash: string;
  userId: string;
  cartId: string;
  cartVersion: number;
  expectedTotalInr: { toNumber(): number } | number;
  requiresHighValueApproval: boolean;
  highValueApprovalHash: string | null;
  highValueApprovedAt: Date | null;
  orderId: string | null;
  status: OrderConfirmationStatus;
  expiresAt: Date;
  confirmedAt: Date | null;
}): OrderConfirmationRecord {
  return {
    id: row.id,
    tokenHash: row.tokenHash,
    userId: row.userId,
    cartId: row.cartId,
    cartVersion: row.cartVersion,
    expectedTotalInr: toNumber(row.expectedTotalInr),
    requiresHighValueApproval: row.requiresHighValueApproval,
    highValueApprovalHash: row.highValueApprovalHash,
    highValueApprovedAt: row.highValueApprovedAt,
    orderId: row.orderId,
    status: row.status,
    expiresAt: row.expiresAt,
    confirmedAt: row.confirmedAt,
  };
}

export function createPrismaOrderRepository(prisma: PrismaClient): OrderRepository {
  return {
    async withOrderTransaction<T>(
      userId: string,
      fn: (tx: OrderTransactionClient) => Promise<T>,
    ): Promise<T> {
      return prisma.$transaction(
        async (prismaTx) => {
          // Ensure cart exists and lock it FOR UPDATE so cart updates and order placements
          // for the same user strictly serialize.
          await prismaTx.cart.upsert({
            where: { userId },
            create: { userId, version: 1 },
            update: {},
            select: { id: true },
          });
          await prismaTx.$queryRaw`SELECT id FROM carts WHERE user_id = ${userId}::uuid FOR UPDATE`;

          const txClient: OrderTransactionClient = {
            async getLockedCart(targetUserId: string): Promise<OrderCartSnapshot | null> {
              const row = await prismaTx.cart.findUnique({
                where: { userId: targetUserId },
                include: {
                  restaurant: {
                    select: {
                      id: true,
                      name: true,
                      city: true,
                      cuisine: true,
                      openHours: true,
                      isOpen: true,
                      lat: true,
                      lng: true,
                    },
                  },
                  items: {
                    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                    select: {
                      id: true,
                      dishId: true,
                      quantity: true,
                      dish: {
                        select: {
                          id: true,
                          restaurantId: true,
                          name: true,
                          vegType: true,
                          jainFriendly: true,
                          allergens: true,
                          price: true,
                          prepMinutes: true,
                          isAvailable: true,
                        },
                      },
                    },
                  },
                },
              });

              if (!row) return null;

              return {
                id: row.id,
                userId: row.userId,
                version: row.version,
                restaurant: row.restaurant,
                items: row.items.map((item) => ({
                  id: item.id,
                  dishId: item.dishId,
                  quantity: item.quantity,
                  dish: {
                    id: item.dish.id,
                    restaurantId: item.dish.restaurantId,
                    name: item.dish.name,
                    vegType: item.dish.vegType,
                    jainFriendly: item.dish.jainFriendly,
                    allergens: Array.isArray(item.dish.allergens) ? item.dish.allergens : null,
                    priceInr: toNumber(item.dish.price),
                    prepMinutes: item.dish.prepMinutes,
                    isAvailable: item.dish.isAvailable,
                  },
                })),
              };
            },

            async findUserAddress(
              targetUserId: string,
              addressId?: string,
            ): Promise<OrderDeliveryAddressSnapshot | null> {
              const row = addressId
                ? await prismaTx.address.findFirst({
                    where: { id: addressId, userId: targetUserId },
                  })
                : await prismaTx.address.findFirst({
                    where: { userId: targetUserId },
                    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
                  });

              if (!row) return null;

              return {
                id: row.id,
                label: row.label,
                line1: row.line1,
                ...(row.line2 ? { line2: row.line2 } : {}),
                city: row.city,
                state: row.state,
                postalCode: row.postalCode,
                lat: row.lat,
                lng: row.lng,
              };
            },

            async cancelPendingConfirmationsForCart(cartId: string): Promise<void> {
              await prismaTx.orderConfirmation.updateMany({
                where: { cartId, status: 'pending' },
                data: { status: 'cancelled' },
              });
            },

            async createConfirmation(
              input: CreateConfirmationInput,
            ): Promise<OrderConfirmationRecord> {
              const row = await prismaTx.orderConfirmation.create({
                data: {
                  tokenHash: input.tokenHash,
                  userId: input.userId,
                  cartId: input.cartId,
                  cartVersion: input.cartVersion,
                  expectedTotalInr: input.expectedTotalInr,
                  requiresHighValueApproval: input.requiresHighValueApproval,
                  status: 'pending',
                  expiresAt: input.expiresAt,
                },
              });
              return mapConfirmation(row);
            },

            async findLockedConfirmationByHash(
              tokenHash: string,
            ): Promise<OrderConfirmationRecord | null> {
              const locked = await prismaTx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM order_confirmations WHERE token_hash = ${tokenHash} FOR UPDATE
              `;
              if (locked.length === 0) return null;

              const row = await prismaTx.orderConfirmation.findUnique({
                where: { id: locked[0]!.id },
              });
              return row ? mapConfirmation(row) : null;
            },

            async markConfirmationExpired(confirmationId: string): Promise<void> {
              await prismaTx.orderConfirmation.updateMany({
                where: { id: confirmationId, status: 'pending' },
                data: { status: 'expired' },
              });
            },

            async recordHighValueApproval({
              confirmationId,
              approvalHash,
              approvedAt,
            }): Promise<void> {
              const updated = await prismaTx.orderConfirmation.updateMany({
                where: { id: confirmationId, status: 'pending' },
                data: {
                  highValueApprovalHash: approvalHash,
                  highValueApprovedAt: approvedAt,
                },
              });
              if (updated.count !== 1) {
                throw new ConflictError('Order confirmation is no longer pending.');
              }
            },

            async consumeConfirmationAndCreateOrder({
              confirmationId,
              cartId,
              expectedCartVersion,
              confirmedAt,
              orderInput,
            }): Promise<PersistedOrderRecord> {
              // Conditional atomic claim prevents duplicate/concurrent order placement.
              const claimed = await prismaTx.orderConfirmation.updateMany({
                where: { id: confirmationId, status: 'pending' },
                data: { status: 'confirmed', confirmedAt },
              });
              if (claimed.count !== 1) {
                throw new ConflictError('Order confirmation has already been used or invalidated.');
              }

              const createdOrder = await prismaTx.order.create({
                data: {
                  userId: orderInput.userId,
                  restaurantId: orderInput.restaurantId,
                  addressId: orderInput.addressId,
                  deliveryAddressSnapshot:
                    orderInput.deliveryAddressSnapshot as unknown as Prisma.InputJsonValue,
                  deliveryInstructions: orderInput.deliveryInstructions ?? null,
                  status: 'placed',
                  subtotalInr: orderInput.pricing.subtotalInr,
                  deliveryFeeInr: orderInput.pricing.deliveryFeeInr,
                  taxesInr: orderInput.pricing.taxesInr,
                  discountInr: orderInput.pricing.discountInr,
                  totalInr: orderInput.pricing.totalInr,
                  currency: orderInput.pricing.currency,
                  items: {
                    create: orderInput.items.map((item) => ({
                      dishId: item.dishId,
                      dishNameSnapshot: item.dishNameSnapshot,
                      unitPriceInr: item.unitPriceInr,
                      quantity: item.quantity,
                      lineTotalInr: item.lineTotalInr,
                    })),
                  },
                  statusHistory: {
                    create: {
                      fromStatus: null,
                      toStatus: 'placed',
                      actor: 'user',
                      reason: 'Order placed after confirmation',
                      createdAt: confirmedAt,
                    },
                  },
                },
                include: orderInclude,
              });

              await prismaTx.orderConfirmation.update({
                where: { id: confirmationId },
                data: { orderId: createdOrder.id },
              });

              // Clear cart only after order and order items are created.
              await prismaTx.cartItem.deleteMany({ where: { cartId } });

              const cartUpdated = await prismaTx.cart.updateMany({
                where: { id: cartId, version: expectedCartVersion },
                data: {
                  restaurantId: null,
                  version: { increment: 1 },
                },
              });
              if (cartUpdated.count !== 1) {
                throw new ConflictError('Cart was modified during order placement. Please retry.');
              }

              return mapOrder(createdOrder);
            },
          };

          return fn(txClient);
        },
        { maxWait: 5000, timeout: 15000 },
      );
    },

    async findOrdersByUserId(userId: string): Promise<PersistedOrderRecord[]> {
      const rows = await prisma.order.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: orderInclude,
      });
      return rows.map(mapOrder);
    },

    async findOrderByIdForUser(
      userId: string,
      orderId: string,
    ): Promise<PersistedOrderRecord | null> {
      const row = await prisma.order.findFirst({
        where: { id: orderId, userId },
        include: orderInclude,
      });
      return row ? mapOrder(row) : null;
    },

    async transitionOrderStatus(
      input: TransitionOrderStatusInput,
    ): Promise<PersistedOrderRecord | null> {
      return prisma.$transaction(
        async (prismaTx) => {
          const lockedRows = await prismaTx.$queryRaw<
            Array<{ id: string; user_id: string; status: OrderStatus }>
          >`
            SELECT id, user_id, status
            FROM orders
            WHERE id = ${input.orderId}::uuid
            FOR UPDATE
          `;

          if (lockedRows.length === 0) {
            return null;
          }

          const current = lockedRows[0]!;
          if (input.userId && current.user_id !== input.userId) {
            return null;
          }

          if (input.expectedFromStatus && current.status !== input.expectedFromStatus) {
            throw new ConflictError(
              `Order status changed concurrently from "${input.expectedFromStatus}" to "${current.status}".`,
            );
          }

          input.validateTransition(current.status);

          const updated = await prismaTx.order.update({
            where: { id: current.id },
            data: {
              status: input.toStatus,
              updatedAt: input.transitionedAt,
              statusHistory: {
                create: {
                  fromStatus: current.status,
                  toStatus: input.toStatus,
                  actor: input.actor,
                  reason: input.reason ?? null,
                  createdAt: input.transitionedAt,
                },
              },
            },
            include: orderInclude,
          });

          return mapOrder(updated);
        },
        { maxWait: 5000, timeout: 10000 },
      );
    },

    async findOrdersEligibleForSimulation(options): Promise<EligibleSimulationOrder[]> {
      const orConditions: Prisma.OrderWhereInput[] = [];
      for (const status of options.statuses) {
        const cutoff = options.cutoffByStatus[status];
        if (cutoff) {
          orConditions.push({
            status,
            updatedAt: { lte: cutoff },
          });
        }
      }

      if (orConditions.length === 0) {
        return [];
      }

      return prisma.order.findMany({
        where: { OR: orConditions },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        take: options.limit,
        select: {
          id: true,
          status: true,
          updatedAt: true,
        },
      });
    },
  };
}
