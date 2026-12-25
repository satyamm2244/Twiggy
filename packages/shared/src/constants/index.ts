export const APP_NAME = 'Twiggy Genie';
export const SERVER_SERVICE_NAME = 'twiggy-genie-server';

export const API_ROUTES = {
  HEALTH: '/api/health',
  AUTH_SIGNUP: '/api/auth/signup',
  AUTH_LOGIN: '/api/auth/login',
  AUTH_ME: '/api/auth/me',
  EVAL_TOKEN: '/api/eval/token',
  ADDRESSES: '/api/addresses',
  RESTAURANTS: '/api/restaurants',
  CART: '/api/cart',
  ORDERS: '/api/orders',
  ORDERS_PREVIEW: '/api/orders/preview',
  ORDERS_HIGH_VALUE_APPROVAL: '/api/orders/high-value-approval',
  CONVERSATIONS: '/api/conversations',
  MCP: '/mcp',
} as const;

export const MAX_CART_ITEM_QUANTITY = 50;
export const HIGH_VALUE_ORDER_THRESHOLD_INR = 2000;
export const ORDER_CONFIRMATION_TTL_SECONDS = 300;

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  INTERNAL_SERVER_ERROR: 500,
} as const;

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  BAD_REQUEST: 'BAD_REQUEST',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const USER_DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;

export const DISH_VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;

export const DIETARY_TAGS = [
  'veg',
  'non_veg',
  'vegan',
  'egg',
  'jain',
  'gluten_free',
  'dairy_free',
  'spicy',
] as const;

export const ORDER_STATUSES = [
  'placed',
  'accepted',
  'preparing',
  'out_for_delivery',
  'delivered',
  'cancelled',
] as const;

export const ORDER_STATUS_ACTORS = ['user', 'simulator', 'system'] as const;

export const CONVERSATION_ROLES = ['user', 'assistant'] as const;

export const TOOL_TRACE_SOURCES = ['mcp', 'rest_cart'] as const;

export const ORDER_CONFIRMATION_STATUSES = [
  'pending',
  'confirmed',
  'expired',
  'cancelled',
] as const;

export const LLM_PROVIDERS = ['openai', 'anthropic', 'google', 'custom'] as const;

export const MCP_TOOL_NAMES = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
] as const;
