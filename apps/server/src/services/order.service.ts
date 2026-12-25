import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type CancelOrderRequest,
  type HighValueApprovalRequest,
  type HighValueApprovalResponse,
  type OrderDeliveryAddressSnapshot,
  type OrderListResponse,
  type OrderPreviewRequest,
  type OrderPreviewResponse,
  type OrderResponse,
  type PlaceOrderRequest,
  type UserProfile,
} from '@twiggy-genie/shared';
import { env } from '../config/env.js';
import type {
  OrderCartSnapshot,
  OrderRepository,
  PersistedOrderRecord,
} from '../repositories/order.repository.js';
import { generateSecureToken, hashesEqual, hashToken } from '../utils/tokens.js';
import { assertDishAllowedForUser } from './dietary-guardrail.service.js';
import { calculateDeliveryEta, type DeliveryEtaConfig } from './eta.service.js';
import { assertValidStatusTransition } from './order-lifecycle.service.js';
import {
  calculateOrderPricing,
  getDefaultOrderPricingConfig,
  isHighValueOrder,
  roundToPaise,
  type OrderPricingConfig,
} from './order-pricing.service.js';

export interface OrderServiceOptions {
  pricingConfig?: OrderPricingConfig;
  etaConfig?: DeliveryEtaConfig;
  confirmationTtlSeconds?: number;
  now?: () => Date;
}

export interface OrderService {
  previewOrder(userProfile: UserProfile, input: OrderPreviewRequest): Promise<OrderPreviewResponse>;
  approveHighValueOrder(
    userProfile: UserProfile,
    input: HighValueApprovalRequest,
  ): Promise<HighValueApprovalResponse>;
  placeOrder(userProfile: UserProfile, input: PlaceOrderRequest): Promise<OrderResponse>;
  listOrders(userId: string): Promise<OrderListResponse>;
  getOrderById(userId: string, orderId: string): Promise<OrderResponse>;
  cancelOrder(userId: string, orderId: string, input: CancelOrderRequest): Promise<OrderResponse>;
}

