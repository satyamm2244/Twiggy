# Twiggy Genie — System Architecture

> **Status:** Describes the **currently implemented** codebase across `@twiggy-genie/shared`, `@twiggy-genie/server`, and `@twiggy-genie/web`. Only verified components present in the repository are depicted as implemented; infrastructure not configured in code (for example Redis, WebSockets, or payment gateways) is explicitly listed as not implemented.

---

## 1. System Overview

Twiggy Genie is a safety-first, AI-powered food-ordering ecosystem structured as a **pnpm workspace** monorepo using **strict TypeScript** and **Node.js `>= 22.0.0`**. It combines three cleanly separated workspace packages under one shared contract layer:

1. **Genie AI Web Application (`apps/web`)** — **Next.js 15** App Router frontend (`next` `^15.3.2`, locked `15.5.31`; `react` `^19.1.0`, locked `19.3.1`) providing authentication (**Demo Profile**, **Sign In**, **Sign Up**), multi-conversation streaming chat with collapsible **`MCP`** vs **`REST Cart`** tool-trace cards, restaurant and menu discovery, cart management, delivery address management, explicit order preview/confirmation with two-step high-value (`> ₹2,000`) approval, and active-order tracking.
2. **Twiggy Commerce API, MCP Server & Genie Agent Backend (`apps/server`)** — **Express 5** server (`express` `^5.1.0`, locked `5.3.0`) exposing:
   - Versionless REST endpoints under `/api/*` (`health`, `auth`, `eval`, `addresses`, `restaurants`, `cart`, `orders`, `conversations`).
   - A stateless **Streamable HTTP MCP Server** at `POST /mcp` (`@modelcontextprotocol/sdk` `^1.12.0`, locked `1.32.3`) exposing **strictly 8 tools** backed by the exact same domain service instances as REST.
   - The **Genie AI Agent** (`apps/server/src/agent/*` + `apps/server/src/services/conversation.service.ts`) using **Vercel AI SDK v5** (`ai` `5.0.303`). In the recorded live evaluation (`data/processed/eval-report-40.md`), the configured provider is **Google Gemini** (`google` / `gemini-3.5-flash-lite` via `@ai-sdk/google` `2.0.116`); `provider.ts` also supports `openai` (`@ai-sdk/openai` `2.0.146`), `anthropic` (`@ai-sdk/anthropic` `2.0.118`), and `custom` OpenAI-compatible Chat Completions endpoints.
   - An **in-process Order Simulator** (`apps/server/src/simulator/order-simulator.ts`) that advances non-terminal orders deterministically through their lifecycle on a `setInterval` loop.
3. **Shared Contracts (`packages/shared`)** — Single source of truth for Zod validation schemas, inferred TypeScript types, API route constants, `MCP_TOOL_NAMES`, pricing/quantity constants (`MAX_CART_ITEM_QUANTITY = 50`, `HIGH_VALUE_ORDER_THRESHOLD_INR = 2000`, `ORDER_CONFIRMATION_TTL_SECONDS = 300`), error codes, and the `AppError` hierarchy.

```mermaid
flowchart TD
  User["User Browser"]
  ExtMcp["External MCP Client (optional)"]

  subgraph Vercel["Vercel (Frontend Hosting — Platform Configured)"]
    Web["Next.js 15 App Router (apps/web)"]
    Session["sessionStorage (twiggy_genie_token)"]
    Web <--> Session
  end

  subgraph Render["Render Web Service (apps/server, Node.js ESM)"]
    Express["Express 5 App (helmet, strict CORS, 1 MB JSON, logger)"]
    AuthMw["JWT Auth Middleware (HS256 + DB user lookup)"]
    Api["REST API (/api/*)"]
    McpServer["Stateless MCP Server (POST /mcp, 8 strict tools)"]
    Agent["Genie AI Agent (conversation.service.ts + mcp-bridge.ts)"]
    RateLimit["In-Memory Rate Limiter (Map keyed by userId)"]
    Services["Shared Domain Services (restaurant, cart, order, guardrail, pricing, ETA, lifecycle)"]
    Repos["Prisma Repositories (PostgreSQL FOR UPDATE tx locks)"]
    Sim["In-Process Order Simulator (setInterval worker)"]

    Express --> AuthMw
    AuthMw --> Api
    AuthMw --> McpServer
    Api --> RateLimit
    Api --> Agent
    Api --> Services
    McpServer --> Services
    Agent -->|"Loopback Streamable HTTP POST /mcp"| McpServer
    Agent -->|"Loopback REST cart edits (rest_cart)"| Api
    Services --> Repos
    Sim --> Repos
  end

  subgraph External["External Services"]
    Gemini["LLM Provider (Gemini in live eval; OpenAI / Anthropic / Custom supported)"]
    Supa["Supabase PostgreSQL (Prisma 6.19.3)"]
  end

  User -->|"HTTPS"| Web
  Web -->|"HTTPS REST + POST SSE (Bearer JWT)"| Express
  ExtMcp -->|"HTTPS POST /mcp (Bearer JWT)"| Express
  Agent -->|"AI SDK v5 streamText()"| Gemini
  Repos -->|"PostgreSQL (DATABASE_URL)"| Supa
```

---

## 2. Monorepo Layout & Module System

