import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  API_ROUTES,
  HTTP_STATUS,
  addressListResponseSchema,
  addressSchema,
  type Address,
  type CreateAddressRequest,
  type UserProfile,
} from '@twiggy-genie/shared';
import { createApp } from '../app.js';
import type { AddressRepository } from '../repositories/address.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import { signAuthToken } from '../utils/jwt.js';

function createInMemoryAddressRepo() {
  const byUser = new Map<string, Address[]>();

  const repository: AddressRepository = {
    async listByUserId(userId) {
      return (byUser.get(userId) ?? []).map((a) => ({ ...a }));
    },
    async createForUser(userId, input: CreateAddressRequest) {
      const list = byUser.get(userId) ?? [];
      if (input.isDefault) {
        for (const existing of list) {
          existing.isDefault = false;
        }
      }
      const created: Address = {
        id: crypto.randomUUID(),
        label: input.label,
        line1: input.line1,
        ...(input.line2 ? { line2: input.line2 } : {}),
        city: input.city,
        state: input.state,
        postalCode: input.postalCode,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        isDefault: input.isDefault,
      };
      list.push(created);
      byUser.set(userId, list);
      return { ...created };
    },
  };

  return {
    repository,
    clear: () => byUser.clear(),
  };
}

describe('address management API (/api/addresses)', () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const testJwtSecret = crypto.randomBytes(32).toString('hex');
  const addressRepo = createInMemoryAddressRepo();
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
    addressRepository: addressRepo.repository,
  });

  function makeUser() {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const user: UserProfile = {
      id,
      name: 'Addr User',
      email: `${id.slice(0, 8)}@example.com`,
      profile: { diet: 'veg', allergens: [], city: 'Bengaluru' },
      addresses: [],
      createdAt: now,
      updatedAt: now,
    };
    users.set(id, user);
    return signAuthToken({ sub: id, email: user.email, type: 'access' }).token;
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
    addressRepo.clear();
  });

  it('requires authentication', async () => {
    expect((await request(app).get(API_ROUTES.ADDRESSES)).status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect((await request(app).post(API_ROUTES.ADDRESSES).send({})).status).toBe(
      HTTP_STATUS.UNAUTHORIZED,
    );
  });

  it('creates addresses without fabricating coordinates and validates lat/lng pairs', async () => {
    const token = makeUser();

    // Without coordinates -> persists null (never fabricated!)
    const noCoords = await request(app)
      .post(API_ROUTES.ADDRESSES)
      .set('Authorization', `Bearer ${token}`)
      .send({
        label: 'Home',
        line1: '12 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        isDefault: true,
      });
    expect(noCoords.status).toBe(HTTP_STATUS.CREATED);
    expect(addressSchema.safeParse(noCoords.body).success).toBe(true);
    expect(noCoords.body.lat).toBeNull();
    expect(noCoords.body.lng).toBeNull();

    // Providing only lat without lng -> rejected (422)
    const halfCoords = await request(app)
      .post(API_ROUTES.ADDRESSES)
      .set('Authorization', `Bearer ${token}`)
      .send({
        label: 'Office',
        line1: 'Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        lat: 12.9784,
      });
    expect(halfCoords.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);

    // Out-of-range coordinates -> rejected (422)
    const badCoords = await request(app)
      .post(API_ROUTES.ADDRESSES)
      .set('Authorization', `Bearer ${token}`)
      .send({
        label: 'Invalid',
        line1: 'Somewhere',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        lat: 120,
        lng: 77.5,
      });
    expect(badCoords.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);

    // Valid coordinates with isDefault resets prior default.
    const withCoords = await request(app)
      .post(API_ROUTES.ADDRESSES)
      .set('Authorization', `Bearer ${token}`)
      .send({
        label: 'Office',
        line1: '100 Feet Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        lat: 12.9784,
        lng: 77.6408,
        isDefault: true,
      });
    expect(withCoords.status).toBe(HTTP_STATUS.CREATED);
    expect(withCoords.body.lat).toBe(12.9784);
    expect(withCoords.body.lng).toBe(77.6408);

    const listA = await request(app)
      .get(API_ROUTES.ADDRESSES)
      .set('Authorization', `Bearer ${token}`);
    expect(listA.status).toBe(HTTP_STATUS.OK);
    expect(addressListResponseSchema.safeParse(listA.body).success).toBe(true);
    expect(listA.body.items.filter((a: Address) => a.isDefault)).toHaveLength(1);

    // Strict user isolation: User B sees 0 addresses.
    const tokenB = makeUser();
    const listB = await request(app)
      .get(API_ROUTES.ADDRESSES)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.body.totalItems).toBe(0);
  });
});
