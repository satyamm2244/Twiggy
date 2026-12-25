import type {
  Address,
  AddressListResponse,
  AgentSseEvent,
  AuthResponse,
  CartResponse,
  ConfirmConversationOrderRequest,
  ConversationDetail,
  ConversationListResponse,
  ConversationSummary,
  CreateAddressRequest,
  EvalTokenRequest,
  EvalTokenResponse,
  HighValueApprovalResponse,
  LoginRequest,
  OrderListResponse,
  OrderPreviewResponse,
  OrderResponse,
  RegisterRequest,
  RestaurantListResponse,
  RestaurantMenuResponse,
  UserProfile,
} from '@twiggy-genie/shared';
import { getWebEnv } from './env';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

function getApiBaseUrl(): string {
  return getWebEnv().NEXT_PUBLIC_API_URL.replace(/\/$/, '');
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new ApiClientError(res.status, 'INVALID_RESPONSE', 'Server returned invalid JSON.');
    }
  }

  if (!res.ok) {
    const errObj = json.error as { code?: string; message?: string } | undefined;
    throw new ApiClientError(
      res.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? `Request failed (${res.status}).`,
    );
  }

  return json as T;
}

export const twiggyApi = {
  signup(input: RegisterRequest): Promise<AuthResponse> {
    return apiRequest('/api/auth/signup', { method: 'POST', body: input });
  },

  login(input: LoginRequest): Promise<AuthResponse> {
    return apiRequest('/api/auth/login', { method: 'POST', body: input });
  },

  createEvalToken(input: EvalTokenRequest): Promise<EvalTokenResponse> {
    return apiRequest('/api/eval/token', { method: 'POST', body: input });
  },

  getMe(token: string): Promise<UserProfile> {
    return apiRequest('/api/auth/me', { token });
  },

  listRestaurants(
    token: string,
    params: Record<string, string | number | boolean | undefined> = {},
  ): Promise<RestaurantListResponse> {
    const search = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') search.set(k, String(v));
    }
    const qs = search.toString();
    return apiRequest(`/api/restaurants${qs ? `?${qs}` : ''}`, { token });
  },

  getMenu(token: string, restaurantId: string): Promise<RestaurantMenuResponse> {
    return apiRequest(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`, { token });
  },

  listAddresses(token: string): Promise<AddressListResponse> {
    return apiRequest('/api/addresses', { token });
  },

  createAddress(token: string, input: CreateAddressRequest): Promise<Address> {
    return apiRequest('/api/addresses', { method: 'POST', token, body: input });
  },

  getCart(token: string): Promise<CartResponse> {
    return apiRequest('/api/cart', { token });
  },

  addCartItem(token: string, dishId: string, quantity = 1): Promise<CartResponse> {
    return apiRequest('/api/cart/items', { method: 'POST', token, body: { dishId, quantity } });
  },

  updateCartItem(token: string, itemId: string, quantity: number): Promise<CartResponse> {
    return apiRequest(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      token,
      body: { quantity },
    });
  },

  removeCartItem(token: string, itemId: string): Promise<CartResponse> {
    return apiRequest(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      token,
    });
  },

  clearCart(token: string): Promise<CartResponse> {
    return apiRequest('/api/cart', { method: 'DELETE', token });
  },

  previewOrder(
    token: string,
    input: { addressId?: string; deliveryInstructions?: string } = {},
  ): Promise<OrderPreviewResponse> {
    return apiRequest('/api/orders/preview', { method: 'POST', token, body: input });
  },

  approveHighValueOrder(token: string, confirmationId: string): Promise<HighValueApprovalResponse> {
    return apiRequest('/api/orders/high-value-approval', {
      method: 'POST',
      token,
      body: { confirmationId, confirmHighValue: true },
    });
  },

  placeOrder(
    token: string,
    input: {
      confirmationId: string;
      highValueApprovalToken?: string;
      addressId?: string;
      deliveryInstructions?: string;
    },
  ): Promise<OrderResponse> {
    return apiRequest('/api/orders', { method: 'POST', token, body: input });
  },

  listOrders(token: string): Promise<OrderListResponse> {
    return apiRequest('/api/orders', { token });
  },

  getOrder(token: string, orderId: string): Promise<OrderResponse> {
    return apiRequest(`/api/orders/${encodeURIComponent(orderId)}`, { token });
  },

  cancelOrder(token: string, orderId: string, reason?: string): Promise<OrderResponse> {
    return apiRequest(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      token,
      body: reason ? { reason } : {},
    });
  },

  listConversations(token: string): Promise<ConversationListResponse> {
    return apiRequest('/api/conversations', { token });
  },

  createConversation(token: string, title?: string): Promise<ConversationSummary> {
    return apiRequest('/api/conversations', {
      method: 'POST',
      token,
      body: title ? { title } : {},
    });
  },

  getConversation(token: string, conversationId: string): Promise<ConversationDetail> {
    return apiRequest(`/api/conversations/${encodeURIComponent(conversationId)}`, { token });
  },

  deleteConversation(token: string, conversationId: string): Promise<void> {
    return apiRequest(`/api/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE',
      token,
    });
  },

  confirmConversationOrder(
    token: string,
    conversationId: string,
    input: ConfirmConversationOrderRequest,
  ): Promise<OrderResponse> {
    return apiRequest(`/api/conversations/${encodeURIComponent(conversationId)}/confirm-order`, {
      method: 'POST',
      token,
      body: input,
    });
  },

  async streamConversationMessage(options: {
    token: string;
    conversationId: string;
    content: string;
    addressId?: string;
    signal?: AbortSignal;
    onEvent: (event: AgentSseEvent) => void;
  }): Promise<void> {
    const res = await fetch(
      `${getApiBaseUrl()}/api/conversations/${encodeURIComponent(options.conversationId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${options.token}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          content: options.content,
          ...(options.addressId ? { addressId: options.addressId } : {}),
        }),
        ...(options.signal ? { signal: options.signal } : {}),
      },
    );

    if (!res.ok) {
      const text = await res.text();
      let errMessage = `Failed to send message (${res.status}).`;
      let errCode = 'STREAM_FAILED';
      try {
        const json = JSON.parse(text) as { error?: { code?: string; message?: string } };
        errCode = json.error?.code ?? errCode;
        errMessage = json.error?.message ?? errMessage;
      } catch {
        // Keep generic message
      }
      throw new ApiClientError(res.status, errCode, errMessage);
    }

    if (!res.body) {
      throw new ApiClientError(500, 'EMPTY_STREAM', 'Server returned an empty event stream.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() ?? '';

      for (const chunk of chunks) {
        const dataLine = chunk.split('\n').find((line) => line.startsWith('data: '));
        if (!dataLine) continue;
        try {
          const event = JSON.parse(dataLine.slice(6)) as AgentSseEvent;
          options.onEvent(event);
        } catch {
          // Skip malformed SSE frame
        }
      }
    }
  },
};