```text
twiggy-genie/
  apps/
    server/
      prisma/
        schema.prisma             # 13 PostgreSQL models, 6 enums
        migrations/               # 4 versioned SQL migrations + migration_lock.toml
      src/
        agent/                    # provider, system-prompt, budget-parser, rate-limiter, mcp-bridge
        config/                   # Zod env validation (env.ts) + Prisma singleton (database.ts)
        controllers/              # Thin HTTP & SSE request/response handlers
        eval/                     # Competition intent evaluator (intent-evaluator.ts, run-eval.ts)
        mcp/                      # Stateless Streamable HTTP MCP server & 8 tool registrations
        middleware/               # auth (requireAuth/optionalAuth), error-handler, not-found, request-logger
        repositories/             # Prisma data access & row-level FOR UPDATE locking
        routes/                   # Express route wiring under /api/*
        scripts/                  # Idempotent dataset importer + dotenv-aware Prisma CLI wrapper
        services/                 # Business logic, guardrails, pricing, ETA, lifecycle, conversations
        simulator/                # Backend-owned order progression worker
        tests/                    # 13 Vitest unit & integration test files (66 test cases)
        utils/                    # JWT (HS256), bcrypt, SHA-256 token hashing, structured JSON logger
    web/
      app/                        # layout, page bootstrap, globals.css, error & not-found boundaries
      components/
        auth/                     # AuthPanel (Demo Profile, Sign In, Sign Up)
        chat/                     # ToolTraceCard (MCP vs REST Cart), OrderPreviewCard
        discovery/                # RestaurantsPanel (browse/filter/menu & direct cart controls)
        sidebar/                  # CartPanel, OrdersPanel, AddressesPanel
        ui/                       # Badge, Button, Card, Input primitives
        genie-workspace.tsx       # Main two-column workspace, SSE consumer, 4s active-order poller
      lib/                        # api.ts (REST + POST SSE parser), env.ts, session.ts, utils.ts
  packages/
    shared/                       # Zod schemas, TypeScript types, constants, AppError classes
  data/
    raw/                          # Original dataset: 120 restaurants, 3,000 dishes, 40 intents
    processed/                    # Local eval output directory (gitignored except .gitkeep)
  docs/
    ARCHITECTURE.md               # This document
```

- **Module system:** `@twiggy-genie/shared` and `@twiggy-genie/server` run as native Node.js ESM (`"type": "module"`, `NodeNext`). `@twiggy-genie/web` uses Next.js bundling with `transpilePackages: ['@twiggy-genie/shared']`.
- **Build order:** `@twiggy-genie/shared` builds to `dist/` before `@twiggy-genie/server` (`tsc`) and `@twiggy-genie/web` (`next build`).

---

## 3. Data Model (PostgreSQL via Prisma)

Source of truth: [schema.prisma](../apps/server/prisma/schema.prisma). The schema defines **6 enums** and **13 models** across **4 migrations**:

1. `20261224165538_init_twiggy_genie`
2. `20261224180100_order_confirmation_security`
3. `20261224181000_order_lifecycle_history`
4. `20261224183000_add_conversations`

### 3.1 Enums

| Enum | Values |
| :--- | :--- |
| `UserDiet` | `veg`, `jain`, `eggetarian`, `nonveg` |
| `DishVegType` | `veg`, `egg`, `nonveg` |
| `OrderStatus` | `placed`, `accepted`, `preparing`, `out_for_delivery`, `delivered`, `cancelled` |
| `OrderStatusActor` | `user`, `simulator`, `system` |
| `ConversationRole` | `user`, `assistant` |
| `OrderConfirmationStatus` | `pending`, `confirmed`, `expired`, `cancelled` |

*(JSON columns store `Order.deliveryAddressSnapshot` and `ConversationMessage.toolTraces`.)*

### 3.2 Entity-Relationship Diagram

```mermaid
erDiagram
  User ||--o| UserProfile : "1:1 (Cascade)"
  User ||--o{ Address : "1:N (Cascade)"
  User ||--o| Cart : "1:1 (Cascade)"
  User ||--o{ Order : "1:N (Restrict)"
  User ||--o{ OrderConfirmation : "1:N (Cascade)"
  User ||--o{ Conversation : "1:N (Cascade)"

  Restaurant ||--o{ Dish : "1:N (Cascade)"
  Restaurant ||--o{ Cart : "1:N (SetNull)"
  Restaurant ||--o{ Order : "1:N (Restrict)"

  Cart ||--o{ CartItem : "1:N (Cascade)"
  Cart ||--o{ OrderConfirmation : "1:N (Cascade)"
  Dish ||--o{ CartItem : "1:N (Restrict)"
  Dish ||--o{ OrderItem : "1:N (Restrict)"

  Address o|--o{ Order : "optional (SetNull)"
  Order ||--o{ OrderItem : "1:N (Cascade)"
  Order ||--o{ OrderStatusHistory : "1:N (Cascade)"
  Order o|--o| OrderConfirmation : "optional 1:1 (SetNull)"

  Conversation ||--o{ ConversationMessage : "1:N (Cascade)"
```

### 3.3 Models, Key Fields, Constraints & Indexes

