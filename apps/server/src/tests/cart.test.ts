import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  API_ROUTES,
  ConflictError,
  ERROR_CODES,
  HTTP_STATUS,
  cartResponseSchema,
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
import type { UserRepository } from '../repositories/user.repository.js';
import { signAuthToken } from '../utils/jwt.js';

function createInMemoryCartRepository(dishes: Map<string, CartDishSnapshot>) {
  const cartsByUser = new Map<string, CartRecord>();
  const locks = new Map<string, Promise<void>>();
  let forceVersionConflictOnce = false;

  function cloneCart(cart: CartRecord): CartRecord {
    return {
      ...cart,
      updatedAt: new Date(cart.updatedAt),
      items: cart.items.map((item) => ({
        ...item,
        dish: {
          ...item.dish,
          allergens: item.dish.allergens ? [...item.dish.allergens] : null,
        },
      })),
    };
  }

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

  const repository: CartRepository = {
    async withUserCartTransaction<T>(
      userId: string,
      fn: (tx: CartTransactionClient) => Promise<T>,
    ): Promise<T> {
      return withLock(userId, async () => {
        let workingCart = cartsByUser.get(userId);
        if (!workingCart) {
          workingCart = {
            id: crypto.randomUUID(),
            userId,
            restaurantId: null,
            restaurantName: null,
            restaurantIsOpen: null,
            version: 1,
            updatedAt: new Date(),
            items: [],
          };
          cartsByUser.set(userId, workingCart);
        }

        const snapshotBeforeTx = cloneCart(workingCart);
        const draft = cloneCart(workingCart);

        const tx: CartTransactionClient = {
          async getOrCreateCart() {
            return cloneCart(draft);
          },
          async findDishWithRestaurant(dishId) {
            const dish = dishes.get(dishId);
            return dish
              ? { ...dish, allergens: dish.allergens ? [...dish.allergens] : null }
              : null;
          },
          async createItem(cartId, dishId, quantity) {
            const dish = dishes.get(dishId)!;
            const newItem: CartItemRecord = {
              id: crypto.randomUUID(),
              cartId,
              dishId,
              quantity,
              dish: { ...dish, allergens: dish.allergens ? [...dish.allergens] : null },
            };
            draft.items.push(newItem);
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
            if (forceVersionConflictOnce) {
              forceVersionConflictOnce = false;
              throw new ConflictError('Cart was modified concurrently. Please retry.');
            }
            if (draft.version !== expectedVersion) {
              throw new ConflictError('Cart was modified concurrently. Please retry.');
            }
            draft.version += 1;
            draft.restaurantId = restaurantId;
            if (restaurantId === null) {
              draft.restaurantName = null;
              draft.restaurantIsOpen = null;
            } else {
              const dish = [...dishes.values()].find((d) => d.restaurantId === restaurantId);
              draft.restaurantName = dish?.restaurantName ?? null;
              draft.restaurantIsOpen = dish?.restaurantIsOpen ?? null;
            }
            draft.updatedAt = new Date();
          },
          async reloadCart() {
            return cloneCart(draft);
          },
        };

        try {
          const result = await fn(tx);
          // Refresh prices from current DB dish records on read/commit.
          draft.items = draft.items.map((item) => {
            const liveDish = dishes.get(item.dishId) ?? item.dish;
            return { ...item, dish: { ...liveDish } };
          });
          cartsByUser.set(userId, draft);
          return result;
        } catch (err) {
          // Simulate transactional rollback.
          cartsByUser.set(userId, snapshotBeforeTx);
          throw err;
        }
      });
    },
  };

  return {
    repository,
    clear() {
      cartsByUser.clear();
      forceVersionConflictOnce = false;
    },
    triggerVersionConflictOnce() {
      forceVersionConflictOnce = true;
    },
  };
}

function makeUser(diet: UserDiet, allergens: string[] = [], name = 'Test User'): UserProfile {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name,
    email: `${crypto.randomUUID().slice(0, 8)}@example.com`,
    profile: {
      diet,
      allergens,
      city: 'Bengaluru',
      defaultBudgetInr: 500,
    },
    addresses: [],
    createdAt: now,
    updatedAt: now,
  };
}

