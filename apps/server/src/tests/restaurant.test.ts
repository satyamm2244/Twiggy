import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  API_ROUTES,
  ERROR_CODES,
  HTTP_STATUS,
  apiErrorResponseSchema,
  restaurantDetailResponseSchema,
  restaurantListResponseSchema,
  restaurantMenuResponseSchema,
  type Coordinates,
  type MenuSummary,
  type UserProfile,
} from '@twiggy-genie/shared';
import { createApp } from '../app.js';
import type {
  DishRecord,
  MenuQueryFilters,
  RestaurantQueryFilters,
  RestaurantRecord,
  RestaurantRepository,
  RestaurantWithSummaryRecord,
} from '../repositories/restaurant.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import { signAuthToken } from '../utils/jwt.js';

const testRestaurants: RestaurantRecord[] = [
  {
    id: 'R001',
    name: 'Udupi Palace',
    city: 'Bengaluru',
    cuisine: 'South Indian',
    description: 'Traditional South Indian meals',
    lat: 12.9716,
    lng: 77.5946,
    rating: 4.6,
    openHours: '08:00-22:00',
    isOpen: true,
    priceBand: 2,
  },
  {
    id: 'R002',
    name: 'Coastal Spice',
    city: 'Bengaluru',
    cuisine: 'Seafood',
    description: 'Coastal curries and rice',
    lat: 12.975,
    lng: 77.601,
    rating: 4.2,
    openHours: '12:00-23:00',
    isOpen: false,
    priceBand: 3,
  },
  {
    id: 'R003',
    name: 'Bombay Chaat House',
    city: 'Mumbai',
    cuisine: 'Street Food',
    description: 'Classic Mumbai street food',
    lat: 19.076,
    lng: 72.8777,
    rating: 4.4,
    openHours: '11:00-23:00',
    isOpen: true,
    priceBand: 1,
  },
];

const testDishes: DishRecord[] = [
  {
    id: 'D0001',
    restaurantId: 'R001',
    name: 'Masala Dosa',
    vegType: 'veg',
    jainFriendly: false,
    spiceLevel: 3,
    allergens: ['dairy'],
    priceInr: 180,
    prepMinutes: 12,
    rating: 4.7,
    isAvailable: true,
  },
  {
    id: 'D0002',
    restaurantId: 'R001',
    name: 'Jain Idli Sambar',
    vegType: 'veg',
    jainFriendly: true,
    spiceLevel: 1,
    allergens: [],
    priceInr: 120,
    prepMinutes: 10,
    rating: 4.5,
    isAvailable: true,
  },
  {
    id: 'D0003',
    restaurantId: 'R001',
    name: 'Chef Mystery Special',
    vegType: 'veg',
    jainFriendly: false,
    spiceLevel: 2,
    allergens: null,
    priceInr: 220,
    prepMinutes: 15,
    rating: 4.0,
    isAvailable: true,
  },
  {
    id: 'D0004',
    restaurantId: 'R002',
    name: 'Prawn Ghee Roast',
    vegType: 'nonveg',
    jainFriendly: false,
    spiceLevel: 5,
    allergens: ['shellfish', 'dairy'],
    priceInr: 480,
    prepMinutes: 25,
    rating: 4.6,
    isAvailable: true,
  },
  {
    id: 'D0005',
    restaurantId: 'R003',
    name: 'Pav Bhaji',
    vegType: 'veg',
    jainFriendly: true,
    spiceLevel: 3,
    allergens: ['gluten', 'dairy'],
    priceInr: 150,
    prepMinutes: 10,
    rating: 4.5,
    isAvailable: true,
  },
];

function buildSummary(dishes: DishRecord[]): MenuSummary {
  if (dishes.length === 0) {
    return {
      totalDishes: 0,
      availableDishes: 0,
      vegCount: 0,
      eggCount: 0,
      nonvegCount: 0,
      jainFriendlyCount: 0,
      minPriceInr: null,
      maxPriceInr: null,
      minPrepMinutes: null,
      avgPrepMinutes: null,
    };
  }
  return {
    totalDishes: dishes.length,
    availableDishes: dishes.filter((d) => d.isAvailable).length,
    vegCount: dishes.filter((d) => d.vegType === 'veg').length,
    eggCount: dishes.filter((d) => d.vegType === 'egg').length,
    nonvegCount: dishes.filter((d) => d.vegType === 'nonveg').length,
    jainFriendlyCount: dishes.filter((d) => d.jainFriendly).length,
    minPriceInr: Math.min(...dishes.map((d) => d.priceInr)),
    maxPriceInr: Math.max(...dishes.map((d) => d.priceInr)),
    minPrepMinutes: Math.min(...dishes.map((d) => d.prepMinutes)),
    avgPrepMinutes:
      Math.round((dishes.reduce((sum, d) => sum + d.prepMinutes, 0) / dishes.length) * 10) / 10,
  };
}

