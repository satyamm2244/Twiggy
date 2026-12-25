import type { Prisma, PrismaClient } from '@prisma/client';
import type { DishVegType, MenuSummary } from '@twiggy-genie/shared';

export interface RestaurantRecord {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}

export interface DishRecord {
  id: string;
  restaurantId: string;
  name: string;
  vegType: DishVegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[] | null | undefined;
  priceInr: number;
  prepMinutes: number;
  rating: number;
  isAvailable: boolean;
}

export interface RestaurantQueryFilters {
  city?: string;
  cuisine?: string;
  veg?: boolean;
  jainFriendlyOnly?: boolean;
  minRating?: number;
  maxPriceBand?: number;
  search?: string;
}

export interface MenuQueryFilters {
  vegType?: DishVegType;
  jainFriendly?: boolean;
  maxPrice?: number;
  maxSpiceLevel?: number;
  search?: string;
}

export interface RestaurantWithSummaryRecord extends RestaurantRecord {
  menuSummary: MenuSummary;
}

export interface RestaurantRepository {
  findRestaurants(filters: RestaurantQueryFilters): Promise<RestaurantWithSummaryRecord[]>;
  findRestaurantById(restaurantId: string): Promise<RestaurantWithSummaryRecord | null>;
  findMenuByRestaurantId(
    restaurantId: string,
    filters: MenuQueryFilters,
  ): Promise<{ restaurant: RestaurantRecord; dishes: DishRecord[] } | null>;
}

function toNumber(value: { toNumber(): number } | number): number {
  return typeof value === 'number' ? value : value.toNumber();
}

function mapRestaurant(row: {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: { toNumber(): number } | number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}): RestaurantRecord {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    description: row.description,
    lat: row.lat,
    lng: row.lng,
    rating: toNumber(row.rating),
    openHours: row.openHours,
    isOpen: row.isOpen,
    priceBand: row.priceBand,
  };
}