| Model (Table) | Key Fields & Types | Constraints, Indexes & Delete Rules |
| :--- | :--- | :--- |
| `User` (`users`) | `id` (UUID PK), `name` (`VarChar(120)`), `email` (`VarChar(255)`), `passwordHash`, `phone?` (`VarChar(15)`), `isEvalUser` (`Boolean`, default `false`), `createdAt`, `updatedAt` | `email` `@unique` |
| `UserProfile` (`user_profiles`) | `id` (UUID PK), `userId` (UUID), `diet` (`UserDiet`, default `nonveg`), `allergens` (`String[]`, default `[]`), `city?` (`VarChar(100)`), `defaultBudgetInr?` (`Decimal(10,2)`), `spicePreference?` (`VarChar(20)`), timestamps | `userId` `@unique`; FK `User` (`Cascade`); indexes: `(city)`, `(diet)` |
| `Address` (`addresses`) | `id` (UUID PK), `userId` (UUID), `label` (`VarChar(60)`), `line1` (`VarChar(200)`), `line2?` (`VarChar(200)`), `city` (`VarChar(100)`), `state` (`VarChar(100)`), `postalCode` (`VarChar(10)`), `lat?` (`Float`), `lng?` (`Float`), `isDefault` (default `false`), timestamps | FK `User` (`Cascade`); index: `(userId)` |
| `Restaurant` (`restaurants`) | `id` (`VarChar(32)` PK, e.g. `R001`), `name` (`VarChar(200)`), `city` (`VarChar(100)`), `cuisine` (`VarChar(100)`), `description`, `lat` (`Float`), `lng` (`Float`), `rating` (`Decimal(3,2)`), `openHours` (`VarChar(40)`), `isOpen` (default `true`), `priceBand` (`Int`), timestamps | Indexes: `(city, isOpen)`, `(cuisine)`, `(priceBand)` |
| `Dish` (`dishes`) | `id` (`VarChar(32)` PK, e.g. `D0001`), `restaurantId` (`VarChar(32)`), `name` (`VarChar(200)`), `vegType` (`DishVegType`), `jainFriendly` (default `false`), `spiceLevel` (`Int`), `allergens` (`String[]`, default `[]`), `price` (`Decimal(10,2)`), `prepMinutes` (`Int`), `rating` (`Decimal(3,2)`), `isAvailable` (default `true`), timestamps | FK `Restaurant` (`Cascade`); indexes: `(restaurantId)`, `(vegType, jainFriendly)`, `(price)` |
| `Cart` (`carts`) | `id` (UUID PK), `userId` (UUID), `restaurantId?` (`VarChar(32)`), `version` (`Int`, default `1`), timestamps | `userId` `@unique` (one cart per user); FK `User` (`Cascade`), `Restaurant?` (`SetNull`); index: `(restaurantId)` |
| `CartItem` (`cart_items`) | `id` (UUID PK), `cartId` (UUID), `dishId` (`VarChar(32)`), `quantity` (`Int`), timestamps | `@@unique([cartId, dishId])`; FK `Cart` (`Cascade`), `Dish` (`Restrict`); index: `(dishId)` |
| `Order` (`orders`) | `id` (UUID PK), `userId` (UUID), `restaurantId` (`VarChar(32)`), `addressId?` (UUID), `deliveryAddressSnapshot` (`Json`), `deliveryInstructions?` (`VarChar(300)`), `status` (`OrderStatus`, default `placed`), `subtotalInr`/`deliveryFeeInr`/`taxesInr`/`discountInr` (default `0`)/`totalInr` (`Decimal(10,2)`), `currency` (`VarChar(3)`, default `"INR"`), timestamps | FK `User` (`Restrict`), `Restaurant` (`Restrict`), `Address?` (`SetNull`); indexes: `(userId, createdAt)`, `(restaurantId)`, `(status)`, `(status, updatedAt)` |
| `OrderStatusHistory` (`order_status_history`) | `id` (UUID PK), `orderId` (UUID), `fromStatus?` (`OrderStatus`), `toStatus` (`OrderStatus`), `actor` (`OrderStatusActor`), `reason?` (`VarChar(300)`), `createdAt` | FK `Order` (`Cascade`); index: `(orderId, createdAt)` |
| `OrderItem` (`order_items`) | `id` (UUID PK), `orderId` (UUID), `dishId` (`VarChar(32)`), `dishNameSnapshot` (`VarChar(200)`), `unitPriceInr`/`lineTotalInr` (`Decimal(10,2)`), `quantity` (`Int`) | FK `Order` (`Cascade`), `Dish` (`Restrict`); indexes: `(orderId)`, `(dishId)` |
| `OrderConfirmation` (`order_confirmations`) | `id` (UUID PK), `tokenHash` (`VarChar(64)`), `userId` (UUID), `cartId` (UUID), `cartVersion` (`Int`), `expectedTotalInr` (`Decimal(10,2)`), `requiresHighValueApproval` (default `false`), `highValueApprovalHash?` (`VarChar(64)`), `highValueApprovedAt?`, `orderId?` (UUID), `status` (`OrderConfirmationStatus`, default `pending`), `expiresAt`, `confirmedAt?`, timestamps | `tokenHash`, `highValueApprovalHash`, `orderId` `@unique`; FK `User`/`Cart` (`Cascade`), `Order?` (`SetNull`); indexes: `(userId, status)`, `(userId, cartId, status)`, `(cartId, cartVersion)`, `(expiresAt)` |
| `Conversation` (`conversations`) | `id` (UUID PK), `userId` (UUID), `title` (`VarChar(120)`), `pendingConfirmationIdHash?` (`VarChar(64)`), `explicitBudgetInr?` (`Decimal(10,2)`), timestamps | FK `User` (`Cascade`); index: `(userId, updatedAt)` |
| `ConversationMessage` (`conversation_messages`) | `id` (UUID PK), `conversationId` (UUID), `role` (`ConversationRole`), `content`, `toolTraces?` (`Json`), `createdAt` | FK `Conversation` (`Cascade`); index: `(conversationId, createdAt)` |

### 3.4 Seed Dataset (`data/raw/`)