function mapOrderResponse(record: PersistedOrderRecord): OrderResponse {
  return {
    id: record.id,
    userId: record.userId,
    restaurant: record.restaurant,
    status: record.status,
    deliveryAddress: record.deliveryAddress,
    ...(record.deliveryInstructions ? { deliveryInstructions: record.deliveryInstructions } : {}),
    items: record.items,
    pricing: record.pricing,
    statusHistory: record.statusHistory.map((entry) => ({
      id: entry.id,
      fromStatus: entry.fromStatus,
      toStatus: entry.toStatus,
      actor: entry.actor,
      ...(entry.reason ? { reason: entry.reason } : {}),
      createdAt: entry.createdAt.toISOString(),
    })),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function validateCartForOrder(cart: OrderCartSnapshot | null, userProfile: UserProfile) {
  if (!cart || cart.items.length === 0) {
    throw new ValidationError(
      'Your cart is empty. Add items before previewing or placing an order.',
      [{ path: 'cart', message: 'cart_empty' }],
    );
  }

  if (!cart.restaurant) {
    throw new ConflictError('Cart is missing a valid restaurant reference.');
  }

  if (!cart.restaurant.isOpen) {
    throw new ConflictError(
      `Restaurant "${cart.restaurant.name}" is currently closed and not accepting orders.`,
    );
  }

  for (const item of cart.items) {
    if (item.dish.restaurantId !== cart.restaurant.id) {
      throw new ConflictError('Cart contains items from multiple restaurants.');
    }

    if (!item.dish.isAvailable) {
      throw new ValidationError(`Dish "${item.dish.name}" is currently unavailable.`, [
        { path: 'dishId', message: 'dish_unavailable' },
      ]);
    }

    assertDishAllowedForUser(item.dish, {
      diet: userProfile.profile.diet,
      allergens: userProfile.profile.allergens,
    });
  }

  return cart.restaurant;
}

function buildFallbackAddress(
  userProfile: UserProfile,
  restaurantCity: string,
): OrderDeliveryAddressSnapshot {
  return {
    label: 'Default',
    line1: 'Delivery address not specified',
    city: userProfile.profile.city ?? restaurantCity,
    state: 'India',
    postalCode: '000000',
    lat: null,
    lng: null,
  };
}

export function createOrderService(
  orderRepository: OrderRepository,
  options: OrderServiceOptions = {},
): OrderService {
  const pricingConfig = options.pricingConfig ?? getDefaultOrderPricingConfig();
  const confirmationTtlSeconds =
    options.confirmationTtlSeconds ?? env.ORDER_CONFIRMATION_TTL_SECONDS;
  const nowFn = options.now ?? (() => new Date());

  return {
    async previewOrder(
      userProfile: UserProfile,
      input: OrderPreviewRequest,
    ): Promise<OrderPreviewResponse> {
      return orderRepository.withOrderTransaction(userProfile.id, async (tx) => {
        const cart = await tx.getLockedCart(userProfile.id);
        const restaurant = validateCartForOrder(cart, userProfile);

        const deliveryAddress = await tx.findUserAddress(userProfile.id, input.addressId);
        if (input.addressId && !deliveryAddress) {
          throw new NotFoundError(`Address not found: ${input.addressId}`);
        }

        const pricingItems = cart!.items.map((item) => ({
          unitPriceInr: roundToPaise(item.dish.priceInr),
          quantity: item.quantity,
        }));
        const pricing = calculateOrderPricing(pricingItems, pricingConfig);

        const maxPrepMinutes = Math.max(...cart!.items.map((item) => item.dish.prepMinutes));
        const customerCoords =
          deliveryAddress && deliveryAddress.lat !== null && deliveryAddress.lng !== null
            ? { lat: deliveryAddress.lat, lng: deliveryAddress.lng }
            : null;
        const deliveryEta = calculateDeliveryEta({
          restaurantCoords: { lat: restaurant.lat, lng: restaurant.lng },
          customerCoords,
          prepMinutes: maxPrepMinutes,
          config: options.etaConfig,
        });

        // Invalidate older pending confirmations for this cart before issuing a fresh one.
        await tx.cancelPendingConfirmationsForCart(cart!.id);

        const confirmationId = generateSecureToken();
        const tokenHash = hashToken(confirmationId);
        const expiresAt = new Date(nowFn().getTime() + confirmationTtlSeconds * 1000);
        const requiresHighValueApproval = isHighValueOrder(
          pricing.totalInr,
          pricingConfig.highValueThresholdInr,
        );

        await tx.createConfirmation({
          tokenHash,
          userId: userProfile.id,
          cartId: cart!.id,
          cartVersion: cart!.version,
          expectedTotalInr: pricing.totalInr,
          requiresHighValueApproval,
          expiresAt,
        });

        return {
          confirmationId,
          expiresAt: expiresAt.toISOString(),
          cartId: cart!.id,
          cartVersion: cart!.version,
          restaurant: {
            id: restaurant.id,
            name: restaurant.name,
            city: restaurant.city,
            cuisine: restaurant.cuisine,
            openHours: restaurant.openHours,
            isOpen: restaurant.isOpen,
          },
          deliveryAddress,
          deliveryEta,
          items: cart!.items.map((item) => {
            const unitPriceInr = roundToPaise(item.dish.priceInr);
            return {
              dishId: item.dish.id,
              dishName: item.dish.name,
              vegType: item.dish.vegType,
              jainFriendly: item.dish.jainFriendly,
              unitPriceInr,
              quantity: item.quantity,
              lineTotalInr: roundToPaise(unitPriceInr * item.quantity),
              prepMinutes: item.dish.prepMinutes,
            };
          }),
          pricing,
          requiresHighValueApproval,
          highValueThresholdInr: pricingConfig.highValueThresholdInr,
        };
      });
    },

    async approveHighValueOrder(
      userProfile: UserProfile,
      input: HighValueApprovalRequest,
    ): Promise<HighValueApprovalResponse> {
      const tokenHash = hashToken(input.confirmationId);

      return orderRepository.withOrderTransaction(userProfile.id, async (tx) => {
        const confirmation = await tx.findLockedConfirmationByHash(tokenHash);
        if (!confirmation || confirmation.userId !== userProfile.id) {
          throw new NotFoundError('Order confirmation not found.');
        }

        if (confirmation.status !== 'pending') {
          throw new ConflictError(
            `Order confirmation is no longer valid (${confirmation.status}).`,
          );
        }

        const now = nowFn();
        if (confirmation.expiresAt.getTime() <= now.getTime()) {
          await tx.markConfirmationExpired(confirmation.id);
          throw new ConflictError('Order confirmation has expired. Please request a new preview.');
        }

        if (!confirmation.requiresHighValueApproval) {
          throw new ValidationError('This order does not require additional high-value approval.');
        }

        const cart = await tx.getLockedCart(userProfile.id);
        if (!cart || cart.id !== confirmation.cartId || cart.version !== confirmation.cartVersion) {
          throw new ConflictError(
            'Your cart changed since the preview was generated. Please request a new preview.',
          );
        }

        const approvalToken = generateSecureToken();
        const approvalHash = hashToken(approvalToken);

        await tx.recordHighValueApproval({
          confirmationId: confirmation.id,
          approvalHash,
          approvedAt: now,
        });

        return {
          approvalToken,
          expiresAt: confirmation.expiresAt.toISOString(),
          totalInr: confirmation.expectedTotalInr,
          highValueThresholdInr: pricingConfig.highValueThresholdInr,
        };
      });
    },

    async placeOrder(userProfile: UserProfile, input: PlaceOrderRequest): Promise<OrderResponse> {
      const tokenHash = hashToken(input.confirmationId);

      const persisted = await orderRepository.withOrderTransaction(userProfile.id, async (tx) => {
        const confirmation = await tx.findLockedConfirmationByHash(tokenHash);
        if (!confirmation || confirmation.userId !== userProfile.id) {
          throw new NotFoundError('Order confirmation not found.');
        }

        if (confirmation.status === 'confirmed') {
          throw new ConflictError('Order confirmation has already been used.');
        }

        if (confirmation.status !== 'pending') {
          throw new ConflictError(
            `Order confirmation is no longer valid (${confirmation.status}). Please request a new preview.`,
          );
        }

        const now = nowFn();
        if (confirmation.expiresAt.getTime() <= now.getTime()) {
          await tx.markConfirmationExpired(confirmation.id);
          throw new ConflictError('Order confirmation has expired. Please request a new preview.');
        }

        const cart = await tx.getLockedCart(userProfile.id);
        if (!cart || cart.id !== confirmation.cartId || cart.version !== confirmation.cartVersion) {
          throw new ConflictError(
            'Your cart changed since the preview was generated. Please request a new preview.',
          );
        }

        const restaurant = validateCartForOrder(cart, userProfile);

        const orderItems = cart.items.map((item) => {
          const unitPriceInr = roundToPaise(item.dish.priceInr);
          return {
            dishId: item.dish.id,
            dishNameSnapshot: item.dish.name,
            unitPriceInr,
            quantity: item.quantity,
            lineTotalInr: roundToPaise(unitPriceInr * item.quantity),
          };
        });
        const pricing = calculateOrderPricing(orderItems, pricingConfig);

        // Enforce exact total binding: any price change invalidates the preview confirmation.
        if (roundToPaise(pricing.totalInr) !== roundToPaise(confirmation.expectedTotalInr)) {
          throw new ConflictError(
            'Dish prices or order total changed since your preview. Please request a new preview.',
          );
        }

        // High-value order protection: ordinary preview confirmation is never sufficient above threshold.
        if (
          isHighValueOrder(pricing.totalInr, pricingConfig.highValueThresholdInr) ||
          confirmation.requiresHighValueApproval
        ) {
          if (
            !input.highValueApprovalToken ||
            !confirmation.highValueApprovalHash ||
            !confirmation.highValueApprovedAt
          ) {
            throw new ForbiddenError(
              `Orders above ₹${pricingConfig.highValueThresholdInr} require explicit high-value approval.`,
            );
          }

          const suppliedHash = hashToken(input.highValueApprovalToken);
          if (!hashesEqual(suppliedHash, confirmation.highValueApprovalHash)) {
            throw new ForbiddenError('Invalid high-value approval token.');
          }
        }

        const savedAddress = await tx.findUserAddress(userProfile.id, input.addressId);
        if (input.addressId && !savedAddress) {
          throw new NotFoundError(`Address not found: ${input.addressId}`);
        }
        const deliveryAddressSnapshot =
          savedAddress ?? buildFallbackAddress(userProfile, restaurant.city);

        return tx.consumeConfirmationAndCreateOrder({
          confirmationId: confirmation.id,
          cartId: cart.id,
          expectedCartVersion: cart.version,
          confirmedAt: now,
          orderInput: {
            userId: userProfile.id,
            restaurantId: restaurant.id,
            addressId: savedAddress?.id ?? null,
            deliveryAddressSnapshot,
            ...(input.deliveryInstructions
              ? { deliveryInstructions: input.deliveryInstructions }
              : {}),
            pricing,
            items: orderItems,
          },
        });
      });

      return mapOrderResponse(persisted);
    },

    async listOrders(userId: string): Promise<OrderListResponse> {
      const orders = await orderRepository.findOrdersByUserId(userId);
      return {
        items: orders.map(mapOrderResponse),
        totalItems: orders.length,
      };
    },

    async getOrderById(userId: string, orderId: string): Promise<OrderResponse> {
      const order = await orderRepository.findOrderByIdForUser(userId, orderId);
      if (!order) {
        throw new NotFoundError(`Order not found: ${orderId}`);
      }
      return mapOrderResponse(order);
    },

    async cancelOrder(
      userId: string,
      orderId: string,
      input: CancelOrderRequest,
    ): Promise<OrderResponse> {
      const updated = await orderRepository.transitionOrderStatus({
        orderId,
        userId,
        toStatus: 'cancelled',
        actor: 'user',
        reason: input.reason ?? 'Cancelled by customer',
        transitionedAt: nowFn(),
        validateTransition: (currentStatus) =>
          assertValidStatusTransition({
            fromStatus: currentStatus,
            toStatus: 'cancelled',
            actor: 'user',
          }),
      });

      if (!updated) {
        throw new NotFoundError(`Order not found: ${orderId}`);
      }

      return mapOrderResponse(updated);
    },
  };
}
