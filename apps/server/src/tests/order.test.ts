import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  API_ROUTES,
  ConflictError,
  HTTP_STATUS,
  highValueApprovalResponseSchema,
  orderListResponseSchema,
  orderPreviewResponseSchema,
  orderResponseSchema,
  type OrderDeliveryAddressSnapshot,
  type UserDiet,
  type UserProfile,
} from '@twiggy-genie/shared';
import { createApp } from '../app.js';
import type {
  CartDishSnapshot,
  CartItemRecord,
  CartRecord,
  CartRepository,
  CartTransactionClient,
} from '../repositories/cart.repository.js';
import type {
  OrderConfirmationRecord,
  OrderRepository,
  OrderTransactionClient,
  PersistedOrderRecord,
} from '../repositories/order.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import { signAuthToken } from '../utils/jwt.js';
import { hashToken } from '../utils/tokens.js';

function createInMemoryCommerceState() {
  const restaurants = new Map<
    string,
    {
      id: string;
      name: string;
      city: string;
      cuisine: string;
      openHours: string;
      isOpen: boolean;
      lat: number;
      lng: number;
    }
  >();
  const dishes = new Map<string, CartDishSnapshot>();
  const users = new Map<string, UserProfile>();
  const addresses = new Map<string, Array<{ userId: string } & OrderDeliveryAddressSnapshot>>();
  const cartsByUser = new Map<string, CartRecord>();
  const confirmations = new Map<string, OrderConfirmationRecord>();
  const orders = new Map<string, PersistedOrderRecord>();
  const locks = new Map<string, Promise<void>>();

  async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = locks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    locks.set(
      key,
      previous.then(() => current),
    );
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  function ensureCart(userId: string): CartRecord {
    let cart = cartsByUser.get(userId);
    if (!cart) {
      cart = {
        id: crypto.randomUUID(),
        userId,
        restaurantId: null,
        restaurantName: null,
        restaurantIsOpen: null,
        version: 1,
        updatedAt: new Date(),
        items: [],
      };
      cartsByUser.set(userId, cart);
    }
    return cart;
  }

  function cloneCart(cart: CartRecord): CartRecord {
    return {
      ...cart,
      updatedAt: new Date(cart.updatedAt),
      items: cart.items.map((item) => {
        const liveDish = dishes.get(item.dishId) ?? item.dish;
        const liveRest = restaurants.get(liveDish.restaurantId);
        return {
          ...item,
          dish: {
            ...liveDish,
            restaurantIsOpen: liveRest?.isOpen ?? liveDish.restaurantIsOpen,
            allergens: liveDish.allergens ? [...liveDish.allergens] : null,
          },
        };
      }),
    };
  }

  const cartRepository: CartRepository = {
    async withUserCartTransaction<T>(
      userId: string,
      fn: (tx: CartTransactionClient) => Promise<T>,
    ): Promise<T> {
      return withLock(userId, async () => {
        const draft = cloneCart(ensureCart(userId));
        const tx: CartTransactionClient = {
          async getOrCreateCart() {
            return cloneCart(draft);
          },
          async findDishWithRestaurant(dishId) {
            const dish = dishes.get(dishId);
            if (!dish) return null;
            const rest = restaurants.get(dish.restaurantId);
            return {
              ...dish,
              restaurantIsOpen: rest?.isOpen ?? dish.restaurantIsOpen,
              allergens: dish.allergens ? [...dish.allergens] : null,
            };
          },
          async createItem(cartId, dishId, quantity) {
            const dish = dishes.get(dishId)!;
            const item: CartItemRecord = {
              id: crypto.randomUUID(),
              cartId,
              dishId,
              quantity,
              dish: { ...dish, allergens: dish.allergens ? [...dish.allergens] : null },
            };
            draft.items.push(item);
          },
          async updateItemQuantity(itemId, _cartId, quantity) {
            const target = draft.items.find((i) => i.id === itemId);
            if (target) target.quantity = quantity;
          },
          async deleteItem(itemId) {
            draft.items = draft.items.filter((i) => i.id !== itemId);
          },
          async clearItems() {
            draft.items = [];
          },
          async bumpCartState({ expectedVersion, restaurantId }) {
            if (draft.version !== expectedVersion) {
              throw new ConflictError('Cart modified concurrently.');
            }
            draft.version += 1;
            draft.restaurantId = restaurantId;
            const rest = restaurantId ? restaurants.get(restaurantId) : null;
            draft.restaurantName = rest?.name ?? null;
            draft.restaurantIsOpen = rest?.isOpen ?? null;
            draft.updatedAt = new Date();
            for (const conf of confirmations.values()) {
              if (conf.cartId === draft.id && conf.status === 'pending') {
                conf.status = 'cancelled';
              }
            }
          },
          async reloadCart() {
            return cloneCart(draft);
          },
        };
        const result = await fn(tx);
        cartsByUser.set(userId, draft);
        return result;
      });
    },
  };

  const orderRepository: OrderRepository = {
    async withOrderTransaction<T>(
      userId: string,
      fn: (tx: OrderTransactionClient) => Promise<T>,
    ): Promise<T> {
      return withLock(userId, async () => {
        const tx: OrderTransactionClient = {
          async getLockedCart(targetUserId) {
            const cart = cloneCart(ensureCart(targetUserId));
            const rest = cart.restaurantId ? (restaurants.get(cart.restaurantId) ?? null) : null;
            return {
              id: cart.id,
              userId: cart.userId,
              version: cart.version,
              restaurant: rest,
              items: cart.items.map((item) => ({
                id: item.id,
                dishId: item.dishId,
                quantity: item.quantity,
                dish: {
                  id: item.dish.id,
                  restaurantId: item.dish.restaurantId,
                  name: item.dish.name,
                  vegType: item.dish.vegType,
                  jainFriendly: item.dish.jainFriendly,
                  allergens: item.dish.allergens,
                  priceInr: item.dish.priceInr,
                  prepMinutes: item.dish.prepMinutes,
                  isAvailable: item.dish.isAvailable,
                },
              })),
            };
          },
          async findUserAddress(targetUserId, addressId) {
            const list = addresses.get(targetUserId) ?? [];
            if (addressId) {
              const found = list.find((a) => a.id === addressId);
              if (!found) return null;
              const { userId: _u, ...rest } = found;
              return rest;
            }
            const first = list[0];
            if (!first) return null;
            const { userId: _u, ...rest } = first;
            return rest;
          },
          async cancelPendingConfirmationsForCart(cartId) {
            for (const conf of confirmations.values()) {
              if (conf.cartId === cartId && conf.status === 'pending') {
                conf.status = 'cancelled';
              }
            }
          },
          async createConfirmation(input) {
            const record: OrderConfirmationRecord = {
              id: crypto.randomUUID(),
              ...input,
              highValueApprovalHash: null,
              highValueApprovedAt: null,
              orderId: null,
              status: 'pending',
              confirmedAt: null,
            };
            confirmations.set(record.tokenHash, record);
            return { ...record };
          },
          async findLockedConfirmationByHash(tokenHash) {
            const found = confirmations.get(tokenHash);
            return found ? { ...found } : null;
          },
          async markConfirmationExpired(confirmationId) {
            for (const conf of confirmations.values()) {
              if (conf.id === confirmationId && conf.status === 'pending') {
                conf.status = 'expired';
              }
            }
          },
          async recordHighValueApproval({ confirmationId, approvalHash, approvedAt }) {
            for (const conf of confirmations.values()) {
              if (conf.id === confirmationId && conf.status === 'pending') {
                conf.highValueApprovalHash = approvalHash;
                conf.highValueApprovedAt = approvedAt;
                return;
              }
            }
            throw new ConflictError('Order confirmation is no longer pending.');
          },
          async consumeConfirmationAndCreateOrder({
            confirmationId,
            cartId,
            expectedCartVersion,
            confirmedAt,
            orderInput,
          }) {
            const targetConf = [...confirmations.values()].find((c) => c.id === confirmationId);
            if (!targetConf || targetConf.status !== 'pending') {
              throw new ConflictError('Order confirmation already used or invalidated.');
            }
            const cart = cartsByUser.get(orderInput.userId);
            if (!cart || cart.id !== cartId || cart.version !== expectedCartVersion) {
              throw new ConflictError('Cart modified concurrently.');
            }

            const rest = restaurants.get(orderInput.restaurantId)!;
            const now = new Date();
            const order: PersistedOrderRecord = {
              id: crypto.randomUUID(),
              userId: orderInput.userId,
              restaurant: {
                id: rest.id,
                name: rest.name,
                city: rest.city,
                cuisine: rest.cuisine,
                openHours: rest.openHours,
                isOpen: rest.isOpen,
              },
              status: 'placed',
              deliveryAddress: orderInput.deliveryAddressSnapshot,
              ...(orderInput.deliveryInstructions
                ? { deliveryInstructions: orderInput.deliveryInstructions }
                : {}),
              items: orderInput.items.map((item) => ({
                id: crypto.randomUUID(),
                dishId: item.dishId,
                dishName: item.dishNameSnapshot,
                unitPriceInr: item.unitPriceInr,
                quantity: item.quantity,
                lineTotalInr: item.lineTotalInr,
              })),
              pricing: orderInput.pricing,
              statusHistory: [
                {
                  id: crypto.randomUUID(),
                  fromStatus: null,
                  toStatus: 'placed',
                  actor: 'user',
                  reason: 'Order placed after confirmation',
                  createdAt: confirmedAt,
                },
              ],
              createdAt: now,
              updatedAt: now,
            };

            targetConf.status = 'confirmed';
            targetConf.confirmedAt = confirmedAt;
            targetConf.orderId = order.id;
            orders.set(order.id, order);

            cart.items = [];
            cart.restaurantId = null;
            cart.restaurantName = null;
            cart.restaurantIsOpen = null;
            cart.version += 1;
            cart.updatedAt = now;

            return order;
          },
        };
        return fn(tx);
      });
    },
    async findOrdersByUserId(userId) {
      return [...orders.values()].filter((o) => o.userId === userId);
    },
    async findOrderByIdForUser(userId, orderId) {
      const order = orders.get(orderId);
      return order && order.userId === userId ? order : null;
    },
    async transitionOrderStatus() {
      return null;
    },
    async findOrdersEligibleForSimulation() {
      return [];
    },
  };

  const userRepository: UserRepository = {
    async findByEmailForAuth() {
      return null;
    },
    async findProfileById(id) {
      return users.get(id) ?? null;
    },
    async createUserWithProfile() {
      throw new Error('Not used');
    },
  };

  return {
    restaurants,
    dishes,
    users,
    addresses,
    cartsByUser,
    confirmations,
    orders,
    cartRepository,
    orderRepository,
    userRepository,
    clear() {
      restaurants.clear();
      dishes.clear();
      users.clear();
      addresses.clear();
      cartsByUser.clear();
      confirmations.clear();
      orders.clear();
    },
  };
}

