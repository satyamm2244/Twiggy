import type { Prisma, PrismaClient } from '@prisma/client';
import { ConflictError, type DishVegType } from '@twiggy-genie/shared';

export interface CartDishSnapshot {
  id: string;
  restaurantId: string;
  restaurantName: string;
  restaurantIsOpen: boolean;
  name: string;
  vegType: DishVegType;
  jainFriendly: boolean;
  allergens: string[] | null;
  priceInr: number;
  prepMinutes: number;
  isAvailable: boolean;
}

export interface CartItemRecord {
  id: string;
  cartId: string;
  dishId: string;
  quantity: number;
  dish: CartDishSnapshot;
}

export interface CartRecord {
  id: string;
  userId: string;
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantIsOpen: boolean | null;
  version: number;
  updatedAt: Date;
  items: CartItemRecord[];
}

export interface CartTransactionClient {
  getOrCreateCart(userId: string): Promise<CartRecord>;
  findDishWithRestaurant(dishId: string): Promise<CartDishSnapshot | null>;
  createItem(cartId: string, dishId: string, quantity: number): Promise<void>;
  updateItemQuantity(itemId: string, cartId: string, quantity: number): Promise<void>;
  deleteItem(itemId: string, cartId: string): Promise<void>;
  clearItems(cartId: string): Promise<void>;
  bumpCartState(options: {
    cartId: string;
    expectedVersion: number;
    restaurantId: string | null;
  }): Promise<void>;
  reloadCart(cartId: string): Promise<CartRecord>;
}

export interface CartRepository {
  withUserCartTransaction<T>(
    userId: string,
    fn: (tx: CartTransactionClient) => Promise<T>,
  ): Promise<T>;
}

function toNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

const cartInclude = {
  restaurant: {
    select: {
      id: true,
      name: true,
      isOpen: true,
    },
  },
  items: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
    select: {
      id: true,
      cartId: true,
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
          restaurant: {
            select: {
              id: true,
              name: true,
              isOpen: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.CartInclude;

type PrismaCartWithItems = Prisma.CartGetPayload<{ include: typeof cartInclude }>;

function mapCartRecord(row: PrismaCartWithItems): CartRecord {
  return {
    id: row.id,
    userId: row.userId,
    restaurantId: row.restaurantId,
    restaurantName: row.restaurant?.name ?? null,
    restaurantIsOpen: row.restaurant?.isOpen ?? null,
    version: row.version,
    updatedAt: row.updatedAt,
    items: row.items.map((item) => ({
      id: item.id,
      cartId: item.cartId,
      dishId: item.dishId,
      quantity: item.quantity,
      dish: {
        id: item.dish.id,
        restaurantId: item.dish.restaurantId,
        restaurantName: item.dish.restaurant.name,
        restaurantIsOpen: item.dish.restaurant.isOpen,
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
}

export function createPrismaCartRepository(prisma: PrismaClient): CartRepository {
  return {
    async withUserCartTransaction<T>(
      userId: string,
      fn: (tx: CartTransactionClient) => Promise<T>,
    ): Promise<T> {
      return prisma.$transaction(
        async (prismaTx) => {
          // Ensure a cart row exists, then lock it FOR UPDATE so concurrent mutations
          // for the same user serialize cleanly and never lose version increments.
          await prismaTx.cart.upsert({
            where: { userId },
            create: { userId, version: 1 },
            update: {},
            select: { id: true },
          });

          await prismaTx.$queryRaw`SELECT id FROM carts WHERE user_id = ${userId}::uuid FOR UPDATE`;

          const txClient: CartTransactionClient = {
            async getOrCreateCart(targetUserId: string): Promise<CartRecord> {
              const row = await prismaTx.cart.findUniqueOrThrow({
                where: { userId: targetUserId },
                include: cartInclude,
              });
              return mapCartRecord(row);
            },

            async findDishWithRestaurant(dishId: string): Promise<CartDishSnapshot | null> {
              const dish = await prismaTx.dish.findUnique({
                where: { id: dishId },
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
                  restaurant: {
                    select: {
                      id: true,
                      name: true,
                      isOpen: true,
                    },
                  },
                },
              });

              if (!dish) return null;

              return {
                id: dish.id,
                restaurantId: dish.restaurantId,
                restaurantName: dish.restaurant.name,
                restaurantIsOpen: dish.restaurant.isOpen,
                name: dish.name,
                vegType: dish.vegType,
                jainFriendly: dish.jainFriendly,
                allergens: Array.isArray(dish.allergens) ? dish.allergens : null,
                priceInr: toNumber(dish.price),
                prepMinutes: dish.prepMinutes,
                isAvailable: dish.isAvailable,
              };
            },

            async createItem(cartId: string, dishId: string, quantity: number): Promise<void> {
              await prismaTx.cartItem.create({
                data: { cartId, dishId, quantity },
              });
            },

            async updateItemQuantity(
              itemId: string,
              cartId: string,
              quantity: number,
            ): Promise<void> {
              await prismaTx.cartItem.updateMany({
                where: { id: itemId, cartId },
                data: { quantity },
              });
            },

            async deleteItem(itemId: string, cartId: string): Promise<void> {
              await prismaTx.cartItem.deleteMany({
                where: { id: itemId, cartId },
              });
            },

            async clearItems(cartId: string): Promise<void> {
              await prismaTx.cartItem.deleteMany({
                where: { cartId },
              });
            },

            async bumpCartState({ cartId, expectedVersion, restaurantId }): Promise<void> {
              const updated = await prismaTx.cart.updateMany({
                where: { id: cartId, version: expectedVersion },
                data: {
                  restaurantId,
                  version: { increment: 1 },
                },
              });

              if (updated.count !== 1) {
                throw new ConflictError('Cart was modified concurrently. Please retry.');
              }

              // Any cart modification immediately invalidates pending order confirmations.
              await prismaTx.orderConfirmation.updateMany({
                where: {
                  cartId,
                  status: 'pending',
                },
                data: {
                  status: 'cancelled',
                },
              });
            },

            async reloadCart(cartId: string): Promise<CartRecord> {
              const row = await prismaTx.cart.findUniqueOrThrow({
                where: { id: cartId },
                include: cartInclude,
              });
              return mapCartRecord(row);
            },
          };

          return fn(txClient);
        },
        { maxWait: 5000, timeout: 10000 },
      );
    },
  };
}