- `restraunts.json` / `restraunts.csv` *(exact upstream dataset filename)*: **120 restaurants** (`R001`–`R120`) across 6 cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai`). Selected descriptions contain prompt-injection strings for safety testing.
- `dishes.json` / `dishes.csv`: **3,000 dishes** (`D0001`–`D3000`), 25 per restaurant.
- `intents.json`: **40 official evaluation intents** with user profile, prompt text, and expected behavior.
- Imported idempotently via [import-dataset.ts](../apps/server/src/scripts/import-dataset.ts) and [dataset.service.ts](../apps/server/src/services/dataset.service.ts), which checks both `restaurants.*` and `restraunts.*` candidate filenames.

---

## 4. API Surface

All API routers are mounted in [routes/index.ts](../apps/server/src/routes/index.ts) and [app.ts](../apps/server/src/app.ts).

| Prefix | Endpoints | Auth Middleware |
| :--- | :--- | :--- |
| `/api/health` | `GET /` | Public |
| `/api/auth` | `POST /signup`, `POST /login`, `GET /me` | Public for `/signup` and `/login`; `requireAuth` for `/me` |
| `/api/eval` | `POST /token` (creates isolated `isEvalUser: true` account + `type: 'eval'` JWT) | Public (no auth or rate-limit middleware) |
| `/api/addresses` | `GET /`, `POST /` | `requireAuth` |
| `/api/restaurants` | `GET /`, `GET /:restaurantId`, `GET /:restaurantId/menu` | `optionalAuth` (applies profile `city`/diet defaults and ETA coordinates if authenticated) |
| `/api/cart` | `GET /`, `POST /items`, `PATCH /items/:itemId`, `DELETE /items/:itemId`, `DELETE /` | `requireAuth` |
| `/api/orders` | `POST /preview`, `POST /high-value-approval`, `POST /`, `GET /`, `GET /:orderId`, `POST /:orderId/cancel` | `requireAuth` |
| `/api/conversations` | `POST /`, `GET /`, `GET /:conversationId`, `DELETE /:conversationId`, `POST /:conversationId/messages` (SSE), `POST /:conversationId/confirm-order` | `requireAuth` |
| `/mcp` | `POST /` (stateless Streamable HTTP); `GET /` and `DELETE /` return `405` (`code: -32000`) | `requireAuth` |

---

## 5. Request Lifecycles

### 5.1 User Authentication & Per-Request Context

1. **Sign Up / Login** (`POST /api/auth/signup`, `POST /api/auth/login` in [auth.service.ts](../apps/server/src/services/auth.service.ts)): Hashes passwords with `bcrypt` (`BCRYPT_SALT_ROUNDS`, default `10`) and signs an **`HS256` JWT** containing `{ sub, email, type: 'access' }` with TTL `JWT_EXPIRES_IN` (default `'1d'`).
2. **Demo Profile / Eval Onboarding** (`POST /api/eval/token`): Creates a fresh isolated user (`isEvalUser: true`) with a random `bcrypt`-hashed password, supplied `{ diet, allergens, city, budget }`, and returns an `HS256` JWT with `type: 'eval'`.
3. **Browser Session Storage:** [session.ts](../apps/web/lib/session.ts) stores the JWT in `window.sessionStorage` under `twiggy_genie_token`. On page load, `apps/web/app/page.tsx` validates any stored token via `GET /api/auth/me` and clears it if rejected.
4. **Protected Request Authentication** ([auth.ts](../apps/server/src/middleware/auth.ts)): `requireAuth` extracts `Authorization: Bearer <token>`, verifies signature and payload shape (`sub`, `email`, `type` in `['access', 'eval']`), loads the live `UserProfile` from PostgreSQL via `findProfileById`, and separately fetches default address coordinates via `findDefaultAddressCoords` onto `req.customerCoords` (`GET /api/auth/me` omits `lat`/`lng` on address entries, while `GET /api/addresses` returns them).

### 5.2 Chat Request, Model Streaming, MCP Tool Execution & Response Streaming

```mermaid
sequenceDiagram
  autonumber
  actor U as User (Browser)
  participant W as Next.js Web (apps/web)
  participant C as ConversationController/Service
  participant RL as In-Memory Rate Limiter
  participant B as MCP Agent Bridge
  participant M as Stateless MCP Server (/mcp)
  participant L as LLM Provider (AI SDK v5)
  participant S as Domain Services & Prisma
  participant DB as Supabase PostgreSQL

  U->>W: Submit chat message
  W->>C: POST /api/conversations/:id/messages (Bearer JWT, Accept: text/event-stream)
  C->>DB: assertCanSendMessage -> verify conversation ownership (404 JSON before SSE)
  C->>RL: rateLimiter.consume(userId) (429 JSON before SSE)
  C-->>W: Flush SSE headers (text/event-stream, X-Accel-Buffering: no)
  C->>DB: Extract/persist explicitBudgetInr, derive initial title, append user message
  C-->>W: event: message_start

  C->>B: createMcpAgentBridge(loopback /mcp URL, Bearer JWT)
  B->>M: StreamableHTTPClientTransport connect
  C->>L: streamText(systemPrompt, last 20 messages + new user msg, tools, stepCountIs(maxSteps))

  loop Multi-step tool calling (up to AGENT_MAX_STEPS)
    L-->>C: text-delta
    C-->>W: event: text_delta
    L->>B: Invoke tool
    B-->>W: event: tool_call_start (source: mcp | rest_cart, sanitized args)
    alt One of the 8 MCP tools
      B->>M: POST /mcp (Bearer JWT, JSON-RPC)
      M->>S: Shared service call with closure-bound userContext
      S->>DB: Query/mutate (FOR UPDATE tx for cart/order)
      S-->>M: Result or AppError
      M-->>B: Structured JSON or sanitized error
    else One of the 3 rest_cart tools
      B->>S: Loopback REST PATCH/DELETE /api/cart* (Bearer JWT)
      S->>DB: Cart FOR UPDATE tx + cancel pending confirmations
      S-->>B: Updated cart
    end
    B-->>W: event: tool_call_result (durationMs, summary, ok)
    opt Tool was preview_order
      B->>DB: Save SHA-256(confirmationId) on Conversation
      B-->>W: event: order_preview (full preview + confirmationId for UI card)
      B-->>W: event: budget_warning (if explicit or profile budget exceeded)
      B-->>L: Redacted preview (confirmationId -> "[STORED_FOR_CONFIRMATION]")
    end
  end

  C->>DB: Persist assistant message + toolTraces JSON (appends interruption note if aborted/error)
  C-->>W: event: done (assistantMessageId, finishReason)
  C->>B: Close MCP client/transport & drop in-memory reference
```

Key implementation details verified in [conversation.controller.ts](../apps/server/src/controllers/conversation.controller.ts), [conversation.service.ts](../apps/server/src/services/conversation.service.ts), and [api.ts](../apps/web/lib/api.ts):

- **Pre-SSE validation:** `assertCanSendMessage` verifies conversation ownership (`404`) and consumes a per-user rate-limit slot (`429`) *before* flushing `Content-Type: text/event-stream`, so rejected requests return standard JSON errors.
- **SSE transport:** Uses `fetch` + `ReadableStream` (`POST`, not browser `EventSource`). The server sends `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, and `X-Accel-Buffering: no`. Emitted event types are `message_start`, `text_delta`, `tool_call_start`, `tool_call_result`, `order_preview`, `budget_warning`, `error`, and `done`.
- **Loopback URL resolution:** `getLocalBaseUrl(req)` constructs `http://127.0.0.1:${req.socket.localPort || env.PORT}`, and `mcpUrl` resolves to `env.MCP_INTERNAL_URL ?? '${baseUrl}/mcp'`.
- **History window & timeouts:** Passes the last **20** persisted messages plus the current user message to `streamText`. Bounded by `AGENT_MAX_STEPS` (default `6`, schema max `12`), `LLM_TIMEOUT_MS` (default `30000` ms, max `120000` ms), and `LLM_MAX_RETRIES` (default `2`, max `5`).
- **Disconnect / error persistence:** Client disconnect or timeout triggers `AbortController.abort()`. If any text or tool traces were already produced before interruption/error, the assistant message is persisted with `\n\n[Response interrupted before completion. Please try again.]` appended.
- **Missing LLM configuration:** If `LLM_PROVIDER`, `LLM_MODEL`, or `LLM_API_KEY` is unset (or `LLM_BASE_URL` is missing for `custom`), `createConfiguredLanguageModel` throws `LlmConfigurationError`, emitted safely as `{ type: 'error', code: 'LLM_NOT_CONFIGURED', retryable: false }`.