describe('secure order preview, confirmation, high-value approval, and placement', () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const testJwtSecret = crypto.randomBytes(32).toString('hex');
  const state = createInMemoryCommerceState();
  let currentTime = new Date('2026-12-24T12:00:00.000Z');

  const app = createApp({
    userRepository: state.userRepository,
    cartRepository: state.cartRepository,
    orderRepository: state.orderRepository,
    orderServiceOptions: {
      pricingConfig: {
        taxRate: 0.05,
        deliveryFeeInr: 40,
        highValueThresholdInr: 2000,
      },
      confirmationTtlSeconds: 300,
      now: () => currentTime,
    },
  });

  function seedBase() {
    state.restaurants.set('R001', {
      id: 'R001',
      name: 'Udupi Palace',
      city: 'Bengaluru',
      cuisine: 'South Indian',
      openHours: '08:00-23:00',
      isOpen: true,
      lat: 12.9716,
      lng: 77.5946,
    });
    state.dishes.set('D0001', {
      id: 'D0001',
      restaurantId: 'R001',
      restaurantName: 'Udupi Palace',
      restaurantIsOpen: true,
      name: 'Masala Dosa',
      vegType: 'veg',
      jainFriendly: true,
      allergens: [],
      priceInr: 200,
      prepMinutes: 15,
      isAvailable: true,
    });
    state.dishes.set('D0002', {
      id: 'D0002',
      restaurantId: 'R001',
      restaurantName: 'Udupi Palace',
      restaurantIsOpen: true,
      name: 'Royal Feast Platter',
      vegType: 'veg',
      jainFriendly: true,
      allergens: [],
      // With 5% tax + ₹40 fee: subtotal 1866.67 * 1.05 + 40 = 2000.00 exactly!
      priceInr: 1866.67,
      prepMinutes: 25,
      isAvailable: true,
    });
    state.dishes.set('D0003', {
      id: 'D0003',
      restaurantId: 'R001',
      restaurantName: 'Udupi Palace',
      restaurantIsOpen: true,
      name: 'Grand Banquet',
      vegType: 'veg',
      jainFriendly: true,
      allergens: [],
      priceInr: 2200,
      prepMinutes: 30,
      isAvailable: true,
    });
  }

  function createUser(diet: UserDiet = 'veg', allergens: string[] = [], withAddress = true) {
    const id = crypto.randomUUID();
    const now = currentTime.toISOString();
    const user: UserProfile = {
      id,
      name: 'Order User',
      email: `${id.slice(0, 8)}@example.com`,
      profile: { diet, allergens, city: 'Bengaluru', defaultBudgetInr: 3000 },
      addresses: [],
      createdAt: now,
      updatedAt: now,
    };
    state.users.set(id, user);
    if (withAddress) {
      state.addresses.set(id, [
        {
          userId: id,
          id: crypto.randomUUID(),
          label: 'Home',
          line1: '100 Feet Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560038',
          lat: 12.9784,
          lng: 77.6408,
        },
      ]);
    }
    const { token } = signAuthToken({ sub: id, email: user.email, type: 'access' });
    return { user, token };
  }

  beforeAll(() => {
    process.env.JWT_SECRET = testJwtSecret;
  });

  afterAll(() => {
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  beforeEach(() => {
    currentTime = new Date('2026-12-24T12:00:00.000Z');
    state.clear();
    seedBase();
  });

  it('rejects empty cart preview and validates valid preview with hashed confirmation ID', async () => {
    const { token } = createUser('veg', [], true);

    const emptyPreview = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(emptyPreview.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);

    await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 2 });

    const preview = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(preview.status).toBe(HTTP_STATUS.OK);
    const parsed = orderPreviewResponseSchema.safeParse(preview.body);
    expect(parsed.success).toBe(true);
    expect(preview.body.pricing).toEqual({
      subtotalInr: 400,
      deliveryFeeInr: 40,
      taxesInr: 20,
      discountInr: 0,
      totalInr: 460,
      currency: 'INR',
    });
    expect(preview.body.deliveryEta.status).toBe('estimated');
    expect(preview.body.requiresHighValueApproval).toBe(false);

    // Raw confirmationId must NEVER be stored; only its SHA-256 hash.
    const rawId = preview.body.confirmationId as string;
    const expectedHash = hashToken(rawId);
    expect(state.confirmations.has(rawId)).toBe(false);
    expect(state.confirmations.has(expectedHash)).toBe(true);

    // Without saved address/coordinates, ETA must be reported unavailable.
    const noAddrUser = createUser('veg', [], false);
    await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${noAddrUser.token}`)
      .send({ dishId: 'D0001', quantity: 1 });
    const noAddrPreview = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${noAddrUser.token}`)
      .send({});
    expect(noAddrPreview.body.deliveryAddress).toBeNull();
    expect(noAddrPreview.body.deliveryEta.status).toBe('unavailable');
  });

  it('places an order atomically, snapshots details, clears cart only on success, and blocks reuse/concurrency', async () => {
    const { user, token } = createUser('veg');
    await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 2 });

    const preview = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    const confirmationId = preview.body.confirmationId as string;

    // Concurrent placement attempts: exactly ONE succeeds, the other gets 409.
    const [p1, p2] = await Promise.all([
      request(app)
        .post(API_ROUTES.ORDERS)
        .set('Authorization', `Bearer ${token}`)
        .send({ confirmationId, totalInr: 1 }),
      request(app)
        .post(API_ROUTES.ORDERS)
        .set('Authorization', `Bearer ${token}`)
        .send({ confirmationId }),
    ]);

    expect([p1.status, p2.status].sort()).toEqual([HTTP_STATUS.CREATED, HTTP_STATUS.CONFLICT]);
    expect(state.orders.size).toBe(1);

    const created = p1.status === HTTP_STATUS.CREATED ? p1.body : p2.body;
    expect(orderResponseSchema.safeParse(created).success).toBe(true);
    expect(created.pricing.totalInr).toBe(460);

    // Cart is cleared after successful placement.
    const cartAfter = await request(app)
      .get(API_ROUTES.CART)
      .set('Authorization', `Bearer ${token}`);
    expect(cartAfter.body.items).toHaveLength(0);
    expect(cartAfter.body.restaurantId).toBeNull();

    // Reuse attempt fails with 409.
    const reuse = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId });
    expect(reuse.status).toBe(HTTP_STATUS.CONFLICT);

    // Retrieval & cross-user isolation.
    const listRes = await request(app)
      .get(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(HTTP_STATUS.OK);
    expect(orderListResponseSchema.safeParse(listRes.body).success).toBe(true);
    expect(listRes.body.totalItems).toBe(1);

    const otherUser = createUser('veg');
    const otherGet = await request(app)
      .get(`${API_ROUTES.ORDERS}/${created.id}`)
      .set('Authorization', `Bearer ${otherUser.token}`);
    expect(otherGet.status).toBe(HTTP_STATUS.NOT_FOUND);

    const ownGet = await request(app)
      .get(`${API_ROUTES.ORDERS}/${created.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(ownGet.status).toBe(HTTP_STATUS.OK);
    expect(ownGet.body.userId).toBe(user.id);
  });

  it('rejects expired, cross-user, cart-modified, closed-restaurant, price-changed, and guardrail-violated confirmations', async () => {
    const userA = createUser('veg');
    const userB = createUser('veg');

    await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ dishId: 'D0001', quantity: 1 });

    const preview1 = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    const conf1 = preview1.body.confirmationId as string;

    // Cross-user confirmation rejected with 404.
    const crossUser = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ confirmationId: conf1 });
    expect(crossUser.status).toBe(HTTP_STATUS.NOT_FOUND);

    // Expiry (> 5 minutes) rejected with 409 and cart stays intact.
    currentTime = new Date(currentTime.getTime() + 301 * 1000);
    const expired = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ confirmationId: conf1 });
    expect(expired.status).toBe(HTTP_STATUS.CONFLICT);
    expect(
      (await request(app).get(API_ROUTES.CART).set('Authorization', `Bearer ${userA.token}`)).body
        .items,
    ).toHaveLength(1);

    // Fresh preview invalidated by cart modification.
    const preview2 = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    const conf2 = preview2.body.confirmationId as string;
    await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ dishId: 'D0001', quantity: 1 });
    const afterCartChange = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ confirmationId: conf2 });
    expect(afterCartChange.status).toBe(HTTP_STATUS.CONFLICT);

    // Dish price change after preview rejected with 409.
    const preview3 = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    const conf3 = preview3.body.confirmationId as string;
    state.dishes.set('D0001', { ...state.dishes.get('D0001')!, priceInr: 250 });
    const afterPriceChange = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ confirmationId: conf3 });
    expect(afterPriceChange.status).toBe(HTTP_STATUS.CONFLICT);

    // Restaurant closing after preview rejected with 409.
    const preview4 = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    const conf4 = preview4.body.confirmationId as string;
    state.restaurants.set('R001', { ...state.restaurants.get('R001')!, isOpen: false });
    const afterClose = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ confirmationId: conf4 });
    expect(afterClose.status).toBe(HTTP_STATUS.CONFLICT);
    const closedPreview = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    expect(closedPreview.status).toBe(HTTP_STATUS.CONFLICT);

    // Re-open restaurant, change dish allergen -> revalidation rejects placement.
    state.restaurants.set('R001', { ...state.restaurants.get('R001')!, isOpen: true });
    const preview5 = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    const conf5 = preview5.body.confirmationId as string;
    userA.user.profile.allergens = ['peanut'];
    state.dishes.set('D0001', { ...state.dishes.get('D0001')!, allergens: ['peanut'] });
    const afterAllergen = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ confirmationId: conf5 });
    expect(afterAllergen.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
  });

  it('enforces explicit additional approval for orders above ₹2,000 (below, equal, above)', async () => {
    // 1. Exactly ₹2,000.00 -> normal confirmation succeeds without extra approval.
    const exactUser = createUser('veg');
    await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${exactUser.token}`)
      .send({ dishId: 'D0002', quantity: 1 });
    const exactPreview = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${exactUser.token}`)
      .send({});
    expect(exactPreview.body.pricing.totalInr).toBe(2000);
    expect(exactPreview.body.requiresHighValueApproval).toBe(false);
    const exactPlace = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${exactUser.token}`)
      .send({ confirmationId: exactPreview.body.confirmationId });
    expect(exactPlace.status).toBe(HTTP_STATUS.CREATED);

    // 2. Above ₹2,000 -> normal confirmation alone is FORBIDDEN (403).
    const highUser = createUser('veg');
    await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${highUser.token}`)
      .send({ dishId: 'D0003', quantity: 1 });
    const highPreview = await request(app)
      .post(API_ROUTES.ORDERS_PREVIEW)
      .set('Authorization', `Bearer ${highUser.token}`)
      .send({});
    expect(highPreview.body.pricing.totalInr).toBe(2350);
    expect(highPreview.body.requiresHighValueApproval).toBe(true);

    const withoutApproval = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${highUser.token}`)
      .send({ confirmationId: highPreview.body.confirmationId });
    expect(withoutApproval.status).toBe(HTTP_STATUS.FORBIDDEN);

    // Explicit approval token required and validated with timing-safe hash check.
    const approval = await request(app)
      .post(API_ROUTES.ORDERS_HIGH_VALUE_APPROVAL)
      .set('Authorization', `Bearer ${highUser.token}`)
      .send({ confirmationId: highPreview.body.confirmationId, confirmHighValue: true });
    expect(approval.status).toBe(HTTP_STATUS.OK);
    expect(highValueApprovalResponseSchema.safeParse(approval.body).success).toBe(true);

    const badApproval = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${highUser.token}`)
      .send({
        confirmationId: highPreview.body.confirmationId,
        highValueApprovalToken: 'wrong-token-value',
      });
    expect(badApproval.status).toBe(HTTP_STATUS.FORBIDDEN);

    const approvedPlace = await request(app)
      .post(API_ROUTES.ORDERS)
      .set('Authorization', `Bearer ${highUser.token}`)
      .send({
        confirmationId: highPreview.body.confirmationId,
        highValueApprovalToken: approval.body.approvalToken,
      });
    expect(approvedPlace.status).toBe(HTTP_STATUS.CREATED);
    expect(approvedPlace.body.pricing.totalInr).toBe(2350);
  });
});
