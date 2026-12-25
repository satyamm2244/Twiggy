'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Loader2,
  LogOut,
  MapPin,
  MessageSquare,
  MessageSquarePlus,
  Package,
  Send,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type {
  Address,
  BudgetCheckWarning,
  CartResponse,
  ConversationSummary,
  CreateAddressRequest,
  OrderPreviewResponse,
  OrderResponse,
  UserProfile,
} from '@twiggy-genie/shared';
import { OrderPreviewCard } from '@/components/chat/order-preview-card';
import { ToolTraceCard, type LiveToolActivity } from '@/components/chat/tool-trace-card';
import { RestaurantsPanel } from '@/components/discovery/restaurants-panel';
import { AddressesPanel } from '@/components/sidebar/addresses-panel';
import { CartPanel } from '@/components/sidebar/cart-panel';
import { OrdersPanel } from '@/components/sidebar/orders-panel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiClientError, twiggyApi } from '@/lib/api';
import { formatInr } from '@/lib/session';

type ChatMessageItem = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  activities: LiveToolActivity[];
  error?: string;
};

type MainView = 'chat' | 'restaurants';
type RightTab = 'cart' | 'orders' | 'addresses';

const STARTER_PROMPTS = [
  'Show me open restaurants in my city',
  'Suggest a light meal under ₹350',
  'Something nice',
  'Show what is currently in my cart',
];

