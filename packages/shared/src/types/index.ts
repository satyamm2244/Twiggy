import type { z } from 'zod';
import type {
  addCartItemRequestSchema,
  addressListResponseSchema,
  addressSchema,
  agentSseEventSchema,
  allergenInfoStatusSchema,
  apiErrorResponseSchema,
  authResponseSchema,
  budgetCheckWarningSchema,
  cancelOrderRequestSchema,
  cartContractSchema,
  cartItemContractSchema,
  cartItemParamsSchema,
  cartItemResponseSchema,
  cartResponseSchema,
  confirmConversationOrderRequestSchema,
  conversationDetailSchema,
  conversationListResponseSchema,
  conversationMessageSchema,
  conversationParamsSchema,
  conversationRoleSchema,
  conversationSummarySchema,
  coordinatesSchema,
  createAddressRequestSchema,
  createConversationRequestSchema,
  createOrderRequestSchema,
  customizationOptionSchema,
  deliveryEtaSchema,
  deliveryEtaUnavailableReasonSchema,
  dietaryTagSchema,
  dishContractSchema,
  dishCustomizationGroupSchema,
  dishVegTypeSchema,
  errorDetailSchema,
  evalTokenRequestSchema,
  evalTokenResponseSchema,
  healthResponseSchema,
  highValueApprovalRequestSchema,
  highValueApprovalResponseSchema,
  loginRequestSchema,
  mcpAddToCartInputSchema,
  mcpCancelOrderInputSchema,
  mcpGetMenuInputSchema,
  mcpPlaceOrderInputSchema,
  mcpPreviewOrderInputSchema,
  mcpSearchRestaurantsInputSchema,
  mcpToolErrorSchema,
  mcpToolNameSchema,
  mcpTrackOrderInputSchema,
  mcpViewCartInputSchema,
  menuDishResponseSchema,
  menuSummarySchema,
  orderConfirmationContractSchema,
  orderConfirmationStatusSchema,
  orderContractSchema,
  orderDeliveryAddressSnapshotSchema,
  orderListResponseSchema,
  orderParamsSchema,
  orderPreviewItemSchema,
  orderPreviewRequestSchema,
  orderPreviewResponseSchema,
  orderResponseItemSchema,
  orderResponseSchema,
  orderRestaurantSnapshotSchema,
  orderStatusActorSchema,
  orderStatusHistoryEntrySchema,
  orderStatusSchema,
  paginationMetaSchema,
  paginationQuerySchema,
  placeOrderRequestSchema,
  priceBreakdownSchema,
  rawDishSchema,
  rawRestaurantSchema,
  registerRequestSchema,
  restaurantDetailResponseSchema,
  restaurantDetailSchema,
  restaurantDiscoveryItemSchema,
  restaurantListQuerySchema,
  restaurantListResponseSchema,
  restaurantMenuQuerySchema,
  restaurantMenuResponseSchema,
  restaurantParamsSchema,
  restaurantSummarySchema,
  selectedCustomizationSchema,
  sendMessageRequestSchema,
  toolTraceEntrySchema,
  toolTraceSourceSchema,
  updateCartItemRequestSchema,
  userDietSchema,
  userProfileDetailsSchema,
  userProfileSchema,
} from '../schemas/index.js';
import type { LLM_PROVIDERS } from '../constants/index.js';

export type LlmProvider = (typeof LLM_PROVIDERS)[number];

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type PaginationMeta = z.infer<typeof paginationMetaSchema>;
export type ErrorDetail = z.infer<typeof errorDetailSchema>;
export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;
export type ApiSuccessResponse<T> = {
  success: true;
  data: T;
  timestamp: string;
};
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export type UserDiet = z.infer<typeof userDietSchema>;
export type DishVegType = z.infer<typeof dishVegTypeSchema>;
export type DietaryTag = z.infer<typeof dietaryTagSchema>;
export type Address = z.infer<typeof addressSchema>;
export type UserProfileDetails = z.infer<typeof userProfileDetailsSchema>;
export type UserProfile = z.infer<typeof userProfileSchema>;
export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type EvalTokenRequest = z.infer<typeof evalTokenRequestSchema>;
export type EvalTokenResponse = z.infer<typeof evalTokenResponseSchema>;
export type AuthResponse = z.infer<typeof authResponseSchema>;

export type RawRestaurant = z.infer<typeof rawRestaurantSchema>;
export type RawDish = z.infer<typeof rawDishSchema>;

export type Coordinates = z.infer<typeof coordinatesSchema>;
export type DeliveryEtaUnavailableReason = z.infer<typeof deliveryEtaUnavailableReasonSchema>;
export type DeliveryEta = z.infer<typeof deliveryEtaSchema>;
export type RestaurantListQuery = z.infer<typeof restaurantListQuerySchema>;
export type RestaurantParams = z.infer<typeof restaurantParamsSchema>;
export type RestaurantMenuQuery = z.infer<typeof restaurantMenuQuerySchema>;
export type MenuSummary = z.infer<typeof menuSummarySchema>;
export type AllergenInfoStatus = z.infer<typeof allergenInfoStatusSchema>;
export type MenuDishResponse = z.infer<typeof menuDishResponseSchema>;
export type RestaurantDiscoveryItem = z.infer<typeof restaurantDiscoveryItemSchema>;
export type RestaurantListResponse = z.infer<typeof restaurantListResponseSchema>;
export type RestaurantDetailResponse = z.infer<typeof restaurantDetailResponseSchema>;
export type RestaurantMenuResponse = z.infer<typeof restaurantMenuResponseSchema>;