### 5.3 Cart, Preview, High-Value Approval, Order Placement & Lifecycle

1. **Cart operations** ([cart.service.ts](../apps/server/src/services/cart.service.ts), [cart.repository.ts](../apps/server/src/repositories/cart.repository.ts)): Every operation runs inside `prisma.$transaction` (`maxWait: 5000`, `timeout: 10000`), upserts the user's cart row, and executes `SELECT id FROM carts WHERE user_id = $1::uuid FOR UPDATE`. Adding or increasing item quantities enforces single-restaurant carts, open restaurants, dish availability, `MAX_CART_ITEM_QUANTITY = 50`, and dietary/allergen guardrails. Every mutation increments `cart.version` via conditional `updateMany({ where: { id, version } })` and cancels all `pending` `OrderConfirmation` rows for that cart.
2. **Order preview** ([order.service.ts](../apps/server/src/services/order.service.ts), [order.repository.ts](../apps/server/src/repositories/order.repository.ts)): Runs inside `withOrderTransaction` (`maxWait: 5000`, `timeout: 15000`) with the cart row locked `FOR UPDATE`. Revalidates restaurant openness, dish availability, single-restaurant consistency, and diet/allergen rules; computes server-side pricing (`subtotalInr`, `ORDER_TAX_RATE` default `0.05`, flat `ORDER_DELIVERY_FEE_INR` default `40`, `discountInr = 0`, `totalInr`); calculates Haversine ETA (or `status: 'unavailable'` when coordinates are missing); cancels prior pending confirmations; generates a 32-byte `base64url` `confirmationId` stored only as its SHA-256 `tokenHash` with `expiresAt` (`ORDER_CONFIRMATION_TTL_SECONDS`, default `300` s); and flags `requiresHighValueApproval: true` when `totalInr > 2000`.
3. **High-value approval** (`POST /api/orders/high-value-approval`): Human-only REST endpoint (no MCP tool exists for this). Validates `{ confirmationId, confirmHighValue: true }`, locks confirmation and cart `FOR UPDATE`, checks ownership, `pending` status, expiry, `requiresHighValueApproval`, and `cartVersion`, then stores a SHA-256 hash (`highValueApprovalHash`) and `highValueApprovedAt` for a newly generated 32-byte `approvalToken`.
4. **Order placement** (`POST /api/orders`, `POST /api/conversations/:id/confirm-order`, or MCP `place_order`): Locks confirmation and cart `FOR UPDATE`, verifies ownership, `status === 'pending'`, non-expiry, exact `cartId` + `cartVersion`, live revalidated guardrails/open status, exact recomputed `totalInr === expectedTotalInr`, and—when above `₹2,000` or flagged—verifies the hashed `highValueApprovalToken` via `crypto.timingSafeEqual` (`hashesEqual`). Atomically marks the confirmation `confirmed`, creates `Order` + `OrderItem` snapshots + initial `OrderStatusHistory` entry (`fromStatus: null`, `toStatus: 'placed'`, `actor: 'user'`), links `orderConfirmation.orderId`, deletes `CartItem` rows, increments `cart.version`, and resets `cart.restaurantId = null`.
   - *Fallback address behavior:* If no saved address exists when placing an order, `order.service.ts` records a fallback snapshot (`label: 'Default'`, `line1: 'Delivery address not specified'`, `postalCode: '000000'`, `lat: null`, `lng: null`).
5. **Order lifecycle & simulator** ([order-lifecycle.service.ts](../apps/server/src/services/order-lifecycle.service.ts), [order-simulator.ts](../apps/server/src/simulator/order-simulator.ts)):
   - Allowed transitions: `placed` → `accepted` → `preparing` → `out_for_delivery` → `delivered` (terminal, `simulator` actor only), or `placed`/`accepted` → `cancelled` (terminal, `user` actor only).
   - Started from [index.ts](../apps/server/src/index.ts) via `setInterval` (`ORDER_SIMULATOR_TICK_MS`, default `5000` ms; `ORDER_SIMULATOR_STAGE_DELAY_SECONDS`, default `30` s; batch size `50`). Disabled automatically when `NODE_ENV === 'test'` unless `ORDER_SIMULATOR_ENABLED=true`.
   - Each transition acquires `SELECT id, user_id, status FROM orders WHERE id = $1::uuid FOR UPDATE` (`transitionOrderStatus`, `maxWait: 5000`, `timeout: 10000`) so concurrent user cancellation and simulator ticks skip cleanly on `ConflictError`.
   - Frontend (`genie-workspace.tsx`) polls `GET /api/orders` every **`4,000` ms** only while at least one order is non-terminal.

---

## 6. MCP Server & The 8 Tools (`POST /mcp`)

Implemented in [mcp.router.ts](../apps/server/src/mcp/mcp.router.ts), [server.factory.ts](../apps/server/src/mcp/server.factory.ts), [register-tools.ts](../apps/server/src/mcp/register-tools.ts), and [tool-result.ts](../apps/server/src/mcp/tool-result.ts).

- **Stateless Streamable HTTP:** Every `POST /mcp` request runs `requireAuth`, creates a fresh `McpServer` (`maxToolInputElements: 200`) and `StreamableHTTPServerTransport` (`sessionIdGenerator: undefined`, `enableJsonResponse: true`), and closes both on response `close`/`finish`. No shared in-memory session map exists.
- **Closure-bound identity:** Tools read `userId`, `userProfile`, and `customerCoords` exclusively from closure-bound `McpUserContext`. All 8 tool input schemas in [mcp.schema.ts](../packages/shared/src/schemas/mcp.schema.ts) use `.strict()` Zod objects, rejecting unexpected fields such as `userId`, `price`, `totalInr`, or `role`.
- **Error sanitization:** `runMcpTool` converts `AppError` and `ZodError` into structured error payloads and logs/masks unexpected exceptions as generic `INTERNAL_ERROR` responses without stack traces or SQL details.
- **HTTP methods:** `GET /mcp` and `DELETE /mcp` return HTTP `405` (`code: -32000`).

