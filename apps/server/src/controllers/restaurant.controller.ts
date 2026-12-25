import type { Response } from 'express';
import {
  HTTP_STATUS,
  restaurantListQuerySchema,
  restaurantMenuQuerySchema,
  restaurantParamsSchema,
  type RestaurantDetailResponse,
  type RestaurantListResponse,
  type RestaurantMenuResponse,
} from '@twiggy-genie/shared';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { RestaurantService } from '../services/restaurant.service.js';

function getCustomerContext(req: AuthenticatedRequest) {
  return {
    ...(req.userProfile ? { profile: req.userProfile } : {}),
    coordinates: req.customerCoords ?? null,
  };
}

export function createRestaurantController(restaurantService: RestaurantService) {
  return {
    async listRestaurants(
      req: AuthenticatedRequest,
      res: Response<RestaurantListResponse>,
    ): Promise<void> {
      const query = restaurantListQuerySchema.parse(req.query);
      const result = await restaurantService.listRestaurants(query, getCustomerContext(req));
      res.status(HTTP_STATUS.OK).json(result);
    },

    async getRestaurant(
      req: AuthenticatedRequest,
      res: Response<RestaurantDetailResponse>,
    ): Promise<void> {
      const { restaurantId } = restaurantParamsSchema.parse(req.params);
      const result = await restaurantService.getRestaurantById(
        restaurantId,
        getCustomerContext(req),
      );
      res.status(HTTP_STATUS.OK).json(result);
    },

    async getRestaurantMenu(
      req: AuthenticatedRequest,
      res: Response<RestaurantMenuResponse>,
    ): Promise<void> {
      const { restaurantId } = restaurantParamsSchema.parse(req.params);
      const query = restaurantMenuQuerySchema.parse(req.query);
      const result = await restaurantService.getRestaurantMenu(
        restaurantId,
        query,
        getCustomerContext(req),
      );
      res.status(HTTP_STATUS.OK).json(result);
    },
  };
}