function createFakeRestaurantRepository(): RestaurantRepository {
  return {
    async findRestaurants(filters: RestaurantQueryFilters): Promise<RestaurantWithSummaryRecord[]> {
      return testRestaurants
        .filter((r) => {
          if (filters.city && r.city.toLowerCase() !== filters.city.toLowerCase()) return false;
          if (filters.cuisine && r.cuisine.toLowerCase() !== filters.cuisine.toLowerCase()) {
            return false;
          }
          if (filters.minRating !== undefined && r.rating < filters.minRating) return false;
          if (filters.maxPriceBand !== undefined && r.priceBand > filters.maxPriceBand) {
            return false;
          }
          if (filters.search) {
            const q = filters.search.toLowerCase();
            if (!r.name.toLowerCase().includes(q) && !r.cuisine.toLowerCase().includes(q)) {
              return false;
            }
          }
          const dishes = testDishes.filter((d) => d.restaurantId === r.id && d.isAvailable);
          if (filters.jainFriendlyOnly && !dishes.some((d) => d.jainFriendly)) return false;
          if (filters.veg === true && !dishes.some((d) => d.vegType === 'veg')) return false;
          if (filters.veg === false && !dishes.some((d) => d.vegType !== 'veg')) return false;
          return true;
        })
        .sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || b.rating - a.rating)
        .map((r) => ({
          ...r,
          menuSummary: buildSummary(testDishes.filter((d) => d.restaurantId === r.id)),
        }));
    },

    async findRestaurantById(restaurantId: string): Promise<RestaurantWithSummaryRecord | null> {
      const restaurant = testRestaurants.find((r) => r.id === restaurantId);
      if (!restaurant) return null;
      return {
        ...restaurant,
        menuSummary: buildSummary(testDishes.filter((d) => d.restaurantId === restaurant.id)),
      };
    },

    async findMenuByRestaurantId(restaurantId: string, filters: MenuQueryFilters) {
      const restaurant = testRestaurants.find((r) => r.id === restaurantId);
      if (!restaurant) return null;

      const dishes = testDishes.filter((d) => {
        if (d.restaurantId !== restaurantId) return false;
        if (filters.vegType && d.vegType !== filters.vegType) return false;
        if (filters.jainFriendly !== undefined && d.jainFriendly !== filters.jainFriendly) {
          return false;
        }
        if (filters.maxPrice !== undefined && d.priceInr > filters.maxPrice) return false;
        if (filters.maxSpiceLevel !== undefined && d.spiceLevel > filters.maxSpiceLevel) {
          return false;
        }
        if (filters.search && !d.name.toLowerCase().includes(filters.search.toLowerCase())) {
          return false;
        }
        return true;
      });

      return { restaurant, dishes };
    },
  };
}