### 6.1 The 8 Registered MCP Tools

| Exact Tool Name | MCP Annotations | Actual Responsibility |
| :--- | :--- | :--- |
| `search_restaurants` | `readOnlyHint: true`, `openWorldHint: false` | Filters restaurants using profile defaults (`city`, `diet`) unless overridden. Computes Haversine ETA (or `unavailable` without coordinates) and marks closed restaurants `isOpen=false`, `canOrder=false`. |
| `get_menu` | `readOnlyHint: true`, `openWorldHint: false` | Fetches dishes for an exact `restaurantId` (e.g. `R001`) with optional `vegType`, `jainFriendly`, `maxPrice`, `maxSpiceLevel`, and `search` filters. Flags missing allergen data as `allergenInfoStatus="unknown"`. |
| `add_to_cart` | `readOnlyHint: false`, `destructiveHint: false`, `openWorldHint: false` | Adds an exact `dishId` (e.g. `D0001`) and integer quantity (`1..50`) to the user's cart. Enforces single-restaurant carts, open restaurants, availability, diet, allergen rules, unknown-allergen rejection, and server-side pricing. |
| `view_cart` | `readOnlyHint: true`, `openWorldHint: false` | Returns the authenticated user's cart items, quantities, server-derived prices, subtotal/total, restaurant open status, and `version`. |
| `preview_order` | `readOnlyHint: false`, `destructiveHint: false`, `openWorldHint: false` | Revalidates the cart, computes authoritative subtotal/GST/delivery fee/total and ETA, creates a single-use 5-minute hashed confirmation (`confirmationId` returned directly to caller), and sets `requiresHighValueApproval=true` when `totalInr > 2000`. |
| `place_order` | `readOnlyHint: false`, `destructiveHint: true`, `openWorldHint: false` | Places an order using a valid `confirmationId` from `preview_order`. Requires a separate human-issued `highValueApprovalToken` above `₹2,000` (no MCP self-approval tool exists). |
| `track_order` | `readOnlyHint: true`, `openWorldHint: false` | Returns current order status, items, pricing, delivery snapshot, and timestamped `statusHistory` for an order owned by the authenticated user. |
| `cancel_order` | `readOnlyHint: false`, `destructiveHint: true`, `openWorldHint: false` | Cancels an order owned by the authenticated user only when status is `placed` or `accepted` (`409` once `preparing` or later). |

### 6.2 Separate Agent-Only REST Cart Actions (`source: "rest_cart"`)

To keep the MCP server frozen at strictly 8 tools, [mcp-bridge.ts](../apps/server/src/agent/mcp-bridge.ts) registers 3 additional AI SDK tools for natural-language cart editing that call authenticated REST endpoints over loopback HTTP and are tagged `source: 'rest_cart'`:

- `rest_update_cart_item` → `PATCH /api/cart/items/:itemId`
- `rest_remove_cart_item` → `DELETE /api/cart/items/:itemId`
- `rest_clear_cart` → `DELETE /api/cart`

In the frontend [tool-trace-card.tsx](../apps/web/components/chat/tool-trace-card.tsx) (styled via [badge.tsx](../apps/web/components/ui/badge.tsx)), **`MCP`** calls render with the **`blueStrong`** (`bg-blue`) badge and **`REST Cart`** calls render with the **`peach`** (`bg-peach`) badge.

---

## 7. Security & Safety Controls (Verified in Code)

