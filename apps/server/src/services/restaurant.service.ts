import {
  NotFoundError,
  type Coordinates,
  type DietaryTag,
  type MenuDishResponse,
  type RestaurantDetailResponse,
  type RestaurantDiscoveryItem,
  type RestaurantListQuery,
  type RestaurantListResponse,
  type RestaurantMenuQuery,
  type RestaurantMenuResponse,
  type UserProfile,
} from '@twiggy-genie/shared';
import type {
  DishRecord,
  RestaurantRepository,
  RestaurantWithSummaryRecord,
} from '../repositories/restaurant.repository.js';
import { calculateDeliveryEta, isValidCoordinates, type DeliveryEtaConfig } from './eta.service.js';

export interface CustomerContext {
  profile?: UserProfile;
  coordinates?: Coordinates | null;
}

export interface RestaurantService {
  listRestaurants(
    query: RestaurantListQuery,
    customer?: CustomerContext,
  ): Promise<RestaurantListResponse>;
  getRestaurantById(
    restaurantId: string,
    customer?: CustomerContext,
  ): Promise<RestaurantDetailResponse>;
  getRestaurantMenu(
    restaurantId: string,
    query: RestaurantMenuQuery,
    customer?: CustomerContext,
  ): Promise<RestaurantMenuResponse>;
}

function buildDietaryTags(dish: DishRecord): DietaryTag[] {
  const tags: DietaryTag[] = [];
  if (dish.vegType === 'veg') tags.push('veg');
  else if (dish.vegType === 'egg') tags.push('egg');
  else tags.push('non_veg');

  if (dish.jainFriendly) tags.push('jain');
  if (dish.spiceLevel >= 4) tags.push('spicy');
  return tags;
}

function mapRestaurantItem(
  record: RestaurantWithSummaryRecord,
  customerCoords?: Coordinates | null,
  etaConfig?: DeliveryEtaConfig,
): RestaurantDiscoveryItem {
  const prepMinutes = record.menuSummary.minPrepMinutes ?? undefined;
  return {
    id: record.id,
    name: record.name,
    cuisine: record.cuisine,
    city: record.city,
    description: record.description,
    lat: record.lat,
    lng: record.lng,
    openHours: record.openHours,
    priceBand: record.priceBand,
    rating: record.rating,
    isOpen: record.isOpen,
    // Closed restaurants must never be presented as available for ordering.
    canOrder: record.isOpen,
    deliveryEta: calculateDeliveryEta({
      restaurantCoords: { lat: record.lat, lng: record.lng },
      customerCoords,
      prepMinutes,
      config: etaConfig,
    }),
    menuSummary: record.menuSummary,
  };
}

function mapDishItem(
  dish: DishRecord,
  restaurantCoords: Coordinates,
  customerCoords?: Coordinates | null,
  etaConfig?: DeliveryEtaConfig,
): MenuDishResponse {
  // Never claim a dish is allergen-free when allergen data is missing/null.
  const hasAllergenData = Array.isArray(dish.allergens);
  return {
    id: dish.id,
    restaurantId: dish.restaurantId,
    name: dish.name,
    vegType: dish.vegType,
    jainFriendly: dish.jainFriendly,
    spiceLevel: dish.spiceLevel,
    allergens: hasAllergenData ? dish.allergens! : null,
    allergenInfoStatus: hasAllergenData ? 'provided' : 'unknown',
    priceInr: dish.priceInr,
    currency: 'INR',
    prepMinutes: dish.prepMinutes,
    rating: dish.rating,
    isAvailable: dish.isAvailable,
    dietaryTags: buildDietaryTags(dish),
    deliveryEta: calculateDeliveryEta({
      restaurantCoords,
      customerCoords,
      prepMinutes: dish.prepMinutes,
      config: etaConfig,
    }),
  };
}