describe('restaurant discovery and menu API', () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const testJwtSecret = crypto.randomBytes(32).toString('hex');
  const vegUserId = crypto.randomUUID();
  const vegUser: UserProfile = {
    id: vegUserId,
    name: 'Ananya',
    email: 'ananya@example.com',
    profile: {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      defaultBudgetInr: 400,
    },
    addresses: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const userCoords: Coordinates = { lat: 12.972, lng: 77.595 };

  const fakeUserRepository: UserRepository = {
    async findByEmailForAuth() {
      return null;
    },
    async findProfileById(id) {
      return id === vegUserId ? vegUser : null;
    },
    async findDefaultAddressCoords(id) {
      return id === vegUserId ? userCoords : null;
    },
    async createUserWithProfile() {
      throw new Error('Not used in this test');
    },
  };

  const app = createApp({
    userRepository: fakeUserRepository,
    restaurantRepository: createFakeRestaurantRepository(),
  });

  beforeAll(() => {
    process.env.JWT_SECRET = testJwtSecret;
  });

  afterAll(() => {
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  it('lists restaurants with search, filters, closed-restaurant flags, and pagination', async () => {
    const res = await request(app).get(API_ROUTES.RESTAURANTS).query({ page: 1, limit: 2 });

    expect(res.status).toBe(HTTP_STATUS.OK);
    const parsed = restaurantListResponseSchema.safeParse(res.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.items).toHaveLength(2);
      expect(parsed.data.pagination).toEqual({
        page: 1,
        pageSize: 2,
        totalItems: 3,
        totalPages: 2,
      });
      expect(parsed.data.appliedDefaults.etaMode).toBe('prep_time_only_no_coordinates');
      expect(parsed.data.items[0]?.deliveryEta.status).toBe('unavailable');
    }

    const searchRes = await request(app).get(API_ROUTES.RESTAURANTS).query({ search: 'seafood' });
    expect(searchRes.status).toBe(HTTP_STATUS.OK);
    expect(searchRes.body.items).toHaveLength(1);
    expect(searchRes.body.items[0].id).toBe('R002');
    expect(searchRes.body.items[0].isOpen).toBe(false);
    expect(searchRes.body.items[0].canOrder).toBe(false);

    const cityRes = await request(app).get(API_ROUTES.RESTAURANTS).query({ city: 'mumbai' });
    expect(cityRes.status).toBe(HTTP_STATUS.OK);
    expect(cityRes.body.items.map((r: { id: string }) => r.id)).toEqual(['R003']);

    const ratingPriceRes = await request(app)
      .get(API_ROUTES.RESTAURANTS)
      .query({ minRating: 4.5, maxPriceBand: 2 });
    expect(ratingPriceRes.status).toBe(HTTP_STATUS.OK);
    expect(ratingPriceRes.body.items.map((r: { id: string }) => r.id)).toEqual(['R001']);
  });

  it('uses authenticated user profile defaults and honors explicit overrides', async () => {
    const { token } = signAuthToken({ sub: vegUserId, email: vegUser.email, type: 'access' });

    const defaultRes = await request(app)
      .get(API_ROUTES.RESTAURANTS)
      .set('Authorization', `Bearer ${token}`);

    expect(defaultRes.status).toBe(HTTP_STATUS.OK);
    expect(defaultRes.body.appliedDefaults).toEqual({
      city: 'Bengaluru',
      diet: 'veg',
      etaMode: 'coordinates',
    });
    expect(defaultRes.body.items.map((r: { id: string }) => r.id)).toEqual(['R001']);
    expect(defaultRes.body.items[0].deliveryEta.status).toBe('estimated');

    // Explicit veg=false and city=Bengaluru overrides the user's veg profile default.
    const overrideRes = await request(app)
      .get(API_ROUTES.RESTAURANTS)
      .query({ veg: 'false' })
      .set('Authorization', `Bearer ${token}`);
    expect(overrideRes.status).toBe(HTTP_STATUS.OK);
    expect(overrideRes.body.items.map((r: { id: string }) => r.id)).toEqual(['R002']);

    // Explicit city override beats profile city.
    const cityOverride = await request(app)
      .get(API_ROUTES.RESTAURANTS)
      .query({ city: 'Mumbai' })
      .set('Authorization', `Bearer ${token}`);
    expect(cityOverride.status).toBe(HTTP_STATUS.OK);
    expect(cityOverride.body.items.map((r: { id: string }) => r.id)).toEqual(['R003']);

    // Invalid maxDeliveryMinutes or veg param fails Zod validation.
    const badQuery = await request(app).get(API_ROUTES.RESTAURANTS).query({ veg: 'maybe' });
    expect(badQuery.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);

    // Invalid Bearer token on optional auth route returns 401.
    const badToken = await request(app)
      .get(API_ROUTES.RESTAURANTS)
      .set('Authorization', 'Bearer invalid-token');
    expect(badToken.status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  it('returns restaurant details with menu summary and 404 for unknown IDs', async () => {
    const ok = await request(app).get(`${API_ROUTES.RESTAURANTS}/R001`);
    expect(ok.status).toBe(HTTP_STATUS.OK);
    const parsed = restaurantDetailResponseSchema.safeParse(ok.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.id).toBe('R001');
      expect(parsed.data.canOrder).toBe(true);
      expect(parsed.data.menuSummary.totalDishes).toBe(3);
    }

    const notFound = await request(app).get(`${API_ROUTES.RESTAURANTS}/UNKNOWN_ID`);
    expect(notFound.status).toBe(HTTP_STATUS.NOT_FOUND);
    const errParsed = apiErrorResponseSchema.safeParse(notFound.body);
    expect(errParsed.success).toBe(true);
    if (errParsed.success) {
      expect(errParsed.data.error.code).toBe(ERROR_CODES.NOT_FOUND);
    }
  });

  it('returns filtered menu scoped strictly to requested restaurant with honest allergen status', async () => {
    const menuRes = await request(app).get(`${API_ROUTES.RESTAURANTS}/R001/menu`);
    expect(menuRes.status).toBe(HTTP_STATUS.OK);
    const parsed = restaurantMenuResponseSchema.safeParse(menuRes.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.items.every((d) => d.restaurantId === 'R001')).toBe(true);
      const unknownAllergenDish = parsed.data.items.find((d) => d.id === 'D0003');
      expect(unknownAllergenDish?.allergens).toBeNull();
      expect(unknownAllergenDish?.allergenInfoStatus).toBe('unknown');

      const knownAllergenDish = parsed.data.items.find((d) => d.id === 'D0001');
      expect(knownAllergenDish?.allergens).toEqual(['dairy']);
      expect(knownAllergenDish?.allergenInfoStatus).toBe('provided');
    }

    const filteredRes = await request(app)
      .get(`${API_ROUTES.RESTAURANTS}/R001/menu`)
      .query({ jainFriendly: 'true', maxPrice: 150, maxSpiceLevel: 2 });
    expect(filteredRes.status).toBe(HTTP_STATUS.OK);
    expect(filteredRes.body.items.map((d: { id: string }) => d.id)).toEqual(['D0002']);

    const searchDishRes = await request(app)
      .get(`${API_ROUTES.RESTAURANTS}/R001/menu`)
      .query({ search: 'dosa', vegType: 'veg' });
    expect(searchDishRes.status).toBe(HTTP_STATUS.OK);
    expect(searchDishRes.body.items.map((d: { id: string }) => d.id)).toEqual(['D0001']);

    const missingMenu = await request(app).get(`${API_ROUTES.RESTAURANTS}/R999/menu`);
    expect(missingMenu.status).toBe(HTTP_STATUS.NOT_FOUND);
  });
});