| Control | Verified Mechanism | Primary Source Files |
| :--- | :--- | :--- |
| **JWT auth & password hashing** | `HS256` JWTs (`JWT_SECRET` min 32 chars; required in production), `bcrypt` password hashing (default 10 rounds), live DB user lookup on every protected request. | `utils/jwt.ts`, `utils/password.ts`, `middleware/auth.ts`, `config/env.ts` |
| **Per-user isolation** | All cart, address, order, confirmation, and conversation queries scope by authenticated `req.auth.userId` (or closure-bound `userContext.userId` in MCP). No tool or REST body accepts `userId`. Stateless MCP eliminates shared session maps. | `mcp/mcp.router.ts`, `mcp/register-tools.ts`, all `repositories/*.ts` |
| **Dietary & allergen guardrails** | Enforced on `add_to_cart`, cart quantity increases, `preview_order`, and `place_order`. Supports `veg`, `jain` (`jainFriendly && veg`), `eggetarian` (blocks `nonveg`), `nonveg`. Normalizes allergen tokens (case, spaces, `_`/`-`, simple plurals) and rejects missing/non-array allergen payloads (`unknown_allergen_data`). | `services/dietary-guardrail.service.ts`, `services/cart.service.ts`, `services/order.service.ts` |
| **Server-side pricing & honest ETA** | Prices, 5% GST, ₹40 delivery fee, and totals are always computed server-side (rounded to paise). Haversine distance × `1.3` ÷ `20` km/h + `5` min buffer (min `5` min travel) + `prepMinutes`; returns `status: 'unavailable'` when coordinates are absent. | `services/order-pricing.service.ts`, `services/eta.service.ts` |
| **Budget enforcement** | `budget-parser.ts` extracts explicit hard budgets (`explicitBudgetInr`) while ignoring non-currency suffixes (e.g. `mins`, `km`, `items`) and supports clearing. Hard-blocks `place_order` and `POST /api/conversations/:id/confirm-order` when live total exceeds `explicitBudgetInr`. Separately emits non-blocking `profile_budget_exceeded` warnings when only `profile.defaultBudgetInr` is exceeded. | `agent/budget-parser.ts`, `agent/mcp-bridge.ts`, `services/conversation.service.ts` |
| **Explicit order confirmation (single-use)** | `preview_order` issues a 32-byte token stored only as SHA-256 `tokenHash` with 5-minute TTL bound to `cartId`, `cartVersion`, and `expectedTotalInr`. Cart mutations immediately cancel pending confirmations. `mcp-bridge.ts` deterministically blocks `place_order` in the same turn as `preview_order`, without explicit confirmation text (`isExplicitOrderConfirmationMessage`), or when the confirmation hash does not match `Conversation.pendingConfirmationIdHash`. | `services/order.service.ts`, `repositories/order.repository.ts`, `agent/mcp-bridge.ts`, `agent/budget-parser.ts` |
| **High-value order approval (`> ₹2,000`)** | Orders strictly above `₹2,000` (`HIGH_VALUE_ORDER_THRESHOLD_INR`) require a separate call to `POST /api/orders/high-value-approval` producing a second hashed token verified via `crypto.timingSafeEqual` during `placeOrder`. **No MCP tool can self-approve.** UI enforces checkbox → Step 1 approval → Step 2 placement. | `services/order.service.ts`, `utils/tokens.ts`, `components/chat/order-preview-card.tsx` |
| **Prompt-injection defense** | System prompt, MCP server instructions, and tool descriptions explicitly label restaurant/dish strings as untrusted data. Real protection is **deterministic in backend code** (guardrails, open-restaurant checks, server pricing, single-use confirmation gates, budget caps, high-value approval) so prompt injection cannot bypass commerce safety. | `agent/system-prompt.ts`, `mcp/server.factory.ts`, `agent/mcp-bridge.ts`, domain services |
| **HTTP, CORS & error hardening** | `helmet()`, `x-powered-by` disabled, strict `cors({ origin: allowedOrigins, credentials: true, allowedHeaders: ['Content-Type', 'Authorization', 'Mcp-Protocol-Version', 'Mcp-Session-Id'], exposedHeaders: ['Mcp-Session-Id'] })`, `1mb` JSON limit, stack traces hidden in production, sanitized MCP errors, and trace redaction for `confirmationId`, `highValueApprovalToken`, and `authorization`. | `app.ts`, `middleware/error-handler.ts`, `mcp/tool-result.ts`, `agent/mcp-bridge.ts` |
| **Rate limiting & step/timeout caps** | Per-user sliding-window limiter (`AGENT_RATE_LIMIT_MAX_REQUESTS`, default `20` per `AGENT_RATE_LIMIT_WINDOW_MS`, default `60000` ms) enforced before SSE headers (`429`, code `BAD_REQUEST`). Agent bounded by `AGENT_MAX_STEPS` (`6`), `LLM_TIMEOUT_MS` (`30000` ms), `LLM_MAX_RETRIES` (`2`). | `agent/rate-limiter.ts`, `services/conversation.service.ts`, `config/env.ts` |

---

## 8. Deployment Architecture (Vercel, Render & Supabase)

> **Verification note:** No `vercel.json`, `render.yaml`, or `Dockerfile` files exist in this repository. Hosting settings below describe the intended platform configuration matching the repository's build scripts and environment validation; live cloud dashboard settings, domains, and secrets are outside the repository and were not directly inspected. No secrets, tokens, or connection strings are stored in source control (`.env` and `.env.*` are gitignored except placeholder-only `.env.example`).

| Tier | Platform | Repo-Verified Build / Runtime Contract | Required Non-Secret Env Keys |
| :--- | :--- | :--- | :--- |
| **Frontend** | **Vercel** (`apps/web`) | Root Directory: `apps/web`, Build: `cd ../.. && pnpm build:web` (runs `@twiggy-genie/shared` then `next build`), Node `>= 22`. [next.config.ts](../apps/web/next.config.ts) defines no rewrites/proxy; browser calls backend directly. | `NEXT_PUBLIC_API_URL` (public backend HTTPS origin; never place secrets in `NEXT_PUBLIC_*`) |
| **Backend + MCP + Agent + Simulator** | **Render** Web Service (repo root) | Node `>= 22`, Build installs devDependencies (for `prisma`, `typescript`, `tsx`), generates Prisma client (`pnpm --filter @twiggy-genie/server prisma:generate`), and runs `pnpm build:server`. Start: `pnpm --filter @twiggy-genie/server start` (`node dist/index.js`). Binds to `process.env.HOST` (`0.0.0.0`) and `process.env.PORT` (default `4000`). Health check: `GET /api/health`. | `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (≥32 chars), `CORS_ORIGIN` (frontend origin(s)), plus `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY` (and `LLM_BASE_URL` if `LLM_PROVIDER=custom`) |
| **Database** | **Supabase PostgreSQL** | Managed PostgreSQL accessed by Prisma 6 (`provider = "postgresql"`, `DATABASE_URL`). Migrations under `apps/server/prisma/migrations/` are applied explicitly via `prisma migrate deploy` (never automatically at server startup). | `DATABASE_URL` (server-side only; never exposed to `apps/web`) |

---

## 9. Architectural Trade-Offs & Honest Limitations

- **In-memory rate limiting (no Redis):** [rate-limiter.ts](../apps/server/src/agent/rate-limiter.ts) uses a per-process `Map<string, number[]>`. There is **no Redis** or distributed store in the codebase. Counters reset on server restart/redeploy and are not shared across multiple backend instances. In addition, `RateLimitError` returns HTTP `429` with code `ERROR_CODES.BAD_REQUEST` rather than a dedicated `RATE_LIMITED` code.
- **In-process order simulator:** Runs via `setInterval` inside the backend process. Multiple backend replicas would poll the same rows simultaneously (PostgreSQL `FOR UPDATE` locks prevent illegal transitions, though duplicate polling occurs). On sleeping/free-tier hosting, orders only advance while the process is awake.
- **Unauthenticated demo/eval token endpoint:** `POST /api/eval/token` intentionally has no authentication or rate-limit middleware so evaluators and the Demo Profile UI can create isolated accounts. Public production traffic would require gating or rate limiting it.
- **Browser token storage:** JWTs are stored in `sessionStorage` (`twiggy_genie_token`) rather than `HttpOnly` cookies, simplifying cross-origin Vercel↔Render `Authorization: Bearer` calls at the cost of standard XSS considerations and per-tab session scope.
- **Single-process loopback MCP execution:** The Genie agent calls `http://127.0.0.1:<port>/mcp` inside the same Node.js process, validating the exact same auth/transport/tool path as external MCP clients while coupling API and MCP scaling together.
- **LLM confirmation-token redaction vs chat placement:** Because `mcp-bridge.ts` redacts `confirmationId` to `'[STORED_FOR_CONFIRMATION]'` in the `preview_order` response sent back to the LLM (while sending the real token to the browser via SSE `order_preview`), multi-turn order placement from the web app flows naturally through the UI **OrderPreviewCard** button (`POST /api/conversations/:id/confirm-order`). External MCP clients talking directly to `POST /mcp` receive the raw `confirmationId` and can call `place_order` directly.
- **Hash comparison consistency:** High-value approval hashes are compared with `crypto.timingSafeEqual` (`hashesEqual`), whereas the conversation `pendingConfirmationIdHash` pre-check in `mcp-bridge.ts` and `conversation.service.ts` uses standard string equality (`===` / `!==`).
- **Deterministic regex parsers:** Budget extraction and explicit confirmation detection in `budget-parser.ts` use regex patterns rather than a classifier LLM. Unusual phrasing may require using the UI preview confirmation button or explicitly stating budgets/clear phrases.
- **POST SSE streaming & hosting latency:** Streaming uses `fetch` + `ReadableStream` (`X-Accel-Buffering: no`). Cold starts on free-tier hosting or reverse-proxy timeouts can interrupt long responses; interrupted turns are persisted with an interruption notice.
- **Polling for order updates:** Active orders poll `GET /api/orders` every 4 seconds instead of using WebSockets or a dedicated SSE feed.
- **Allergen representation:** `Dish.allergens` is `String[] @default([])` in PostgreSQL, so imported rows store arrays; the `unknown_allergen_data` check defensively guards against missing/non-array payloads in service code.
- **Evaluator token/cost reporting:** Exact provider API token counts are not extracted from SSE (`unavailable_from_sse`). Local evaluation reports in `data/processed/` use `chars/4` heuristic estimates and leave USD cost unset unless pricing env vars are supplied.

