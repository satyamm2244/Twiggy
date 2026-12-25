import {
  ConflictError,
  MAX_CART_ITEM_QUANTITY,
  NotFoundError,
  ValidationError,
  type AddCartItemRequest,
  type CartItemResponse,
  type CartResponse,
  type UpdateCartItemRequest,
  type UserProfile,
} from '@twiggy-genie/shared';
import type { CartRecord, CartRepository } from '../repositories/cart.repository.js';
import { assertDishAllowedForUser } from './dietary-guardrail.service.js';

export interface CartService {
  getCart(userId: string): Promise<CartResponse>;
  addItem(userProfile: UserProfile, input: AddCartItemRequest): Promise<CartResponse>;
  updateItem(
    userProfile: UserProfile,
    itemId: string,
    input: UpdateCartItemRequest,
  ): Promise<CartResponse>;
  removeItem(userId: string, itemId: string): Promise<CartResponse>;
  clearCart(userId: string): Promise<CartResponse>;
}

function roundToPaise(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function mapCartResponse(cart: CartRecord): CartResponse {
  let subtotalInr = 0;
  let itemCount = 0;

  const items: CartItemResponse[] = cart.items.map((item) => {
    const unitPriceInr = roundToPaise(item.dish.priceInr);
    const lineTotalInr = roundToPaise(unitPriceInr * item.quantity);
    const hasAllergenData = Array.isArray(item.dish.allergens);

    subtotalInr = roundToPaise(subtotalInr + lineTotalInr);
    itemCount += item.quantity;

    return {
      id: item.id,
      dishId: item.dish.id,
      restaurantId: item.dish.restaurantId,
      dishName: item.dish.name,
      vegType: item.dish.vegType,
      jainFriendly: item.dish.jainFriendly,
      allergens: hasAllergenData ? item.dish.allergens! : null,
      allergenInfoStatus: hasAllergenData ? 'provided' : 'unknown',
      unitPriceInr,
      quantity: item.quantity,
      lineTotalInr,
      isAvailable: item.dish.isAvailable,
      prepMinutes: item.dish.prepMinutes,
    };
  });

  // Delivery fee and taxes are calculated during checkout when delivery address is selected.
  const deliveryFeeInr = 0;
  const taxesInr = 0;
  const discountInr = 0;
  const totalInr = roundToPaise(subtotalInr + deliveryFeeInr + taxesInr - discountInr);

  return {
    id: cart.id,
    userId: cart.userId,
    restaurantId: cart.restaurantId,
    restaurantName: cart.restaurantName,
    restaurantIsOpen: cart.restaurantIsOpen,
    version: cart.version,
    items,
    itemCount,
    pricing: {
      subtotalInr,
      deliveryFeeInr,
      taxesInr,
      discountInr,
      totalInr,
      currency: 'INR',
    },
    updatedAt: cart.updatedAt.toISOString(),
  };
}

export function createCartService(cartRepository: CartRepository): CartService {
  return {
    async getCart(userId: string): Promise<CartResponse> {
      const cart = await cartRepository.withUserCartTransaction(userId, (tx) =>
        tx.getOrCreateCart(userId),
      );
      return mapCartResponse(cart);
    },

    async addItem(userProfile: UserProfile, input: AddCartItemRequest): Promise<CartResponse> {
      const updated = await cartRepository.withUserCartTransaction(userProfile.id, async (tx) => {
        const cart = await tx.getOrCreateCart(userProfile.id);
        const dish = await tx.findDishWithRestaurant(input.dishId);

        if (!dish) {
          throw new NotFoundError(`Dish not found: ${input.dishId}`);
        }

        if (!dish.restaurantIsOpen) {
          throw new ConflictError(
            `Restaurant "${dish.restaurantName}" is currently closed and not accepting orders.`,
          );
        }

        if (!dish.isAvailable) {
          throw new ValidationError(`Dish "${dish.name}" is currently unavailable.`, [
            { path: 'dishId', message: 'dish_unavailable' },
          ]);
        }

        if (cart.restaurantId !== null && cart.restaurantId !== dish.restaurantId) {
          throw new ConflictError(
            `Your cart already contains items from restaurant ${cart.restaurantId}. Clear your cart before adding dishes from ${dish.restaurantId}.`,
          );
        }

        // Enforce dietary & allergen guardrails on every add.
        assertDishAllowedForUser(dish, {
          diet: userProfile.profile.diet,
          allergens: userProfile.profile.allergens,
        });

        const existingItem = cart.items.find((item) => item.dishId === dish.id);
        const nextQuantity = existingItem ? existingItem.quantity + input.quantity : input.quantity;

        if (nextQuantity > MAX_CART_ITEM_QUANTITY) {
          throw new ValidationError(`Maximum quantity per dish is ${MAX_CART_ITEM_QUANTITY}.`, [
            { path: 'quantity', message: 'max_quantity_exceeded' },
          ]);
        }

        if (existingItem) {
          await tx.updateItemQuantity(existingItem.id, cart.id, nextQuantity);
        } else {
          await tx.createItem(cart.id, dish.id, nextQuantity);
        }

        await tx.bumpCartState({
          cartId: cart.id,
          expectedVersion: cart.version,
          restaurantId: dish.restaurantId,
        });

        return tx.reloadCart(cart.id);
      });

      return mapCartResponse(updated);
    },

    async updateItem(
      userProfile: UserProfile,
      itemId: string,
      input: UpdateCartItemRequest,
    ): Promise<CartResponse> {
      const updated = await cartRepository.withUserCartTransaction(userProfile.id, async (tx) => {
        const cart = await tx.getOrCreateCart(userProfile.id);
        const existingItem = cart.items.find((item) => item.id === itemId);

        if (!existingItem) {
          throw new NotFoundError(`Cart item not found: ${itemId}`);
        }

        // Revalidate dish, restaurant status, and dietary/allergen guardrails when increasing quantity.
        if (input.quantity > existingItem.quantity) {
          const dish = await tx.findDishWithRestaurant(existingItem.dishId);
          if (!dish) {
            throw new NotFoundError(`Dish not found: ${existingItem.dishId}`);
          }

          if (!dish.restaurantIsOpen) {
            throw new ConflictError(
              `Restaurant "${dish.restaurantName}" is currently closed and not accepting orders.`,
            );
          }

          if (!dish.isAvailable) {
            throw new ValidationError(`Dish "${dish.name}" is currently unavailable.`, [
              { path: 'dishId', message: 'dish_unavailable' },
            ]);
          }

          assertDishAllowedForUser(dish, {
            diet: userProfile.profile.diet,
            allergens: userProfile.profile.allergens,
          });
        }

        if (input.quantity === existingItem.quantity) {
          return cart;
        }

        await tx.updateItemQuantity(existingItem.id, cart.id, input.quantity);
        await tx.bumpCartState({
          cartId: cart.id,
          expectedVersion: cart.version,
          restaurantId: cart.restaurantId,
        });

        return tx.reloadCart(cart.id);
      });

      return mapCartResponse(updated);
    },

    async removeItem(userId: string, itemId: string): Promise<CartResponse> {
      const updated = await cartRepository.withUserCartTransaction(userId, async (tx) => {
        const cart = await tx.getOrCreateCart(userId);
        const existingItem = cart.items.find((item) => item.id === itemId);

        if (!existingItem) {
          throw new NotFoundError(`Cart item not found: ${itemId}`);
        }

        await tx.deleteItem(existingItem.id, cart.id);

        const nextRestaurantId = cart.items.length === 1 ? null : cart.restaurantId;
        await tx.bumpCartState({
          cartId: cart.id,
          expectedVersion: cart.version,
          restaurantId: nextRestaurantId,
        });

        return tx.reloadCart(cart.id);
      });

      return mapCartResponse(updated);
    },

    async clearCart(userId: string): Promise<CartResponse> {
      const updated = await cartRepository.withUserCartTransaction(userId, async (tx) => {
        const cart = await tx.getOrCreateCart(userId);

        if (cart.items.length === 0 && cart.restaurantId === null) {
          return cart;
        }

        await tx.clearItems(cart.id);
        await tx.bumpCartState({
          cartId: cart.id,
          expectedVersion: cart.version,
          restaurantId: null,
        });

        return tx.reloadCart(cart.id);
      });

      return mapCartResponse(updated);
    },
  };
}