function createEmptyMenuSummary(): MenuSummary {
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

function buildMenuSummary(
  dishes: Array<{
    vegType: DishVegType;
    jainFriendly: boolean;
    price: { toNumber(): number } | number;
    prepMinutes: number;
    isAvailable: boolean;
  }>,
): MenuSummary {
  if (dishes.length === 0) {
    return createEmptyMenuSummary();
  }

  let availableDishes = 0;
  let vegCount = 0;
  let eggCount = 0;
  let nonvegCount = 0;
  let jainFriendlyCount = 0;
  let minPrice = Number.POSITIVE_INFINITY;
  let maxPrice = Number.NEGATIVE_INFINITY;
  let minPrep = Number.POSITIVE_INFINITY;
  let prepTotal = 0;

  for (const dish of dishes) {
    const price = toNumber(dish.price);
    if (dish.isAvailable) availableDishes++;
    if (dish.vegType === 'veg') vegCount++;
    else if (dish.vegType === 'egg') eggCount++;
    else nonvegCount++;
    if (dish.jainFriendly) jainFriendlyCount++;
    if (price < minPrice) minPrice = price;
    if (price > maxPrice) maxPrice = price;
    if (dish.prepMinutes < minPrep) minPrep = dish.prepMinutes;
    prepTotal += dish.prepMinutes;
  }

  return {
    totalDishes: dishes.length,
    availableDishes,
    vegCount,
    eggCount,
    nonvegCount,
    jainFriendlyCount,
    minPriceInr: Number.isFinite(minPrice) ? minPrice : null,
    maxPriceInr: Number.isFinite(maxPrice) ? maxPrice : null,
    minPrepMinutes: Number.isFinite(minPrep) ? minPrep : null,
    avgPrepMinutes: Math.round((prepTotal / dishes.length) * 10) / 10,
  };
}

function buildRestaurantWhere(filters: RestaurantQueryFilters): Prisma.RestaurantWhereInput {
  const andConditions: Prisma.RestaurantWhereInput[] = [];

  if (filters.city) {
    andConditions.push({
      city: { equals: filters.city, mode: 'insensitive' },
    });
  }

  if (filters.cuisine) {
    andConditions.push({
      cuisine: { equals: filters.cuisine, mode: 'insensitive' },
    });
  }

  if (filters.minRating !== undefined) {
    andConditions.push({
      rating: { gte: filters.minRating },
    });
  }

  if (filters.maxPriceBand !== undefined) {
    andConditions.push({
      priceBand: { lte: filters.maxPriceBand },
    });
  }

  if (filters.search) {
    andConditions.push({
      OR: [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { cuisine: { contains: filters.search, mode: 'insensitive' } },
      ],
    });
  }

  if (filters.jainFriendlyOnly) {
    andConditions.push({
      dishes: { some: { jainFriendly: true, isAvailable: true } },
    });
  } else if (filters.veg === true) {
    andConditions.push({
      dishes: { some: { vegType: 'veg', isAvailable: true } },
    });
  } else if (filters.veg === false) {
    andConditions.push({
      dishes: { some: { vegType: { in: ['egg', 'nonveg'] }, isAvailable: true } },
    });
  }

  return andConditions.length > 0 ? { AND: andConditions } : {};
}

export function createPrismaRestaurantRepository(prisma: PrismaClient): RestaurantRepository {
  return {
    async findRestaurants(filters: RestaurantQueryFilters): Promise<RestaurantWithSummaryRecord[]> {
      const restaurants = await prisma.restaurant.findMany({
        where: buildRestaurantWhere(filters),
        orderBy: [{ isOpen: 'desc' }, { rating: 'desc' }, { id: 'asc' }],
        select: {
          id: true,
          name: true,
          city: true,
          cuisine: true,
          description: true,
          lat: true,
          lng: true,
          rating: true,
          openHours: true,
          isOpen: true,
          priceBand: true,
        },
      });

      if (restaurants.length === 0) {
        return [];
      }

      const restaurantIds = restaurants.map((r) => r.id);

      // Single grouped dish stats query to avoid N+1 queries across all matched restaurants.
      const dishRows = await prisma.dish.findMany({
        where: { restaurantId: { in: restaurantIds } },
        select: {
          restaurantId: true,
          vegType: true,
          jainFriendly: true,
          price: true,
          prepMinutes: true,
          isAvailable: true,
        },
      });

      const dishesByRestaurant = new Map<string, typeof dishRows>();
      for (const dish of dishRows) {
        const list = dishesByRestaurant.get(dish.restaurantId);
        if (list) list.push(dish);
        else dishesByRestaurant.set(dish.restaurantId, [dish]);
      }

      return restaurants.map((row) => ({
        ...mapRestaurant(row),
        menuSummary: buildMenuSummary(dishesByRestaurant.get(row.id) ?? []),
      }));
    },

    async findRestaurantById(restaurantId: string): Promise<RestaurantWithSummaryRecord | null> {
      const row = await prisma.restaurant.findUnique({
        where: { id: restaurantId },
        select: {
          id: true,
          name: true,
          city: true,
          cuisine: true,
          description: true,
          lat: true,
          lng: true,
          rating: true,
          openHours: true,
          isOpen: true,
          priceBand: true,
          dishes: {
            select: {
              vegType: true,
              jainFriendly: true,
              price: true,
              prepMinutes: true,
              isAvailable: true,
            },
          },
        },
      });

      if (!row) return null;

      return {
        ...mapRestaurant(row),
        menuSummary: buildMenuSummary(row.dishes),
      };
    },

    async findMenuByRestaurantId(
      restaurantId: string,
      filters: MenuQueryFilters,
    ): Promise<{ restaurant: RestaurantRecord; dishes: DishRecord[] } | null> {
      const dishWhere: Prisma.DishWhereInput = {};
      if (filters.vegType) dishWhere.vegType = filters.vegType;
      if (filters.jainFriendly !== undefined) dishWhere.jainFriendly = filters.jainFriendly;
      if (filters.maxPrice !== undefined) dishWhere.price = { lte: filters.maxPrice };
      if (filters.maxSpiceLevel !== undefined) {
        dishWhere.spiceLevel = { lte: filters.maxSpiceLevel };
      }
      if (filters.search) {
        dishWhere.name = { contains: filters.search, mode: 'insensitive' };
      }

      const row = await prisma.restaurant.findUnique({
        where: { id: restaurantId },
        select: {
          id: true,
          name: true,
          city: true,
          cuisine: true,
          description: true,
          lat: true,
          lng: true,
          rating: true,
          openHours: true,
          isOpen: true,
          priceBand: true,
          dishes: {
            where: dishWhere,
            orderBy: [{ rating: 'desc' }, { id: 'asc' }],
            select: {
              id: true,
              restaurantId: true,
              name: true,
              vegType: true,
              jainFriendly: true,
              spiceLevel: true,
              allergens: true,
              price: true,
              prepMinutes: true,
              rating: true,
              isAvailable: true,
            },
          },
        },
      });

      if (!row) return null;

      return {
        restaurant: mapRestaurant(row),
        dishes: row.dishes.map((dish) => ({
          id: dish.id,
          restaurantId: dish.restaurantId,
          name: dish.name,
          vegType: dish.vegType,
          jainFriendly: dish.jainFriendly,
          spiceLevel: dish.spiceLevel,
          allergens: Array.isArray(dish.allergens) ? dish.allergens : null,
          priceInr: toNumber(dish.price),
          prepMinutes: dish.prepMinutes,
          rating: toNumber(dish.rating),
          isAvailable: dish.isAvailable,
        })),
      };
    },
  };
}
