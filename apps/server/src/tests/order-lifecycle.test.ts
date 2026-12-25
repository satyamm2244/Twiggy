import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  API_ROUTES,
  ConflictError,
  HTTP_STATUS,
  orderResponseSchema,
  type OrderStatus,
  type UserProfile,
} from '@twiggy-genie/shared';
import { createApp } from '../app.js';
import type {
  EligibleSimulationOrder,
  OrderRepository,
  PersistedOrderRecord,
  TransitionOrderStatusInput,
} from '../repositories/order.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import {
  assertValidStatusTransition,
  canUserCancelOrder,
  getNextSimulatorStatus,
  isTerminalStatus,
} from '../services/order-lifecycle.service.js';
import { createOrderSimulator } from '../simulator/order-simulator.js';
import { signAuthToken } from '../utils/jwt.js';

function createInMemoryLifecycleRepo() {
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

  function cloneOrder(order: PersistedOrderRecord): PersistedOrderRecord {
    return {
      ...order,
      items: order.items.map((item) => ({ ...item })),
      statusHistory: order.statusHistory.map((h) => ({ ...h, createdAt: new Date(h.createdAt) })),
      createdAt: new Date(order.createdAt),
      updatedAt: new Date(order.updatedAt),
    };
  }

  function seedOrder(userId: string, status: OrderStatus, updatedAt: Date): PersistedOrderRecord {
    const id = crypto.randomUUID();
    const record: PersistedOrderRecord = {
      id,
      userId,
      restaurant: {
        id: 'R001',
        name: 'Udupi Palace',
        city: 'Bengaluru',
        cuisine: 'South Indian',
        openHours: '08:00-23:00',
        isOpen: true,
      },
      status,
      deliveryAddress: {
        label: 'Home',
        line1: '100 Feet Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        lat: 12.9784,
        lng: 77.6408,
      },
      items: [
        {
          id: crypto.randomUUID(),
          dishId: 'D0001',
          dishName: 'Masala Dosa',
          unitPriceInr: 200,
          quantity: 1,
          lineTotalInr: 200,
        },
      ],
      pricing: {
        subtotalInr: 200,
        deliveryFeeInr: 40,
        taxesInr: 10,
        discountInr: 0,
        totalInr: 250,
        currency: 'INR',
      },
      statusHistory: [
        {
          id: crypto.randomUUID(),
          fromStatus: null,
          toStatus: status,
          actor: 'user',
          reason: 'Order placed after confirmation',
          createdAt: new Date(updatedAt),
        },
      ],
      createdAt: new Date(updatedAt),
      updatedAt: new Date(updatedAt),
    };
    orders.set(id, record);
    return cloneOrder(record);
  }

  const repository: OrderRepository = {
    async withOrderTransaction() {
      throw new Error('Not used in lifecycle test');
    },
    async findOrdersByUserId(userId) {
      return [...orders.values()].filter((o) => o.userId === userId).map(cloneOrder);
    },
    async findOrderByIdForUser(userId, orderId) {
      const order = orders.get(orderId);
      return order && order.userId === userId ? cloneOrder(order) : null;
    },
    async transitionOrderStatus(input: TransitionOrderStatusInput) {
      return withLock(input.orderId, async () => {
        const order = orders.get(input.orderId);
        if (!order) return null;
        if (input.userId && order.userId !== input.userId) return null;
        if (input.expectedFromStatus && order.status !== input.expectedFromStatus) {
          throw new ConflictError(
            `Order status changed concurrently from "${input.expectedFromStatus}" to "${order.status}".`,
          );
        }

        input.validateTransition(order.status);

        const fromStatus = order.status;
        order.status = input.toStatus;
        order.updatedAt = new Date(input.transitionedAt);
        order.statusHistory.push({
          id: crypto.randomUUID(),
          fromStatus,
          toStatus: input.toStatus,
          actor: input.actor,
          ...(input.reason ? { reason: input.reason } : {}),
          createdAt: new Date(input.transitionedAt),
        });

        return cloneOrder(order);
      });
    },
    async findOrdersEligibleForSimulation({ statuses, cutoffByStatus, limit }) {
      const eligible: EligibleSimulationOrder[] = [];
      for (const order of orders.values()) {
        if (!statuses.includes(order.status)) continue;
        const cutoff = cutoffByStatus[order.status];
        if (!cutoff) continue;
        if (order.updatedAt.getTime() <= cutoff.getTime()) {
          eligible.push({
            id: order.id,
            status: order.status,
            updatedAt: new Date(order.updatedAt),
          });
        }
      }
      return eligible.slice(0, limit);
    },
  };

  return {
    repository,
    orders,
    seedOrder,
    clear: () => orders.clear(),
  };
}

