import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  API_ROUTES,
  ERROR_CODES,
  HTTP_STATUS,
  apiErrorResponseSchema,
  authResponseSchema,
  evalTokenResponseSchema,
  userProfileSchema,
  type UserProfile,
} from '@twiggy-genie/shared';
import { createApp } from '../app.js';
import type {
  CreateUserInput,
  UserAuthRecord,
  UserRepository,
} from '../repositories/user.repository.js';

function createInMemoryUserRepository() {
  const byId = new Map<string, UserAuthRecord>();
  const byEmail = new Map<string, UserAuthRecord>();

  const repository: UserRepository = {
    async findByEmailForAuth(email) {
      return byEmail.get(email) ?? null;
    },
    async findProfileById(userId) {
      return byId.get(userId)?.user ?? null;
    },
    async createUserWithProfile(input: CreateUserInput): Promise<UserProfile> {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const user: UserProfile = {
        id,
        name: input.name,
        email: input.email,
        ...(input.phone ? { phone: input.phone } : {}),
        profile: {
          diet: input.profile.diet,
          allergens: input.profile.allergens,
          ...(input.profile.city ? { city: input.profile.city } : {}),
          ...(input.profile.defaultBudgetInr !== undefined
            ? { defaultBudgetInr: input.profile.defaultBudgetInr }
            : {}),
        },
        addresses: input.address ? [{ id: crypto.randomUUID(), ...input.address }] : [],
        createdAt: now,
        updatedAt: now,
      };

      const record: UserAuthRecord = {
        id,
        email: input.email,
        passwordHash: input.passwordHash,
        user,
      };

      byId.set(id, record);
      byEmail.set(input.email, record);
      return user;
    },
  };

  return {
    repository,
    byId,
    byEmail,
    clear() {
      byId.clear();
      byEmail.clear();
    },
  };
}