export type CustomizationOption = z.infer<typeof customizationOptionSchema>;
export type DishCustomizationGroup = z.infer<typeof dishCustomizationGroupSchema>;
export type DishContract = z.infer<typeof dishContractSchema>;
export type RestaurantSummary = z.infer<typeof restaurantSummarySchema>;
export type RestaurantDetail = z.infer<typeof restaurantDetailSchema>;

export type AddCartItemRequest = z.infer<typeof addCartItemRequestSchema>;
export type UpdateCartItemRequest = z.infer<typeof updateCartItemRequestSchema>;
export type CartItemParams = z.infer<typeof cartItemParamsSchema>;
export type CartItemResponse = z.infer<typeof cartItemResponseSchema>;
export type CartResponse = z.infer<typeof cartResponseSchema>;
export type OrderPreviewRequest = z.infer<typeof orderPreviewRequestSchema>;
export type OrderDeliveryAddressSnapshot = z.infer<typeof orderDeliveryAddressSnapshotSchema>;
export type OrderRestaurantSnapshot = z.infer<typeof orderRestaurantSnapshotSchema>;
export type OrderPreviewItem = z.infer<typeof orderPreviewItemSchema>;
export type OrderPreviewResponse = z.infer<typeof orderPreviewResponseSchema>;
export type HighValueApprovalRequest = z.infer<typeof highValueApprovalRequestSchema>;
export type HighValueApprovalResponse = z.infer<typeof highValueApprovalResponseSchema>;
export type PlaceOrderRequest = z.infer<typeof placeOrderRequestSchema>;
export type OrderParams = z.infer<typeof orderParamsSchema>;
export type OrderResponseItem = z.infer<typeof orderResponseItemSchema>;
export type OrderResponse = z.infer<typeof orderResponseSchema>;
export type OrderListResponse = z.infer<typeof orderListResponseSchema>;
export type OrderStatus = z.infer<typeof orderStatusSchema>;
export type OrderStatusActor = z.infer<typeof orderStatusActorSchema>;
export type OrderStatusHistoryEntry = z.infer<typeof orderStatusHistoryEntrySchema>;
export type CancelOrderRequest = z.infer<typeof cancelOrderRequestSchema>;
export type OrderConfirmationStatus = z.infer<typeof orderConfirmationStatusSchema>;
export type SelectedCustomization = z.infer<typeof selectedCustomizationSchema>;
export type CartItemContract = z.infer<typeof cartItemContractSchema>;
export type PriceBreakdown = z.infer<typeof priceBreakdownSchema>;
export type CartContract = z.infer<typeof cartContractSchema>;
export type CreateOrderRequest = z.infer<typeof createOrderRequestSchema>;
export type OrderConfirmationContract = z.infer<typeof orderConfirmationContractSchema>;
export type OrderContract = z.infer<typeof orderContractSchema>;

export type CreateAddressRequest = z.infer<typeof createAddressRequestSchema>;
export type AddressListResponse = z.infer<typeof addressListResponseSchema>;
export type ConversationRole = z.infer<typeof conversationRoleSchema>;
export type ToolTraceSource = z.infer<typeof toolTraceSourceSchema>;
export type ToolTraceEntry = z.infer<typeof toolTraceEntrySchema>;
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;
export type ConversationMessage = z.infer<typeof conversationMessageSchema>;
export type ConversationDetail = z.infer<typeof conversationDetailSchema>;
export type ConversationListResponse = z.infer<typeof conversationListResponseSchema>;
export type CreateConversationRequest = z.infer<typeof createConversationRequestSchema>;
export type ConversationParams = z.infer<typeof conversationParamsSchema>;
export type SendMessageRequest = z.infer<typeof sendMessageRequestSchema>;
export type ConfirmConversationOrderRequest = z.infer<typeof confirmConversationOrderRequestSchema>;
export type BudgetCheckWarning = z.infer<typeof budgetCheckWarningSchema>;
export type AgentSseEvent = z.infer<typeof agentSseEventSchema>;

export type McpToolName = z.infer<typeof mcpToolNameSchema>;
export type McpToolError = z.infer<typeof mcpToolErrorSchema>;
export type McpToolResult<T> = { ok: true; data: T } | { ok: false; error: McpToolError };
export type McpSearchRestaurantsInput = z.infer<typeof mcpSearchRestaurantsInputSchema>;
export type McpGetMenuInput = z.infer<typeof mcpGetMenuInputSchema>;
export type McpAddToCartInput = z.infer<typeof mcpAddToCartInputSchema>;
export type McpViewCartInput = z.infer<typeof mcpViewCartInputSchema>;
export type McpPreviewOrderInput = z.infer<typeof mcpPreviewOrderInputSchema>;
export type McpPlaceOrderInput = z.infer<typeof mcpPlaceOrderInputSchema>;
export type McpTrackOrderInput = z.infer<typeof mcpTrackOrderInputSchema>;
export type McpCancelOrderInput = z.infer<typeof mcpCancelOrderInputSchema>;