describe('order lifecycle state machine and simulator', () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const testJwtSecret = crypto.randomBytes(32).toString('hex');
  const repo = createInMemoryLifecycleRepo();
  const users = new Map<string, UserProfile>();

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
    orderRepository: repo.repository,
  });

  function makeUser() {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const user: UserProfile = {
      id,
      name: 'Lifecycle User',
      email: `${id.slice(0, 8)}@example.com`,
      profile: { diet: 'veg', allergens: [], city: 'Bengaluru', defaultBudgetInr: 500 },
      addresses: [],
      createdAt: now,
      updatedAt: now,
    };
    users.set(id, user);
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
    repo.clear();
    users.clear();
  });

  it('enforces valid progression and blocks backward, skipped, duplicate, and terminal transitions', () => {
    expect(getNextSimulatorStatus('placed')).toBe('accepted');
    expect(getNextSimulatorStatus('accepted')).toBe('preparing');
    expect(getNextSimulatorStatus('preparing')).toBe('out_for_delivery');
    expect(getNextSimulatorStatus('out_for_delivery')).toBe('delivered');
    expect(getNextSimulatorStatus('delivered')).toBeNull();
    expect(getNextSimulatorStatus('cancelled')).toBeNull();

    expect(isTerminalStatus('delivered')).toBe(true);
    expect(isTerminalStatus('cancelled')).toBe(true);
    expect(isTerminalStatus('preparing')).toBe(false);

    expect(canUserCancelOrder('placed')).toBe(true);
    expect(canUserCancelOrder('accepted')).toBe(true);
    expect(canUserCancelOrder('preparing')).toBe(false);
    expect(canUserCancelOrder('out_for_delivery')).toBe(false);

    // Backward transition rejected.
    expect(() =>
      assertValidStatusTransition({
        fromStatus: 'preparing',
        toStatus: 'accepted',
        actor: 'simulator',
      }),
    ).toThrow(ConflictError);

    // Skipped transition rejected.
    expect(() =>
      assertValidStatusTransition({
        fromStatus: 'placed',
        toStatus: 'delivered',
        actor: 'simulator',
      }),
    ).toThrow(ConflictError);

    // Duplicate transition rejected.
    expect(() =>
      assertValidStatusTransition({
        fromStatus: 'accepted',
        toStatus: 'accepted',
        actor: 'simulator',
      }),
    ).toThrow(ConflictError);

    // Terminal state transitions rejected.
    expect(() =>
      assertValidStatusTransition({
        fromStatus: 'delivered',
        toStatus: 'cancelled',
        actor: 'user',
      }),
    ).toThrow(ConflictError);
    expect(() =>
      assertValidStatusTransition({
        fromStatus: 'cancelled',
        toStatus: 'accepted',
        actor: 'simulator',
      }),
    ).toThrow(ConflictError);

    // Users cannot advance fulfillment status.
    expect(() =>
      assertValidStatusTransition({
        fromStatus: 'placed',
        toStatus: 'accepted',
        actor: 'user',
      }),
    ).toThrow(ConflictError);

    // Simulator cannot cancel orders.
    expect(() =>
      assertValidStatusTransition({
        fromStatus: 'placed',
        toStatus: 'cancelled',
        actor: 'simulator',
      }),
    ).toThrow(ConflictError);
  });

  it('advances eligible orders through the full lifecycle with ordered timestamps and stops at delivered', async () => {
    const { user } = makeUser();
    const t0 = new Date('2026-12-24T12:00:00.000Z');
    const order = repo.seedOrder(user.id, 'placed', t0);
    const cancelled = repo.seedOrder(user.id, 'cancelled', t0);
    const delivered = repo.seedOrder(user.id, 'delivered', t0);

    const simulator = createOrderSimulator(repo.repository, {
      tickIntervalMs: 1000,
      stageDelaysSeconds: {
        placed: 10,
        accepted: 20,
        preparing: 30,
        out_for_delivery: 40,
      },
    });

    // Too early -> nothing advances.
    const early = await simulator.advanceEligibleOrders(new Date(t0.getTime() + 5_000));
    expect(early.advanced).toBe(0);

    // placed -> accepted
    const step1 = await simulator.advanceEligibleOrders(new Date(t0.getTime() + 10_000));
    expect(step1.advanced).toBe(1);
    expect(repo.orders.get(order.id)?.status).toBe('accepted');

    // accepted -> preparing
    const step2 = await simulator.advanceEligibleOrders(new Date(t0.getTime() + 30_000));
    expect(step2.advanced).toBe(1);
    expect(repo.orders.get(order.id)?.status).toBe('preparing');

    // preparing -> out_for_delivery
    const step3 = await simulator.advanceEligibleOrders(new Date(t0.getTime() + 60_000));
    expect(step3.advanced).toBe(1);
    expect(repo.orders.get(order.id)?.status).toBe('out_for_delivery');

    // out_for_delivery -> delivered
    const step4 = await simulator.advanceEligibleOrders(new Date(t0.getTime() + 100_000));
    expect(step4.advanced).toBe(1);
    expect(repo.orders.get(order.id)?.status).toBe('delivered');

    // Further ticks never advance delivered or cancelled orders.
    const step5 = await simulator.advanceEligibleOrders(new Date(t0.getTime() + 500_000));
    expect(step5.inspected).toBe(0);
    expect(step5.advanced).toBe(0);
    expect(repo.orders.get(cancelled.id)?.status).toBe('cancelled');
    expect(repo.orders.get(delivered.id)?.status).toBe('delivered');

    const finalOrder = repo.orders.get(order.id)!;
    expect(finalOrder.statusHistory.map((h) => h.toStatus)).toEqual([
      'placed',
      'accepted',
      'preparing',
      'out_for_delivery',
      'delivered',
    ]);
    for (let i = 1; i < finalOrder.statusHistory.length; i++) {
      expect(finalOrder.statusHistory[i]!.createdAt.getTime()).toBeGreaterThanOrEqual(
        finalOrder.statusHistory[i - 1]!.createdAt.getTime(),
      );
      expect(finalOrder.statusHistory[i]!.actor).toBe('simulator');
    }
  });

  it('allows user cancellation only in placed/accepted and enforces strict user isolation', async () => {
    const userA = makeUser();
    const userB = makeUser();
    const now = new Date('2026-12-24T12:00:00.000Z');

    const placedOrder = repo.seedOrder(userA.user.id, 'placed', now);
    const acceptedOrder = repo.seedOrder(userA.user.id, 'accepted', now);
    const preparingOrder = repo.seedOrder(userA.user.id, 'preparing', now);
    const outOrder = repo.seedOrder(userA.user.id, 'out_for_delivery', now);
    const deliveredOrder = repo.seedOrder(userA.user.id, 'delivered', now);

    // User B cannot cancel User A's order (404).
    const crossCancel = await request(app)
      .post(`${API_ROUTES.ORDERS}/${placedOrder.id}/cancel`)
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ reason: 'Not mine' });
    expect(crossCancel.status).toBe(HTTP_STATUS.NOT_FOUND);

    // User A cancels placed & accepted orders.
    const cancelPlaced = await request(app)
      .post(`${API_ROUTES.ORDERS}/${placedOrder.id}/cancel`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ reason: 'Changed my mind' });
    expect(cancelPlaced.status).toBe(HTTP_STATUS.OK);
    expect(orderResponseSchema.safeParse(cancelPlaced.body).success).toBe(true);
    expect(cancelPlaced.body.status).toBe('cancelled');
    expect(cancelPlaced.body.statusHistory.at(-1).reason).toBe('Changed my mind');
    expect(cancelPlaced.body.statusHistory.at(-1).actor).toBe('user');

    const cancelAccepted = await request(app)
      .post(`${API_ROUTES.ORDERS}/${acceptedOrder.id}/cancel`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    expect(cancelAccepted.status).toBe(HTTP_STATUS.OK);
    expect(cancelAccepted.body.status).toBe('cancelled');

    // Repeat cancel on cancelled order rejected (409).
    const cancelAgain = await request(app)
      .post(`${API_ROUTES.ORDERS}/${placedOrder.id}/cancel`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    expect(cancelAgain.status).toBe(HTTP_STATUS.CONFLICT);

    // Cannot cancel preparing, out_for_delivery, or delivered orders.
    for (const lockedOrder of [preparingOrder, outOrder, deliveredOrder]) {
      const res = await request(app)
        .post(`${API_ROUTES.ORDERS}/${lockedOrder.id}/cancel`)
        .set('Authorization', `Bearer ${userA.token}`)
        .send({});
      expect(res.status).toBe(HTTP_STATUS.CONFLICT);
    }

    // No public user-facing simulator control routes exist.
    const simRoute = await request(app)
      .post('/api/orders/simulate')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    expect(simRoute.status).toBe(HTTP_STATUS.NOT_FOUND);
  });

  it('handles concurrent user cancellation vs simulator tick safely', async () => {
    const { user, token } = makeUser();
    const t0 = new Date('2026-12-24T12:00:00.000Z');
    const order = repo.seedOrder(user.id, 'placed', t0);

    const simulator = createOrderSimulator(repo.repository, {
      tickIntervalMs: 1000,
      stageDelaysSeconds: { placed: 0 },
    });

    const [cancelRes, simRes] = await Promise.all([
      request(app)
        .post(`${API_ROUTES.ORDERS}/${order.id}/cancel`)
        .set('Authorization', `Bearer ${token}`)
        .send({ reason: 'Race test' }),
      simulator.advanceEligibleOrders(new Date(t0.getTime() + 1000)),
    ]);

    const finalOrder = repo.orders.get(order.id)!;
    // Cancellation is allowed from both placed and accepted, so final status is always cancelled
    // with a strictly valid, contiguous transition history regardless of lock acquisition order.
    expect(cancelRes.status).toBe(HTTP_STATUS.OK);
    expect(finalOrder.status).toBe('cancelled');
    if (finalOrder.statusHistory.length === 2) {
      expect(finalOrder.statusHistory.map((h) => h.toStatus)).toEqual(['placed', 'cancelled']);
      expect(simRes.skippedConflicts).toBe(1);
    } else {
      expect(finalOrder.statusHistory.map((h) => h.toStatus)).toEqual([
        'placed',
        'accepted',
        'cancelled',
      ]);
      expect(simRes.advanced).toBe(1);
    }
  });
});
