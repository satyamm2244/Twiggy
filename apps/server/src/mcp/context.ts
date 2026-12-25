import type { Coordinates, UserProfile } from '@twiggy-genie/shared';
import type { CartService } from '../services/cart.service.js';
import type { OrderService } from '../services/order.service.js';
import type { RestaurantService } from '../services/restaurant.service.js';

export interface McpUserContext {
  userId: string;
  userProfile: UserProfile;
  customerCoords: Coordinates | null;
}

export interface McpServices {
  restaurantService: RestaurantService;
  cartService: CartService;
  orderService: OrderService;
}