describe('secure cart management API', () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const testJwtSecret = crypto.randomBytes(32).toString('hex');

  const dishes = new Map<string, CartDishSnapshot>();
  const users = new Map<string, UserProfile>();
  const cartStore = createInMemoryCartRepository(dishes);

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

  const app = createApp({
    userRepository,
    cartRepository: cartStore.repository,
  });

  function seedDefaultDishes() {
    dishes.clear();
    dishes.set('D0001', {
      id: 'D0001',
      restaurantId: 'R001',
      restaurantName: 'Udupi Palace',
      restaurantIsOpen: true,
      name: 'Jain Idli Sambar',
      vegType: 'veg',
      jainFriendly: true,
      allergens: [],
      priceInr: 120,
      prepMinutes: 10,
      isAvailable: true,
    });
    dishes.set('D0002', {
      id: 'D0002',
      restaurantId: 'R001',
      restaurantName: 'Udupi Palace',
      restaurantIsOpen: true,
      name: 'Masala Dosa',
      vegType: 'veg',
      jainFriendly: false,
      allergens: ['dairy', 'peanut'],
      priceInr: 180,
      prepMinutes: 12,
      isAvailable: true,
    });
    dishes.set('D0003', {
      id: 'D0003',
      restaurantId: 'R001',
      restaurantName: 'Udupi Palace',
      restaurantIsOpen: true,
      name: 'Egg Roll',
      vegType: 'egg',
      jainFriendly: false,
      allergens: ['egg', 'gluten'],
      priceInr: 160,
      prepMinutes: 14,
      isAvailable: true,
    });
    dishes.set('D0004', {
      id: 'D0004',
      restaurantId: 'R001',
      restaurantName: 'Udupi Palace',
      restaurantIsOpen: true,
      name: 'Chicken Biryani',
      vegType: 'nonveg',
      jainFriendly: false,
      allergens: ['tree_nut'],
      priceInr: 320,
      prepMinutes: 20,
      isAvailable: true,
    });
    dishes.set('D0005', {
      id: 'D0005',
      restaurantId: 'R001',
      restaurantName: 'Udupi Palace',
      restaurantIsOpen: true,
      name: 'Mystery Dish',
      vegType: 'veg',
      jainFriendly: true,
      allergens: null,
      priceInr: 200,
      prepMinutes: 15,
      isAvailable: true,
    });
    dishes.set('D0006', {
      id: 'D0006',
      restaurantId: 'R001',
      restaurantName: 'Udupi Palace',
      restaurantIsOpen: true,
      name: 'Unavailable Dish',
      vegType: 'veg',
      jainFriendly: true,
      allergens: [],
      priceInr: 140,
      prepMinutes: 10,
      isAvailable: false,
    });
    dishes.set('D0026', {
      id: 'D0026',
      restaurantId: 'R002',
      restaurantName: 'Spice Garden',
      restaurantIsOpen: true,
      name: 'Paneer Tikka',
      vegType: 'veg',
      jainFriendly: false,
      allergens: ['dairy'],
      priceInr: 260,
      prepMinutes: 18,
      isAvailable: true,
    });
    dishes.set('D0051', {
      id: 'D0051',
      restaurantId: 'R003',
      restaurantName: 'Closed Diner',
      restaurantIsOpen: false,
      name: 'Veg Pulao',
      vegType: 'veg',
      jainFriendly: true,
      allergens: [],
      priceInr: 190,
      prepMinutes: 15,
      isAvailable: true,
    });
  }

  function registerUser(user: UserProfile): string {
    users.set(user.id, user);
    return signAuthToken({ sub: user.id, email: user.email, type: 'access' }).token;
  }

  beforeAll(() => {
    process.env.JWT_SECRET = testJwtSecret;
  });

  afterAll(() => {
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  beforeEach(() => {
    users.clear();
    cartStore.clear();
    seedDefaultDishes();
  });

  it('requires authentication for all cart endpoints', async () => {
    const id = crypto.randomUUID();
    expect((await request(app).get(API_ROUTES.CART)).status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect(
      (await request(app).post(`${API_ROUTES.CART}/items`).send({ dishId: 'D0001' })).status,
    ).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect(
      (await request(app).patch(`${API_ROUTES.CART}/items/${id}`).send({ quantity: 2 })).status,
    ).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect((await request(app).delete(`${API_ROUTES.CART}/items/${id}`)).status).toBe(
      HTTP_STATUS.UNAUTHORIZED,
    );
    expect((await request(app).delete(API_ROUTES.CART)).status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  it('supports add, update, remove, and clear with server-side pricing and version increments', async () => {
    const token = registerUser(makeUser('nonveg'));

    const initial = await request(app).get(API_ROUTES.CART).set('Authorization', `Bearer ${token}`);
    expect(initial.status).toBe(HTTP_STATUS.OK);
    expect(cartResponseSchema.safeParse(initial.body).success).toBe(true);
    expect(initial.body.version).toBe(1);
    expect(initial.body.items).toHaveLength(0);

    // Client-supplied spoofed price must be completely ignored.
    const added = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 2, unitPriceInr: 1, price: 1 });
    expect(added.status).toBe(HTTP_STATUS.OK);
    expect(added.body.version).toBe(2);
    expect(added.body.restaurantId).toBe('R001');
    expect(added.body.itemCount).toBe(2);
    expect(added.body.items[0].unitPriceInr).toBe(120);
    expect(added.body.items[0].lineTotalInr).toBe(240);
    expect(added.body.pricing.subtotalInr).toBe(240);
    expect(added.body.pricing.totalInr).toBe(240);

    const itemId = added.body.items[0].id as string;

    const updated = await request(app)
      .patch(`${API_ROUTES.CART}/items/${itemId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ quantity: 3 });
    expect(updated.status).toBe(HTTP_STATUS.OK);
    expect(updated.body.version).toBe(3);
    expect(updated.body.pricing.totalInr).toBe(360);

    // Adding a second item from same restaurant bumps version and recalculates subtotal.
    const addedSecond = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0002', quantity: 1 });
    expect(addedSecond.status).toBe(HTTP_STATUS.OK);
    expect(addedSecond.body.version).toBe(4);
    expect(addedSecond.body.itemCount).toBe(4);
    expect(addedSecond.body.pricing.totalInr).toBe(540);

    const removed = await request(app)
      .delete(`${API_ROUTES.CART}/items/${itemId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(removed.status).toBe(HTTP_STATUS.OK);
    expect(removed.body.version).toBe(5);
    expect(removed.body.items).toHaveLength(1);
    expect(removed.body.pricing.totalInr).toBe(180);

    const cleared = await request(app)
      .delete(API_ROUTES.CART)
      .set('Authorization', `Bearer ${token}`);
    expect(cleared.status).toBe(HTTP_STATUS.OK);
    expect(cleared.body.version).toBe(6);
    expect(cleared.body.restaurantId).toBeNull();
    expect(cleared.body.items).toHaveLength(0);
    expect(cleared.body.pricing.totalInr).toBe(0);

    // Clearing an already-empty cart does not spuriously bump version.
    const clearedAgain = await request(app)
      .delete(API_ROUTES.CART)
      .set('Authorization', `Bearer ${token}`);
    expect(clearedAgain.body.version).toBe(6);
  });

  it('rejects invalid quantities, closed restaurants, invalid dishes, unavailable dishes, and cross-restaurant additions', async () => {
    const token = registerUser(makeUser('nonveg'));

    for (const badQty of [0, -2, 1.5, 51]) {
      const res = await request(app)
        .post(`${API_ROUTES.CART}/items`)
        .set('Authorization', `Bearer ${token}`)
        .send({ dishId: 'D0001', quantity: badQty });
      expect(res.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    }

    const unknown = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D9999', quantity: 1 });
    expect(unknown.status).toBe(HTTP_STATUS.NOT_FOUND);

    const unavailable = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0006', quantity: 1 });
    expect(unavailable.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);

    const closed = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0051', quantity: 1 });
    expect(closed.status).toBe(HTTP_STATUS.CONFLICT);

    const first = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 1 });
    expect(first.status).toBe(HTTP_STATUS.OK);

    const crossRestaurant = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0026', quantity: 1 });
    expect(crossRestaurant.status).toBe(HTTP_STATUS.CONFLICT);
    expect(crossRestaurant.body.error.code).toBe(ERROR_CODES.CONFLICT);

    // After clearing, dishes from R002 are allowed.
    await request(app).delete(API_ROUTES.CART).set('Authorization', `Bearer ${token}`);
    const afterClear = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0026', quantity: 1 });
    expect(afterClear.status).toBe(HTTP_STATUS.OK);
    expect(afterClear.body.restaurantId).toBe('R002');
  });

  it('enforces all diet rules (veg, jain, eggetarian, nonveg)', async () => {
    const vegToken = registerUser(makeUser('veg'));
    expect(
      (
        await request(app)
          .post(`${API_ROUTES.CART}/items`)
          .set('Authorization', `Bearer ${vegToken}`)
          .send({ dishId: 'D0002', quantity: 1 })
      ).status,
    ).toBe(HTTP_STATUS.OK);
    expect(
      (
        await request(app)
          .post(`${API_ROUTES.CART}/items`)
          .set('Authorization', `Bearer ${vegToken}`)
          .send({ dishId: 'D0003', quantity: 1 })
      ).status,
    ).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect(
      (
        await request(app)
          .post(`${API_ROUTES.CART}/items`)
          .set('Authorization', `Bearer ${vegToken}`)
          .send({ dishId: 'D0004', quantity: 1 })
      ).status,
    ).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);

    const jainToken = registerUser(makeUser('jain'));
    expect(
      (
        await request(app)
          .post(`${API_ROUTES.CART}/items`)
          .set('Authorization', `Bearer ${jainToken}`)
          .send({ dishId: 'D0001', quantity: 1 })
      ).status,
    ).toBe(HTTP_STATUS.OK);
    expect(
      (
        await request(app)
          .post(`${API_ROUTES.CART}/items`)
          .set('Authorization', `Bearer ${jainToken}`)
          .send({ dishId: 'D0002', quantity: 1 })
      ).status,
    ).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);

    const eggToken = registerUser(makeUser('eggetarian'));
    expect(
      (
        await request(app)
          .post(`${API_ROUTES.CART}/items`)
          .set('Authorization', `Bearer ${eggToken}`)
          .send({ dishId: 'D0003', quantity: 1 })
      ).status,
    ).toBe(HTTP_STATUS.OK);
    expect(
      (
        await request(app)
          .post(`${API_ROUTES.CART}/items`)
          .set('Authorization', `Bearer ${eggToken}`)
          .send({ dishId: 'D0004', quantity: 1 })
      ).status,
    ).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);

    const nonVegToken = registerUser(makeUser('nonveg'));
    expect(
      (
        await request(app)
          .post(`${API_ROUTES.CART}/items`)
          .set('Authorization', `Bearer ${nonVegToken}`)
          .send({ dishId: 'D0004', quantity: 1 })
      ).status,
    ).toBe(HTTP_STATUS.OK);
  });

  it('enforces case-insensitive allergen matching, unknown allergen rejection, and revalidation on increase', async () => {
    const token = registerUser(makeUser('nonveg', ['  PEANUTS  ', 'Tree   Nut']));

    // Matches "peanut" case-insensitively with whitespace & plural normalization.
    const peanutRes = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0002', quantity: 1 });
    expect(peanutRes.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect(peanutRes.body.error.message).toMatch(/peanut/i);

    // Matches "tree_nut" normalized against "Tree   Nut".
    const nutRes = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0004', quantity: 1 });
    expect(nutRes.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect(nutRes.body.error.message).toMatch(/tree nut/i);

    // Unknown allergen data is ALWAYS rejected even with empty user allergens.
    const noAllergyToken = registerUser(makeUser('nonveg', []));
    const unknownAllergenRes = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${noAllergyToken}`)
      .send({ dishId: 'D0005', quantity: 1 });
    expect(unknownAllergenRes.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect(unknownAllergenRes.body.error.message).toMatch(/missing or unknown/i);

    // Revalidate when quantity increases if restaurant closes or allergens change.
    const added = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 1 });
    expect(added.status).toBe(HTTP_STATUS.OK);
    const itemId = added.body.items[0].id as string;

    dishes.set('D0001', { ...dishes.get('D0001')!, allergens: ['peanut'] });
    const increaseAfterAllergenChange = await request(app)
      .patch(`${API_ROUTES.CART}/items/${itemId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ quantity: 2 });
    expect(increaseAfterAllergenChange.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
  });

  it('isolates carts strictly per authenticated user', async () => {
    const tokenA = registerUser(makeUser('nonveg', [], 'User A'));
    const tokenB = registerUser(makeUser('nonveg', [], 'User B'));

    const addedA = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ dishId: 'D0001', quantity: 2 });
    const itemIdA = addedA.body.items[0].id as string;

    const cartB = await request(app).get(API_ROUTES.CART).set('Authorization', `Bearer ${tokenB}`);
    expect(cartB.body.items).toHaveLength(0);

    const patchByB = await request(app)
      .patch(`${API_ROUTES.CART}/items/${itemIdA}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ quantity: 5 });
    expect(patchByB.status).toBe(HTTP_STATUS.NOT_FOUND);

    const deleteByB = await request(app)
      .delete(`${API_ROUTES.CART}/items/${itemIdA}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(deleteByB.status).toBe(HTTP_STATUS.NOT_FOUND);

    // User A's cart remains intact.
    const cartA = await request(app).get(API_ROUTES.CART).set('Authorization', `Bearer ${tokenA}`);
    expect(cartA.body.items[0].quantity).toBe(2);
  });

  it('handles concurrent cart updates safely without lost updates and rejects stale versions', async () => {
    const token = registerUser(makeUser('nonveg'));

    // Concurrent adds of same dish sum accurately with atomic version increments.
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`${API_ROUTES.CART}/items`)
        .set('Authorization', `Bearer ${token}`)
        .send({ dishId: 'D0001', quantity: 2 }),
      request(app)
        .post(`${API_ROUTES.CART}/items`)
        .set('Authorization', `Bearer ${token}`)
        .send({ dishId: 'D0001', quantity: 3 }),
    ]);
    expect(r1.status).toBe(HTTP_STATUS.OK);
    expect(r2.status).toBe(HTTP_STATUS.OK);

    const finalSameDish = await request(app)
      .get(API_ROUTES.CART)
      .set('Authorization', `Bearer ${token}`);
    expect(finalSameDish.body.items[0].quantity).toBe(5);
    expect(finalSameDish.body.version).toBe(3);

    // Concurrent adds from two different restaurants allow exactly one and conflict the other.
    const token2 = registerUser(makeUser('nonveg'));
    const [c1, c2] = await Promise.all([
      request(app)
        .post(`${API_ROUTES.CART}/items`)
        .set('Authorization', `Bearer ${token2}`)
        .send({ dishId: 'D0001', quantity: 1 }),
      request(app)
        .post(`${API_ROUTES.CART}/items`)
        .set('Authorization', `Bearer ${token2}`)
        .send({ dishId: 'D0026', quantity: 1 }),
    ]);
    const statuses = [c1.status, c2.status].sort();
    expect(statuses).toEqual([HTTP_STATUS.OK, HTTP_STATUS.CONFLICT]);

    // Simulated optimistic concurrency mismatch returns 409 and rolls back.
    cartStore.triggerVersionConflictOnce();
    const conflictRes = await request(app)
      .post(`${API_ROUTES.CART}/items`)
      .set('Authorization', `Bearer ${token2}`)
      .send({ dishId: 'D0002', quantity: 1 });
    expect(conflictRes.status).toBe(HTTP_STATUS.CONFLICT);
  });
});
