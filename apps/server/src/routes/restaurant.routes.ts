import { Router, type RequestHandler, type Router as ExpressRouter } from 'express';
import { createRestaurantController } from '../controllers/restaurant.controller.js';
import type { RestaurantService } from '../services/restaurant.service.js';

export function createRestaurantRouter(
  restaurantService: RestaurantService,
  optionalAuth: RequestHandler,
): ExpressRouter {
  const router: ExpressRouter = Router();
  const controller = createRestaurantController(restaurantService);

  router.get('/', optionalAuth, controller.listRestaurants);
  router.get('/:restaurantId', optionalAuth, controller.getRestaurant);
  router.get('/:restaurantId/menu', optionalAuth, controller.getRestaurantMenu);

  return router;
}