export function GenieWorkspace({
  token,
  user,
  onLogout,
}: {
  token: string;
  user: UserProfile;
  onLogout: () => void;
}) {
  const [mainView, setMainView] = useState<MainView>('chat');
  const [historyOpen, setHistoryOpen] = useState(false);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [explicitBudget, setExplicitBudget] = useState<number | null>(null);
  const [activePreview, setActivePreview] = useState<{
    preview: OrderPreviewResponse;
    warnings: BudgetCheckWarning[];
    fromConversationId: string | null;
  } | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const [rightTab, setRightTab] = useState<RightTab>('cart');
  const [cart, setCart] = useState<CartResponse | null>(null);
  const [cartLoading, setCartLoading] = useState(true);
  const [cartError, setCartError] = useState<string | null>(null);

  const [orders, setOrders] = useState<OrderResponse[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const endOfMessagesRef = useRef<HTMLDivElement | null>(null);
  const rightPanelRef = useRef<HTMLElement | null>(null);

  const refreshCart = useCallback(async () => {
    try {
      setCartError(null);
      const data = await twiggyApi.getCart(token);
      setCart(data);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : 'Unable to load cart.');
    } finally {
      setCartLoading(false);
    }
  }, [token]);

  const refreshOrders = useCallback(async () => {
    try {
      setOrdersError(null);
      const data = await twiggyApi.listOrders(token);
      setOrders(data.items);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Unable to load orders.');
    } finally {
      setOrdersLoading(false);
    }
  }, [token]);

  const refreshAddresses = useCallback(async () => {
    try {
      const data = await twiggyApi.listAddresses(token);
      setAddresses(data.items);
      setSelectedAddressId((prev) => {
        if (prev && data.items.some((a) => a.id === prev)) return prev;
        return (data.items.find((a) => a.isDefault) ?? data.items[0])?.id ?? null;
      });
    } finally {
      setAddressesLoading(false);
    }
  }, [token]);

  const refreshConversations = useCallback(async () => {
    const data = await twiggyApi.listConversations(token);
    setConversations(data.items);
    return data.items;
  }, [token]);

  const loadConversation = useCallback(
    async (conversationId: string) => {
      setChatError(null);
      setActivePreview(null);
      try {
        const detail = await twiggyApi.getConversation(token, conversationId);
        setActiveConversationId(detail.id);
        setExplicitBudget(detail.explicitBudgetInr);
        setMessages(
          detail.messages.map((msg) => ({
            id: msg.id,
            role: msg.role,
            content: msg.content,
            activities: (msg.toolTraces ?? []).map((trace) => ({ status: 'done', trace })),
          })),
        );
        setMainView('chat');
        setHistoryOpen(false);
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'Unable to load conversation.');
      }
    },
    [token],
  );

  const handleNewConversation = useCallback(async () => {
    setChatError(null);
    setActivePreview(null);
    try {
      const created = await twiggyApi.createConversation(token);
      setConversations((prev) => [created, ...prev]);
      setActiveConversationId(created.id);
      setExplicitBudget(created.explicitBudgetInr);
      setMessages([]);
      setMainView('chat');
      setHistoryOpen(false);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to create conversation.');
    }
  }, [token]);

  useEffect(() => {
    void refreshCart();
    void refreshOrders();
    void refreshAddresses();
    void refreshConversations()
      .then((list) => {
        if (list[0]) {
          void loadConversation(list[0].id);
        }
      })
      .catch(() => {
        // Non-blocking initial load error
      });
  }, [loadConversation, refreshAddresses, refreshCart, refreshConversations, refreshOrders]);

  useEffect(() => {
    const hasActiveOrder = orders.some(
      (order) => order.status !== 'delivered' && order.status !== 'cancelled',
    );
    if (!hasActiveOrder) return;
    const interval = setInterval(() => {
      void refreshOrders();
    }, 4000);
    return () => clearInterval(interval);
  }, [orders, refreshOrders]);

  useEffect(() => {
    if (mainView === 'chat') {
      endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activePreview, mainView]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function ensureConversationId(): Promise<string> {
    if (activeConversationId) return activeConversationId;
    const created = await twiggyApi.createConversation(token);
    setConversations((prev) => [created, ...prev]);
    setActiveConversationId(created.id);
    return created.id;
  }

  async function sendPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    setMainView('chat');
    setChatError(null);
    setInputText('');
    setStreaming(true);

    let convId: string;
    try {
      convId = await ensureConversationId();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to start conversation.');
      setStreaming(false);
      return;
    }

    const tempUserId = `user-${Date.now()}`;
    const tempAssistantId = `assistant-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', content: trimmed, activities: [] },
      { id: tempAssistantId, role: 'assistant', content: '', activities: [] },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await twiggyApi.streamConversationMessage({
        token,
        conversationId: convId,
        content: trimmed,
        ...(selectedAddressId ? { addressId: selectedAddressId } : {}),
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === 'text_delta') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, content: m.content + event.delta } : m,
              ),
            );
          } else if (event.type === 'tool_call_start') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? {
                      ...m,
                      activities: [
                        ...m.activities,
                        {
                          status: 'running',
                          callId: event.callId,
                          toolName: event.toolName,
                          source: event.source,
                          args: event.args,
                        },
                      ],
                    }
                  : m,
              ),
            );
          } else if (event.type === 'tool_call_result') {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== tempAssistantId) return m;
                const next = [...m.activities];
                const idx = next.findIndex(
                  (a) => a.status === 'running' && a.callId === event.trace.callId,
                );
                if (idx >= 0) next[idx] = { status: 'done', trace: event.trace };
                else next.push({ status: 'done', trace: event.trace });
                return { ...m, activities: next };
              }),
            );
            void refreshCart();
            void refreshOrders();
            if (
              event.trace.ok &&
              (event.trace.toolName === 'add_to_cart' ||
                event.trace.toolName === 'rest_update_cart_item' ||
                event.trace.toolName === 'rest_remove_cart_item' ||
                event.trace.toolName === 'rest_clear_cart' ||
                event.trace.toolName === 'place_order')
            ) {
              setActivePreview(null);
            }
          } else if (event.type === 'order_preview') {
            setActivePreview({
              preview: event.preview,
              warnings: [],
              fromConversationId: convId,
            });
          } else if (event.type === 'budget_warning') {
            setActivePreview((prev) =>
              prev ? { ...prev, warnings: [...prev.warnings, event.warning] } : prev,
            );
          } else if (event.type === 'error') {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAssistantId ? { ...m, error: event.message } : m)),
            );
          }
        },
      });
      await refreshConversations();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to stream response from Genie.';
      setMessages((prev) => prev.map((m) => (m.id === tempAssistantId ? { ...m, error: msg } : m)));
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    void sendPrompt(inputText);
  }

  async function handleDeleteConversation(id: string) {
    setChatError(null);
    try {
      await twiggyApi.deleteConversation(token, id);
      const remaining = conversations.filter((c) => c.id !== id);
      setConversations(remaining);
      if (activeConversationId === id) {
        setActiveConversationId(null);
        setExplicitBudget(null);
        setMessages([]);
        setActivePreview(null);
        if (remaining[0]) void loadConversation(remaining[0].id);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to delete conversation.');
    }
  }

  async function handleDirectPreview() {
    setCartError(null);
    const activeAddress =
      addresses.find((a) => a.id === selectedAddressId) ??
      addresses.find((a) => a.isDefault) ??
      addresses[0];
    const preview = await twiggyApi.previewOrder(
      token,
      activeAddress ? { addressId: activeAddress.id } : {},
    );
    const warnings: BudgetCheckWarning[] = [];
    if (explicitBudget !== null && preview.pricing.totalInr > explicitBudget) {
      warnings.push({
        kind: 'explicit_budget_exceeded',
        budgetInr: explicitBudget,
        orderTotalInr: preview.pricing.totalInr,
        message: `Order total ${formatInr(preview.pricing.totalInr)} exceeds your explicit budget limit of ${formatInr(explicitBudget)}.`,
      });
    } else if (
      user.profile.defaultBudgetInr !== undefined &&
      preview.pricing.totalInr > user.profile.defaultBudgetInr
    ) {
      warnings.push({
        kind: 'profile_budget_exceeded',
        budgetInr: user.profile.defaultBudgetInr,
        orderTotalInr: preview.pricing.totalInr,
        message: `Order total ${formatInr(preview.pricing.totalInr)} is above your profile default budget of ${formatInr(user.profile.defaultBudgetInr)}.`,
      });
    }
    setActivePreview({ preview, warnings, fromConversationId: null });
    setMainView('chat');
  }

  async function handleApproveHighValue(confirmationId: string): Promise<string> {
    const res = await twiggyApi.approveHighValueOrder(token, confirmationId);
    return res.approvalToken;
  }

  async function handleConfirmOrder(confirmationId: string, highValueApprovalToken?: string) {
    try {
      if (activePreview?.fromConversationId) {
        await twiggyApi.confirmConversationOrder(token, activePreview.fromConversationId, {
          confirmationId,
          ...(highValueApprovalToken ? { highValueApprovalToken } : {}),
        });
      } else {
        await twiggyApi.placeOrder(token, {
          confirmationId,
          ...(highValueApprovalToken ? { highValueApprovalToken } : {}),
          ...(selectedAddressId ? { addressId: selectedAddressId } : {}),
        });
      }
      setActivePreview(null);
      await Promise.all([refreshCart(), refreshOrders()]);
      setRightTab('orders');
    } catch (err) {
      void refreshCart();
      throw err;
    }
  }

  async function handleCreateAddress(input: CreateAddressRequest) {
    const created = await twiggyApi.createAddress(token, input);
    await refreshAddresses();
    if (input.isDefault || !selectedAddressId) {
      setSelectedAddressId(created.id);
    }
  }

  const activeOrderCount = orders.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled',
  ).length;
  const defaultAddress =
    addresses.find((a) => a.id === selectedAddressId) ??
    addresses.find((a) => a.isDefault) ??
    addresses[0] ??
    null;

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-hidden lg:h-screen lg:overflow-hidden">
      {/* Top Neo-Brutalist Navigation Header */}
      <header className="shrink-0 border-b-2 border-ink bg-background px-3 py-2.5 sm:px-5 sm:py-3">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border-2 border-ink bg-peach neo-shadow-sm">
              <UtensilsCrossed className="h-4.5 w-4.5 text-ink" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold leading-none text-ink sm:text-xl">
                Twiggy Genie
              </h1>
              <p className="text-[11px] font-semibold text-muted-foreground">
                AI Food Ordering Concierge
              </p>
            </div>
          </div>

          {/* Primary Workspace View Toggle */}
          <nav
            aria-label="Workspace views"
            className="flex items-center gap-1.5 rounded-2xl border-2 border-ink bg-oat p-1"
          >
            <button
              type="button"
              onClick={() => setMainView('chat')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition-all ${
                mainView === 'chat'
                  ? 'border-2 border-ink bg-primary text-ink neo-shadow-sm'
                  : 'border-2 border-transparent text-ink/70 hover:text-ink'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> Genie Chat
            </button>
            <button
              type="button"
              onClick={() => setMainView('restaurants')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition-all ${
                mainView === 'restaurants'
                  ? 'border-2 border-ink bg-primary text-ink neo-shadow-sm'
                  : 'border-2 border-transparent text-ink/70 hover:text-ink'
              }`}
            >
              <Store className="h-3.5 w-3.5" /> Explore Menus
            </button>
          </nav>

          {/* Profile Pills & Sign Out */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="capitalize">
              {user.profile.diet}
            </Badge>
            {user.profile.city ? <Badge variant="blue">{user.profile.city}</Badge> : null}
            {user.profile.defaultBudgetInr ? (
              <Badge variant="outline" className="hidden sm:inline-flex">
                Pref {formatInr(user.profile.defaultBudgetInr)}
              </Badge>
            ) : null}
            {user.profile.allergens.length > 0 ? (
              <Badge variant="peach">No {user.profile.allergens.join(', ')}</Badge>
            ) : null}
            <Button type="button" variant="outline" size="sm" onClick={onLogout}>
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Spacious Two-Column Desktop Workspace / Single-Column Mobile */}
      <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-4 p-3 pb-24 sm:p-4 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_390px] lg:gap-5 lg:p-5 lg:pb-5">
        {/* Primary Column: Genie Chat OR Restaurant Discovery */}
        <section className="flex min-h-[520px] flex-col overflow-hidden rounded-[24px] border-2 border-ink bg-background neo-shadow lg:min-h-0">
          {mainView === 'restaurants' ? (
            <div className="flex-1 overflow-y-auto">
              <RestaurantsPanel
                token={token}
                defaultCity={user.profile.city}
                cart={cart}
                onAddToCart={async (dishId, qty) => {
                  const updated = await twiggyApi.addCartItem(token, dishId, qty);
                  setCart(updated);
                  setActivePreview(null);
                }}
                onUpdateCartQty={async (itemId, qty) => {
                  const updated = await twiggyApi.updateCartItem(token, itemId, qty);
                  setCart(updated);
                  setActivePreview(null);
                }}
                onRemoveCartItem={async (itemId) => {
                  const updated = await twiggyApi.removeCartItem(token, itemId);
                  setCart(updated);
                  setActivePreview(null);
                }}
              />
            </div>
          ) : (
            <>
              {/* Conversation Controls Bar */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-ink bg-cream px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setHistoryOpen((prev) => !prev)}
                    aria-expanded={historyOpen}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-ink bg-background px-3 py-1.5 text-xs font-extrabold text-ink neo-shadow-sm neo-press-sm"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Chats ({conversations.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleNewConversation()}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-ink bg-blue-soft px-3 py-1.5 text-xs font-extrabold text-ink neo-shadow-sm neo-press-sm"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" /> New chat
                  </button>
                </div>

                {explicitBudget !== null ? (
                  <Badge variant="peach" className="text-[11px]">
                    Hard budget cap: {formatInr(explicitBudget)}
                  </Badge>
                ) : (
                  <span className="hidden text-[11px] font-bold text-muted-foreground sm:inline">
                    MCP tools + human-approved checkout
                  </span>
                )}
              </div>

              {/* Expandable Conversation History Strip */}
              {historyOpen ? (
                <div className="animate-genie-pop shrink-0 border-b-2 border-ink bg-oat p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-ink">
                      Saved conversations
                    </span>
                    <button
                      type="button"
                      aria-label="Close conversation history"
                      onClick={() => setHistoryOpen(false)}
                      className="rounded-lg border-2 border-ink bg-background p-1 text-ink"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {conversations.length === 0 ? (
                    <p className="text-xs font-medium text-muted-foreground">No saved chats yet.</p>
                  ) : (
                    <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                      {conversations.map((conv) => (
                        <div
                          key={conv.id}
                          className={`inline-flex max-w-full items-center gap-1.5 rounded-xl border-2 border-ink px-2.5 py-1.5 text-xs font-bold neo-shadow-sm ${
                            activeConversationId === conv.id
                              ? 'bg-primary text-ink'
                              : 'bg-background text-ink'
                          }`}
                        >
                          <button
                            type="button"
                            className="max-w-[180px] truncate text-left"
                            onClick={() => void loadConversation(conv.id)}
                          >
                            {conv.title}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${conv.title}`}
                            onClick={() => void handleDeleteConversation(conv.id)}
                            className="rounded p-0.5 hover:bg-peach"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              {/* Scrollable Chat Messages */}
              <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
                {messages.length === 0 ? (
                  <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-6 text-center sm:py-10">
                    <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-ink bg-peach neo-shadow">
                      <Sparkles className="h-7 w-7 text-ink" />
                    </div>
                    <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-ink sm:text-4xl">
                      What are we craving today?
                    </h2>
                    <p className="mt-2 max-w-md text-sm font-medium text-muted-foreground">
                      Ask Genie in plain English. Every lookup, basket edit, and order preview runs
                      through real authenticated guardrails.
                    </p>
                    <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                      {STARTER_PROMPTS.map((prompt, idx) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void sendPrompt(prompt)}
                          className={`rounded-2xl border-2 border-ink px-4 py-2 text-xs font-extrabold text-ink neo-shadow-sm neo-press-sm ${
                            idx % 2 === 0 ? 'bg-peach-soft' : 'bg-blue-soft'
                          }`}
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`animate-genie-pop flex flex-col gap-2 ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    {msg.activities.length > 0 ? (
                      <div className="w-full max-w-2xl space-y-2">
                        {msg.activities.map((item) => (
                          <ToolTraceCard
                            key={item.status === 'running' ? item.callId : item.trace.callId}
                            item={item}
                          />
                        ))}
                      </div>
                    ) : null}

                    {msg.content || (msg.role === 'assistant' && streaming && !msg.error) ? (
                      <div
                        className={`max-w-[92%] whitespace-pre-wrap rounded-[20px] border-2 border-ink px-4 py-3 text-sm font-medium leading-relaxed text-ink neo-shadow-sm sm:max-w-2xl ${
                          msg.role === 'user'
                            ? 'rounded-br-md bg-peach'
                            : 'rounded-bl-md bg-blue-soft'
                        }`}
                      >
                        <div className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-ink/65">
                          {msg.role === 'user' ? 'You' : 'Genie'}
                        </div>
                        {msg.content || (
                          <span className="inline-flex items-center gap-2 text-xs font-bold text-ink">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
                          </span>
                        )}
                      </div>
                    ) : null}

                    {msg.error ? (
                      <div
                        role="alert"
                        className="flex max-w-2xl items-start gap-2 rounded-2xl border-2 border-ink bg-peach px-4 py-3 text-xs font-bold text-ink neo-shadow-sm"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{msg.error}</span>
                      </div>
                    ) : null}
                  </div>
                ))}

                {activePreview ? (
                  <div className="max-w-2xl">
                    <OrderPreviewCard
                      preview={activePreview.preview}
                      warnings={activePreview.warnings}
                      onApproveHighValue={handleApproveHighValue}
                      onConfirmOrder={handleConfirmOrder}
                      disabled={streaming}
                    />
                  </div>
                ) : null}

                {chatError ? (
                  <div
                    role="alert"
                    className="rounded-2xl border-2 border-ink bg-peach px-4 py-3 text-xs font-bold text-ink"
                  >
                    {chatError}
                  </div>
                ) : null}

                <div ref={endOfMessagesRef} />
              </div>

              {/* Chat Composer */}
              <form
                onSubmit={handleFormSubmit}
                className="flex shrink-0 items-center gap-2.5 border-t-2 border-ink bg-cream p-3 sm:p-4"
              >
                <Input
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Ask Genie (e.g., 'Find veg dosa under ₹350')"
                  aria-label="Message Genie"
                  disabled={streaming}
                  className="h-11 flex-1"
                />
                <Button
                  type="submit"
                  size="lg"
                  className="h-11 px-4 sm:px-5"
                  disabled={streaming || !inputText.trim()}
                >
                  {streaming ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">Send</span>
                </Button>
              </form>
            </>
          )}
        </section>

        {/* Persistent Secondary Column: Basket / Orders / Addresses */}
        <aside
          ref={rightPanelRef}
          className="flex flex-col overflow-hidden rounded-[24px] border-2 border-ink bg-background neo-shadow lg:min-h-0"
        >
          <div
            role="tablist"
            aria-label="Basket, orders, and addresses"
            className="grid shrink-0 grid-cols-3 gap-1.5 border-b-2 border-ink bg-oat p-1.5"
          >
            <button
              role="tab"
              type="button"
              aria-selected={rightTab === 'cart'}
              onClick={() => setRightTab('cart')}
              className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-extrabold transition-all ${
                rightTab === 'cart'
                  ? 'border-2 border-ink bg-primary text-ink neo-shadow-sm'
                  : 'border-2 border-transparent text-ink/70 hover:text-ink'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Basket ({cart?.itemCount ?? 0})
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={rightTab === 'orders'}
              onClick={() => setRightTab('orders')}
              className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-extrabold transition-all ${
                rightTab === 'orders'
                  ? 'border-2 border-ink bg-primary text-ink neo-shadow-sm'
                  : 'border-2 border-transparent text-ink/70 hover:text-ink'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              Orders{activeOrderCount > 0 ? ` (${activeOrderCount})` : ''}
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={rightTab === 'addresses'}
              onClick={() => setRightTab('addresses')}
              className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-extrabold transition-all ${
                rightTab === 'addresses'
                  ? 'border-2 border-ink bg-primary text-ink neo-shadow-sm'
                  : 'border-2 border-transparent text-ink/70 hover:text-ink'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              Address
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {rightTab === 'cart' ? (
              <CartPanel
                cart={cart}
                loading={cartLoading}
                error={cartError}
                deliveryAddress={defaultAddress}
                onEditAddress={() => setRightTab('addresses')}
                onBrowseMenus={() => setMainView('restaurants')}
                onUpdateQty={async (itemId, qty) => {
                  const updated = await twiggyApi.updateCartItem(token, itemId, qty);
                  setCart(updated);
                  setActivePreview(null);
                }}
                onRemoveItem={async (itemId) => {
                  const updated = await twiggyApi.removeCartItem(token, itemId);
                  setCart(updated);
                  setActivePreview(null);
                }}
                onClearCart={async () => {
                  const updated = await twiggyApi.clearCart(token);
                  setCart(updated);
                  setActivePreview(null);
                }}
                onPreviewOrder={handleDirectPreview}
              />
            ) : rightTab === 'orders' ? (
              <OrdersPanel
                orders={orders}
                loading={ordersLoading}
                error={ordersError}
                onCancelOrder={async (orderId) => {
                  await twiggyApi.cancelOrder(token, orderId, 'Cancelled from web UI');
                  await refreshOrders();
                }}
              />
            ) : (
              <AddressesPanel
                addresses={addresses}
                loading={addressesLoading}
                defaultCity={user.profile.city}
                selectedAddressId={defaultAddress?.id ?? null}
                onSelectAddress={(addressId) => {
                  setSelectedAddressId(addressId);
                  setActivePreview(null);
                }}
                onCreateAddress={handleCreateAddress}
              />
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Sticky Bottom Action Bar (~390px viewports) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-background px-3 py-2.5 lg:hidden">
        <button
          type="button"
          onClick={() => {
            setRightTab('cart');
            rightPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          className="flex w-full items-center justify-between rounded-2xl border-2 border-ink bg-primary px-4 py-2.5 text-sm font-extrabold text-ink neo-shadow-sm"
        >
          <span className="inline-flex items-center gap-2">
            <ShoppingBag className="h-4 w-4" />
            Your basket ({cart?.itemCount ?? 0})
          </span>
          <span>{cart ? formatInr(cart.pricing.subtotalInr) : '₹0.00'}</span>
        </button>
      </div>
    </div>
  );
}