describe('authentication and evaluation token endpoints', () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const testJwtSecret = crypto.randomBytes(32).toString('hex');
  const store = createInMemoryUserRepository();
  const app = createApp({ userRepository: store.repository });

  beforeAll(() => {
    process.env.JWT_SECRET = testJwtSecret;
  });

  afterAll(() => {
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
  });

  beforeEach(() => {
    store.clear();
  });

  it('signs up a user with bcrypt password hashing and never returns password data', async () => {
    const response = await request(app)
      .post(API_ROUTES.AUTH_SIGNUP)
      .send({
        name: 'Aarav Sharma',
        email: 'Aarav@Example.com',
        password: 'StrongPassword123!',
        diet: 'veg',
        allergens: ['Peanut', 'dairy', 'peanut'],
        city: 'Bengaluru',
        budget: 450,
        address: {
          label: 'Home',
          line1: '12 MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
          isDefault: true,
        },
      });

    expect(response.status).toBe(HTTP_STATUS.CREATED);
    const parsed = authResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    expect(response.body).not.toHaveProperty('password');
    expect(response.body).not.toHaveProperty('passwordHash');
    expect(response.body.user).not.toHaveProperty('passwordHash');

    const stored = store.byEmail.get('aarav@example.com');
    expect(stored).toBeDefined();
    expect(stored?.passwordHash).not.toBe('StrongPassword123!');
    expect(await bcrypt.compare('StrongPassword123!', stored!.passwordHash)).toBe(true);

    if (parsed.success) {
      expect(parsed.data.user.profile.diet).toBe('veg');
      expect(parsed.data.user.profile.allergens).toEqual(['peanut', 'dairy']);
      expect(parsed.data.user.profile.city).toBe('Bengaluru');
      expect(parsed.data.user.profile.defaultBudgetInr).toBe(450);
      expect(parsed.data.user.addresses).toHaveLength(1);
    }
  });

  it('rejects duplicate email signup with 409 CONFLICT', async () => {
    await request(app).post(API_ROUTES.AUTH_SIGNUP).send({
      name: 'Priya Nair',
      email: 'priya@example.com',
      password: 'StrongPassword123!',
    });

    const dup = await request(app).post(API_ROUTES.AUTH_SIGNUP).send({
      name: 'Priya Duplicate',
      email: 'priya@example.com',
      password: 'AnotherPassword123!',
    });

    expect(dup.status).toBe(HTTP_STATUS.CONFLICT);
    const parsed = apiErrorResponseSchema.safeParse(dup.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.error.code).toBe(ERROR_CODES.CONFLICT);
    }
  });

  it('logs in with valid credentials and rejects invalid credentials', async () => {
    await request(app).post(API_ROUTES.AUTH_SIGNUP).send({
      name: 'Rohan Mehta',
      email: 'rohan@example.com',
      password: 'CorrectPassword123!',
      diet: 'jain',
      city: 'Mumbai',
    });

    const okLogin = await request(app).post(API_ROUTES.AUTH_LOGIN).send({
      email: 'rohan@example.com',
      password: 'CorrectPassword123!',
    });

    expect(okLogin.status).toBe(HTTP_STATUS.OK);
    const parsedOk = authResponseSchema.safeParse(okLogin.body);
    expect(parsedOk.success).toBe(true);
    expect(okLogin.body.user).not.toHaveProperty('passwordHash');

    const badPassword = await request(app).post(API_ROUTES.AUTH_LOGIN).send({
      email: 'rohan@example.com',
      password: 'WrongPassword123!',
    });
    expect(badPassword.status).toBe(HTTP_STATUS.UNAUTHORIZED);

    const unknownEmail = await request(app).post(API_ROUTES.AUTH_LOGIN).send({
      email: 'nobody@example.com',
      password: 'CorrectPassword123!',
    });
    expect(unknownEmail.status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  it('protects GET /api/auth/me and rejects missing, invalid, wrong-secret, or expired tokens', async () => {
    const missing = await request(app).get(API_ROUTES.AUTH_ME);
    expect(missing.status).toBe(HTTP_STATUS.UNAUTHORIZED);

    const malformed = await request(app).get(API_ROUTES.AUTH_ME).set('Authorization', 'Token abc');
    expect(malformed.status).toBe(HTTP_STATUS.UNAUTHORIZED);

    const wrongSecretToken = jwt.sign(
      { sub: crypto.randomUUID(), email: 'x@example.com', type: 'access' },
      'wrong-secret-key-that-does-not-match-server',
    );
    const wrongSecret = await request(app)
      .get(API_ROUTES.AUTH_ME)
      .set('Authorization', `Bearer ${wrongSecretToken}`);
    expect(wrongSecret.status).toBe(HTTP_STATUS.UNAUTHORIZED);

    const expiredToken = jwt.sign(
      { sub: crypto.randomUUID(), email: 'x@example.com', type: 'access' },
      testJwtSecret,
      { expiresIn: -10 },
    );
    const expired = await request(app)
      .get(API_ROUTES.AUTH_ME)
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expired.status).toBe(HTTP_STATUS.UNAUTHORIZED);

    const orphanToken = jwt.sign(
      { sub: crypto.randomUUID(), email: 'ghost@example.com', type: 'access' },
      testJwtSecret,
    );
    const orphan = await request(app)
      .get(API_ROUTES.AUTH_ME)
      .set('Authorization', `Bearer ${orphanToken}`);
    expect(orphan.status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  it('POST /api/eval/token validates input, creates a fresh user, and issues a working Bearer token', async () => {
    const invalid = await request(app)
      .post(API_ROUTES.EVAL_TOKEN)
      .send({
        diet: 'carnivore',
        allergens: ['peanuts'],
        city: 'Bengaluru',
        budget: -100,
      });

    expect(invalid.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);

    const res1 = await request(app)
      .post(API_ROUTES.EVAL_TOKEN)
      .send({
        diet: 'veg',
        allergens: ['peanuts'],
        city: 'Bengaluru',
        budget: 500,
      });

    expect(res1.status).toBe(HTTP_STATUS.CREATED);
    const parsedEval = evalTokenResponseSchema.safeParse(res1.body);
    expect(parsedEval.success).toBe(true);
    expect(Object.keys(res1.body)).toEqual(['token']);

    const token1 = res1.body.token as string;
    const me1 = await request(app).get(API_ROUTES.AUTH_ME).set('Authorization', `Bearer ${token1}`);

    expect(me1.status).toBe(HTTP_STATUS.OK);
    const parsedProfile = userProfileSchema.safeParse(me1.body);
    expect(parsedProfile.success).toBe(true);
    expect(me1.body).not.toHaveProperty('password');
    expect(me1.body).not.toHaveProperty('passwordHash');
    if (parsedProfile.success) {
      expect(parsedProfile.data.profile).toEqual({
        diet: 'veg',
        allergens: ['peanuts'],
        city: 'Bengaluru',
        defaultBudgetInr: 500,
      });
    }

    // Calling again creates a fresh distinct user.
    const res2 = await request(app).post(API_ROUTES.EVAL_TOKEN).send({
      diet: 'eggetarian',
      allergens: [],
      city: 'Pune',
      budget: 350,
    });
    expect(res2.status).toBe(HTTP_STATUS.CREATED);
    expect(store.byId.size).toBe(2);
  });
});