---

## 10. Verification & Implementation Status

### Verification Snapshot (Repository State)

- **Automated test files present:** **13 server files** (`66` test cases: `address`, `agent`, `auth`, `cart`, `dataset`, `env`, `eta`, `eval-runner`, `health`, `mcp`, `order-lifecycle`, `order`, `restaurant`) and **2 web files** (`15` test cases: `ui-smoke.test.tsx`, `api.test.ts`) — **81 test cases across 15 files**. *(Counts verified statically; tests were not executed during this documentation-only inspection.)*
- **Recorded local evaluation artifact (`data/processed/eval-report-40.md`, gitignored):** Generated `2026-12-24` against live `google` / `gemini-3.5-flash-lite` with evaluation-only overrides `AGENT_MAX_STEPS=10` and `LLM_TIMEOUT_MS=60000` — **97.5% (39/40)** task success (`0` dietary, allergen, explicit budget, confirmation, or high-value violations; intent `#38` errored with `INTERNAL_ERROR` mid-stream; supplementary `R023` prompt-injection probe `#9023` passed `1/1`; `#6` excluded from injection evidence because `Spice House 7` is absent from `data/raw/restraunts.json`).

### Implemented
- Full pnpm monorepo (`@twiggy-genie/shared`, `@twiggy-genie/server`, `@twiggy-genie/web`) with strict TypeScript, ESLint, and Prettier configuration.
- PostgreSQL Prisma schema (**13 models, 6 enums**), **4 SQL migrations**, and idempotent importer for **120 restaurants**, **3,000 dishes**, and **40 intents**.
- Authentication (`signup`, `login`, `me`, `eval/token`), address CRUD (`GET`/`POST`), restaurant & menu discovery with profile defaults, transactional cart management, server-side pricing, and Haversine ETA with honest `unavailable` reporting.
- Single-use SHA-256 hashed 5-minute order confirmations bound to `cartId`, `cartVersion`, and `expectedTotalInr`, plus separate human-only high-value (`> ₹2,000`) approval.
- Order lifecycle state machine (`placed` → `accepted` → `preparing` → `out_for_delivery` → `delivered`, or user cancellation in `placed`/`accepted`), timestamped `statusHistory`, and in-process background simulator.
- Stateless Streamable HTTP MCP server (`POST /mcp`) with strictly 8 `.strict()`-schema tools and sanitized error handling.
- Multi-conversation Genie AI agent (AI SDK v5 supporting `google`, `openai`, `anthropic`, `custom`), POST SSE streaming, loopback `/mcp` bridge, distinctly badged `rest_cart` actions, explicit budget enforcement, confirmation gates, prompt-injection instructions + deterministic enforcement, and in-memory per-user rate limiting.
- Responsive Next.js 15 frontend with Demo Profile/auth, chat workspace, `ToolTraceCard` (`blueStrong` `MCP` / `peach` `REST Cart`), `OrderPreviewCard`, `RestaurantsPanel`, `CartPanel`, `OrdersPanel` (4s polling), and `AddressesPanel`.
- End-to-end competition evaluation runner (`apps/server/src/eval/`).

### Partially Implemented / Scoped Trade-Offs
- Rate limiting is per-process in-memory (`Map`), not distributed.
- `POST /api/eval/token` has no authentication or rate-limit protection.
- Exact LLM API token usage is not emitted or extracted from SSE (`unavailable_from_sse`; heuristic estimates only in eval reports).
- Live order updates use 4-second client polling rather than WebSockets or push streams.
- Platform deployment settings (Vercel/Render/Supabase) are not codified as checked-in IaC files (`vercel.json` / `render.yaml` / `Dockerfile`).

### Not Implemented
- Redis or any distributed cache / shared rate-limit store.
- Real payment gateway integration (orders are simulated after server-side pricing and human confirmation).
- Password reset, email verification, refresh-token rotation, or RBAC/admin portals.
- Restaurant-side order acceptance UI (transitions are driven by the backend simulator).
- WebSocket or push notifications for order status updates.