export function createRestaurantService(
  restaurantRepository: RestaurantRepository,
  etaConfig?: DeliveryEtaConfig,
): RestaurantService {
  return {
    async listRestaurants(
      query: RestaurantListQuery,
      customer?: CustomerContext,
    ): Promise<RestaurantListResponse> {
      const profile = customer?.profile;
      const effectiveCity = query.city ?? profile?.profile.city;
      const hasExplicitVegFilter = query.veg !== undefined;
      const profileDiet = profile?.profile.diet;

      // Apply user dietary preference only when no explicit veg filter is requested.
      const jainFriendlyOnly = !hasExplicitVegFilter && profileDiet === 'jain';
      const effectiveVeg =
        query.veg !== undefined ? query.veg : profileDiet === 'veg' ? true : undefined;

      const records = await restaurantRepository.findRestaurants({
        ...(effectiveCity ? { city: effectiveCity } : {}),
        ...(query.cuisine ? { cuisine: query.cuisine } : {}),
        ...(effectiveVeg !== undefined ? { veg: effectiveVeg } : {}),
        ...(jainFriendlyOnly ? { jainFriendlyOnly: true } : {}),
        ...(query.minRating !== undefined ? { minRating: query.minRating } : {}),
        ...(query.maxPriceBand !== undefined ? { maxPriceBand: query.maxPriceBand } : {}),
        ...(query.search ? { search: query.search } : {}),
      });

      const hasCoords = isValidCoordinates(customer?.coordinates);
      const mapped = records.map((record) =>
        mapRestaurantItem(record, customer?.coordinates, etaConfig),
      );

      const filteredByEta =
        query.maxDeliveryMinutes !== undefined
          ? mapped.filter((item) => {
              if (item.deliveryEta.status === 'estimated') {
                return item.deliveryEta.totalMinutes <= query.maxDeliveryMinutes!;
              }
              // Without customer coordinates we cannot compute travel time; only filter out
              // restaurants whose minimum prep time already exceeds maxDeliveryMinutes.
              const minPrep = item.menuSummary.minPrepMinutes;
              return minPrep !== null && minPrep <= query.maxDeliveryMinutes!;
            })
          : mapped;

      const totalItems = filteredByEta.length;
      const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / query.limit);
      const offset = (query.page - 1) * query.limit;
      const items = filteredByEta.slice(offset, offset + query.limit);

      return {
        items,
        pagination: {
          page: query.page,
          pageSize: query.limit,
          totalItems,
          totalPages,
        },
        appliedDefaults: {
          ...(query.city === undefined && effectiveCity ? { city: effectiveCity } : {}),
          ...(!hasExplicitVegFilter && (profileDiet === 'veg' || profileDiet === 'jain')
            ? { diet: profileDiet }
            : {}),
          etaMode: hasCoords ? 'coordinates' : 'prep_time_only_no_coordinates',
        },
      };
    },

    async getRestaurantById(
      restaurantId: string,
      customer?: CustomerContext,
    ): Promise<RestaurantDetailResponse> {
      const record = await restaurantRepository.findRestaurantById(restaurantId);
      if (!record) {
        throw new NotFoundError(`Restaurant not found: ${restaurantId}`);
      }

      return mapRestaurantItem(record, customer?.coordinates, etaConfig);
    },

    async getRestaurantMenu(
      restaurantId: string,
      query: RestaurantMenuQuery,
      customer?: CustomerContext,
    ): Promise<RestaurantMenuResponse> {
      const result = await restaurantRepository.findMenuByRestaurantId(restaurantId, query);
      if (!result) {
        throw new NotFoundError(`Restaurant not found: ${restaurantId}`);
      }

      const restaurantCoords = { lat: result.restaurant.lat, lng: result.restaurant.lng };
      const items = result.dishes.map((dish) =>
        mapDishItem(dish, restaurantCoords, customer?.coordinates, etaConfig),
      );

      return {
        restaurantId: result.restaurant.id,
        restaurantName: result.restaurant.name,
        isOpen: result.restaurant.isOpen,
        canOrder: result.restaurant.isOpen,
        items,
        totalItems: items.length,
      };
    },
  };
}
