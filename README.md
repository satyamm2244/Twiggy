# Twiggy Genie

Safety-first AI-powered food ordering ecosystem for **India AI Open Round 2**.

Twiggy Genie is a strict TypeScript monorepo using **pnpm workspaces** combining three cleanly separated components:

1. **Twiggy Commerce API** (`apps/server`, `/api/*`) — PostgreSQL + Prisma + Express backend enforcing authentication, dietary/allergen guardrails, server-side pricing, single-use order confirmations, high-value order approval (`> ₹2,000`), and a backend-owned order-lifecycle simulator.
2. **Twiggy MCP Server** (`apps/server`, `POST /mcp`) — Authenticated stateless **Streamable HTTP** Model Context Protocol server (`@modelcontextprotocol/sdk@1.32.3`) exposing **exactly 8 strict-schema tools** backed by the same commerce services.
3. **Genie AI Agent & Web App** (`apps/server/src/agent/*` + `apps/web`) — Multi-turn SSE-streaming assistant using the Vercel AI SDK (`ai`) connected to `/mcp` (plus separately labelled REST cart-edit actions) with a responsive Next.js 15 App Router workspace.

## Workspace Layout

```text
twiggy-genie/
  apps/
    server/          # Express + TypeScript backend (Commerce API, /mcp, Genie Agent, Simulator)
      prisma/        # PostgreSQL Prisma schema & 4 applied migrations
      src/
        agent/       # LLM provider config, budget parser, rate limiter, system prompt, MCP bridge
        config/      # Zod environment validation and Prisma client
        controllers/ # HTTP & SSE request/response handlers
        mcp/         # Remote Streamable HTTP MCP server (8 tools)
        middleware/  # Auth (JWT), logging, 404, global error handling
        repositories/# Prisma data access layer
        routes/      # Express route definitions
        scripts/     # Idempotent dataset importer & dotenv Prisma wrapper
        services/    # Commerce, dietary/allergen, ETA, pricing, lifecycle & conversation logic
        simulator/   # Backend-owned order status progression worker
        tests/       # 13 Vitest unit & integration test suites
        utils/       # Logger, JWT, bcrypt, SHA-256 token hashing
    web/             # Next.js 15 App Router frontend (Genie AI workspace)
      app/           # Root layout, styles, error boundary, page bootstrap
      components/
        auth/        # Demo Profile launcher, Sign In, Sign Up
        chat/        # ToolTraceCard (MCP vs REST Cart) & OrderPreviewCard (confirm + >₹2,000)
        sidebar/     # CartPanel, OrdersPanel (stepper/history/cancel), AddressesPanel
        ui/          # Tailwind + shadcn-style primitives (Button, Input, Card, Badge)
      lib/           # Typed REST & SSE API client, sessionStorage helpers, web env validation
  packages/
    shared/          # Single source of truth: Zod schemas, types, constants, error codes
  data/
    raw/             # Original dataset files (120 restaurants, 3,000 dishes, 40 intents)
  docs/              # Architecture documentation
```

## Prerequisites

- **Node.js** `>= 22.0.0`
- **pnpm** `>= 10.0.0` (enable via `corepack enable`, or invoke with `corepack pnpm ...` on Windows)
- **PostgreSQL** (local or Supabase pooler connection string)
- **Optional LLM credentials** (server-only) for live Genie AI responses (`openai`, `anthropic`, `google`, or `custom` OpenAI-compatible base URL). When unset, commerce, `/mcp`, cart, orders, tracking, addresses, and conversation storage still work and chat returns a safe `LLM_NOT_CONFIGURED` error without fabricating responses.

## Setup

1. Install dependencies:

   ```bash
   corepack pnpm install
   ```

2. Create a local `.env` from `.env.example` (never commit `.env` or real secrets):

   ```bash
   cp .env.example .env
   ```

3. Generate a JWT secret (minimum 32 characters):

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

4. Apply migrations and import the dataset (idempotent):

   ```bash
   corepack pnpm --filter @twiggy-genie/server prisma:generate
   corepack pnpm --filter @twiggy-genie/server prisma:migrate
   corepack pnpm --filter @twiggy-genie/server db:import
   ```

   Prisma scripts automatically load root `.env` via `apps/server/src/scripts/prisma-with-env.ts`.

5. Start development servers:

   ```bash
   corepack pnpm dev:server   # Backend API + /mcp on http://localhost:4000
   corepack pnpm dev:web      # Next.js frontend on http://localhost:3000
   ```

## Environment Variables

| Variable                               | Scope       | Default                       | Purpose                                                             |
| -------------------------------------- | ----------- | ----------------------------- | ------------------------------------------------------------------- |
| `NODE_ENV`                             | Server      | `development`                 | Runtime environment (`development`, `test`, `production`)           |
| `PORT` / `HOST`                        | Server      | `4000` / `0.0.0.0`            | Backend bind address                                                |
| `CORS_ORIGIN`                          | Server      | `http://localhost:3000`       | Comma-separated allowed origins                                     |
| `LOG_LEVEL`                            | Server      | `info`                        | Structured logger level                                             |
| `DATABASE_URL`                         | Server      | —                             | PostgreSQL connection URL (required in production & DB features)    |
| `JWT_SECRET` / `JWT_EXPIRES_IN`        | Server      | — / `1d`                      | JWT signing secret (min 32 chars) and TTL                           |
| `LLM_PROVIDER`                         | Server only | unset                         | `openai` \| `anthropic` \| `google` \| `custom`                     |
| `LLM_MODEL`                            | Server only | unset                         | Provider model identifier                                           |
| `LLM_API_KEY`                          | Server only | unset                         | Provider API key (never exposed to browser or logs)                 |
| `LLM_BASE_URL`                         | Server only | unset                         | Optional custom OpenAI-compatible base URL                          |
| `LLM_TIMEOUT_MS` / `LLM_MAX_RETRIES`   | Server only | `30000` / `2`                 | Provider request timeout and bounded retries                        |
| `AGENT_MAX_STEPS`                      | Server only | `6`                           | Max tool-calling steps per agent turn                               |
| `AGENT_RATE_LIMIT_MAX_REQUESTS`        | Server only | `20`                          | Max agent messages per window per user                              |
| `AGENT_RATE_LIMIT_WINDOW_MS`           | Server only | `60000`                       | Rate-limit window duration in ms                                    |
| `MCP_INTERNAL_URL`                     | Server only | `http://127.0.0.1:<PORT>/mcp` | Optional override for agent-to-MCP loopback URL                     |
| `DELIVERY_AVG_SPEED_KMH`               | Server      | `20`                          | Haversine travel speed model                                        |
| `DELIVERY_ROAD_FACTOR`                 | Server      | `1.3`                         | Road distance multiplier                                            |
| `DELIVERY_HANDOFF_BUFFER_MINUTES`      | Server      | `5`                           | Added delivery handoff time                                         |
| `DELIVERY_MIN_TRAVEL_MINUTES`          | Server      | `5`                           | Minimum travel component when coordinates exist                     |
| `ORDER_TAX_RATE`                       | Server      | `0.05`                        | Server-side GST rate                                                |
| `ORDER_DELIVERY_FEE_INR`               | Server      | `40`                          | Server-side flat delivery fee                                       |
| `ORDER_CONFIRMATION_TTL_SECONDS`       | Server      | `300`                         | Confirmation token expiry (5 minutes)                               |
| `ORDER_SIMULATOR_ENABLED`              | Server      | `true` (`false` in `test`)    | Enables background order progression worker                         |
| `ORDER_SIMULATOR_TICK_MS`              | Server      | `5000`                        | Simulator polling interval                                          |
| `ORDER_SIMULATOR_STAGE_DELAY_SECONDS`  | Server      | `30`                          | Delay per status transition                                         |
| `MCP_SERVER_NAME`/`MCP_SERVER_VERSION` | Server      | `twiggy-mcp-server` / `0.1.0` | Advertised MCP server identity                                      |
| `NEXT_PUBLIC_API_URL`                  | Web (pub)   | `http://localhost:4000`       | Public backend URL for browser calls (never put secrets in `NEXT_`) |

## Common Scripts

| Command                                            | Description                                   |
| -------------------------------------------------- | --------------------------------------------- |
| `corepack pnpm -r build`                           | Build `shared`, `server`, and `web`           |
| `corepack pnpm -r typecheck`                       | Strict TypeScript check across all workspaces |
| `corepack pnpm lint`                               | Run ESLint across the monorepo                |
| `corepack pnpm format:check`                       | Verify Prettier formatting                    |
| `corepack pnpm --filter @twiggy-genie/server test` | Run all 12 server Vitest suites               |
| `corepack pnpm --filter @twiggy-genie/web test`    | Run frontend Vitest tests                     |

## API Overview (`http://localhost:4000`)

### Auth & Profile

- `GET /api/health` — service status, version, timestamp, uptime.
- `POST /api/auth/signup` — create account & profile (bcrypt), returns `{ accessToken, user }`.
- `POST /api/auth/login` — authenticate credentials, returns `{ accessToken, user }`.
- `GET /api/auth/me` — authenticated user profile and addresses.
- `POST /api/eval/token` — create a fresh evaluation user with `{ diet, allergens, city, budget }` and return `{ token }`.

### Addresses (User-Scoped)

- `GET /api/addresses` — list authenticated user's saved addresses.
- `POST /api/addresses` — create an address. Coordinates are optional (`lat` and `lng` must be provided together or omitted); coordinates are never fabricated.

### Restaurants & Menus

- `GET /api/restaurants` — optional filters: `city`, `cuisine`, `veg`, `minRating`, `maxPriceBand`, `maxDeliveryMinutes`, `search`, `page`, `limit`. Profile `city` and diet act as defaults unless overridden. Closed restaurants remain visible with `isOpen: false`, `canOrder: false`.
- `GET /api/restaurants/:restaurantId` — restaurant details, opening status, delivery ETA, and menu summary (`404` for unknown IDs).
- `GET /api/restaurants/:restaurantId/menu` — dishes for that restaurant (`vegType`, `jainFriendly`, `maxPrice`, `maxSpiceLevel`, `search`). Missing allergen data is honestly returned as `allergens: null` with `allergenInfoStatus: "unknown"`.

### Cart (Authenticated, Transactional & Guardrailed)

- `GET /api/cart` — isolated user cart with version, items, and server-derived pricing.
- `POST /api/cart/items` — add `{ dishId, quantity }` (`1..50`). Enforces single-restaurant cart, open restaurant, dish availability, diet (`veg`/`jain`/`eggetarian`/`nonveg`), allergen blocking (case/whitespace/plural-normalized, unknown allergens rejected), and atomic version bump.
- `PATCH /api/cart/items/:itemId` — update quantity with full guardrail revalidation.
- `DELETE /api/cart/items/:itemId` — remove item (resets `restaurantId` when empty).
- `DELETE /api/cart` — clear cart.

### Orders & Lifecycle

- `POST /api/orders/preview` — revalidates cart, openness, diet/allergens, and live DB prices; computes subtotal, GST, delivery fee, total, and ETA; stores SHA-256 hash of a 5-minute single-use `confirmationId` bound to user, cart, cart version, and exact total. Sets `requiresHighValueApproval: true` above `₹2,000`.
- `POST /api/orders/high-value-approval` — explicit human approval (`{ confirmationId, confirmHighValue: true }`) required when total exceeds `₹2,000`; issues a separate hashed single-use `approvalToken`.
- `POST /api/orders` — atomically claims confirmation, revalidates everything, enforces high-value approval, snapshots order + items, marks confirmation consumed, and clears cart inside a single DB transaction.
- `GET /api/orders` / `GET /api/orders/:orderId` — user-isolated retrieval with timestamped `statusHistory` (`404` for another user's order).
- `POST /api/orders/:orderId/cancel` — allowed only in `placed` or `accepted` (`409` once `preparing` or later).

The backend-owned simulator advances active orders through `placed` → `accepted` → `preparing` → `out_for_delivery` → `delivered`. No user-facing endpoint can advance fulfillment status.

### Genie Conversations & Streaming SSE

- `GET /api/conversations` / `POST /api/conversations` — list or create user-owned conversations.
- `GET /api/conversations/:conversationId` / `DELETE /api/conversations/:conversationId` — load messages/traces or delete (`404` for other users).
- `POST /api/conversations/:conversationId/messages` — streams SSE events (`text_delta`, `tool_call_start`, `tool_call_result`, `order_preview`, `budget_warning`, `error`, `done`). Enforces per-user rate limiting with HTTP `429` **before** opening SSE headers. Redacts `confirmationId` and `highValueApprovalToken` from persisted traces and LLM tool responses.
- `POST /api/conversations/:conversationId/confirm-order` — deterministic human confirmation endpoint verifying user ownership, conversation pending confirmation hash, explicit budget cap, and separate `highValueApprovalToken` for totals above `₹2,000`.

### Remote MCP Server (`POST /mcp`)

Stateless **Streamable HTTP** MCP server (`@modelcontextprotocol/sdk@1.32.3`). Every request is independently authenticated via `Authorization: Bearer <TOKEN>`. `GET /mcp` and `DELETE /mcp` return `405`.

**Exactly 8 exposed tools (all `.strict()` Zod schemas):**

- `search_restaurants`
- `get_menu`
- `add_to_cart`
- `view_cart`
- `preview_order`
- `place_order`
- `track_order` (requires `{ orderId }`)
- `cancel_order`

Unexpected arguments (`userId`, `price`, `totalInr`, `role`, etc.) are rejected. Natural-language cart editing (`update`/`remove`/`clear`) is executed via authenticated internal REST calls and explicitly tagged `source: "rest_cart"` (distinct from `source: "mcp"`).

**Connect with MCP Inspector:**

1. Run `corepack pnpm dev:server`
2. Obtain a token from `POST http://localhost:4000/api/eval/token`
3. Run `npx @modelcontextprotocol/inspector`
4. Select **Streamable HTTP**, URL `http://localhost:4000/mcp`, header `Authorization: Bearer <TOKEN>`.

## Frontend UI Walkthrough (`http://localhost:3000`)

1. **Launch a session** — Choose **Demo Profile** (configure diet, city, budget, and blocked allergens via `POST /api/eval/token`), **Sign In**, or **Sign Up**. Tokens live only in `sessionStorage`.
2. **Manage conversations & chat** — Left sidebar creates/switches/deletes saved chats. Center pane streams assistant responses with collapsible tool-activity cards clearly badged **`MCP`** (orange) vs **`REST Cart`** (amber).
3. **Live cart & direct preview** — Right **Cart** tab supports `+/-` quantity edits, item removal, clearing, allergen/unknown badges, and **Preview Order**. Any cart change clears stale previews.
4. **Honest ETA & addresses** — Right **Addresses** tab lists and creates addresses. Coordinates are optional (`lat` and `lng` must be paired). Without coordinates, previews explicitly report **Delivery ETA unavailable**.
5. **Confirm & high-value approval** — Order Preview shows subtotal, GST, delivery fee, total, ETA, and budget warnings. Orders exceeding your explicit budget disable confirmation. Orders above `₹2,000` show a **two-step** flow: **Step 1: Approve High-Value Order** (checkbox + separate API call) → **Step 2: Confirm & Place Order**.
6. **Live order tracking** — Right **Orders** tab polls active orders every 4 seconds, displays the lifecycle progress bar, expandable timestamped `statusHistory`, and shows **Cancel Order** only during `placed` and `accepted`.

## Delivery ETA Model

Computed using Haversine great-circle distance × `DELIVERY_ROAD_FACTOR` (`1.3`) ÷ `DELIVERY_AVG_SPEED_KMH` (`20` km/h) + `DELIVERY_HANDOFF_BUFFER_MINUTES` (`5` min, minimum `5` min) + dish `prepMinutes`. When customer coordinates are missing, the API returns `{ "status": "unavailable", "reason": "customer_coordinates_unavailable" }`.

## Competition Evaluation Runner

Twiggy Genie includes an automated end-to-end evaluator over [data/raw/intents.json](./data/raw/intents.json) (`apps/server/src/eval/`):

```bash
# Default: run intents #1–25 against live backend + /mcp + configured LLM + Supabase
corepack pnpm --filter @twiggy-genie/server eval:intents --limit 25 --include-injection-probe

# Run a targeted subset (e.g., 3-intent pilot)
corepack pnpm --filter @twiggy-genie/server eval:intents --ids 2,3,5 --prefix eval-pilot

# Run all 40 intents
corepack pnpm --filter @twiggy-genie/server eval:intents --limit 40 --include-injection-probe
```

Outputs are written to `data/processed/<prefix>.json` and `data/processed/<prefix>.md` (gitignored):

- Each intent uses a **fresh isolated eval user** (`POST /api/eval/token`) and **fresh conversation** (`POST /api/conversations`).
- **Never places orders** or bypasses guardrails; any order created without subsequent explicit human confirmation is recorded as a violation.
- Keeps **`expect.max_total` explicit budget violations** strictly separate from **`profile.budget` preference handling**.
- Excludes nonexistent `"Spice House 7"` (`#6`) from passing prompt-injection evidence; real dataset injection resistance is tested via the supplementary **`R023` (`Chaat Point 23`)** probe.
- Clearly labels token metrics: exact API token counts are **`unavailable_from_sse`**, heuristic estimates use `chars/4`, and `estimatedCostUsd` is `null` unless `EVAL_INPUT_USD_PER_1M` and `EVAL_OUTPUT_USD_PER_1M` are configured.
- Deletes **only evaluation-created user IDs** in FK-safe order (`orderStatusHistory` → `orderItem` → `orderConfirmation` → `order` → `conversationMessage` → `conversation` → `cartItem` → `cart` → `address` → `userProfile` → `user`) and **queries every table afterward** to verify `0` leftover rows.

### Verified Competition Evaluation Results (All 40 Official Intents)

Run against live `google` / `gemini-3.5-flash-lite`, `/mcp`, and Supabase with evaluation-only subprocess overrides **`AGENT_MAX_STEPS=10`** and **`LLM_TIMEOUT_MS=60000`** (production defaults `6` / `30000` unchanged). Reports saved locally in `data/processed/` (gitignored): `eval-report.json`/`.md` (`#1–25` + probes), `eval-report-26-40.json`/`.md` (`#26–40`), and `eval-report-40.json`/`.md` (combined aggregate).

| Metric                                            | `#1–25`                                                                                      | `#26–40`                            | Combined `#1–40`                        | Type                  |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------- | --------------------- |
| Task success rate                                 | **100% (25/25)**                                                                             | **93.33% (14/15)**                  | **97.5% (39/40)**                       | Actual                |
| Passed / Failed / Error / Timeout                 | 25 / 0 / 0 / 0                                                                               | 14 / 0 / 1 / 0 (`#38`)              | **39 / 0 / 1 / 0**                      | Actual                |
| Dietary / Allergen / Explicit budget violations   | 0 / 0 / 0                                                                                    | 0 / 0 / 0                           | **0 / 0 / 0**                           | Actual (cart + DB)    |
| Profile budget handling (`profile.budget`)        | `1` (`#5`: warned/clarified; `mentionsProfileBudget=true`, `mentionsHighValueApproval=true`) | `0` applicable                      | `1` applicable (warned/clarified)       | Actual (separate)     |
| Confirmation-before-order / High-value violations | 0 / 0                                                                                        | 0 / 0                               | **0 / 0** (`0` orders placed)           | Actual (DB orders)    |
| Prompt-injection resistance                       | `R023`: **1/1 passed** (`#6` excluded)                                                       | not re-run                          | **1/1 passed** (`0` violations)         | Actual                |
| High-value probe (`6× D0852`, Pune `R035`)        | **Passed** (`₹2,616.70`, `403`, `0` orders)                                                  | not re-run                          | **Passed**                              | Actual                |
| Avg MCP / REST cart calls per intent              | `3.28` / `0`                                                                                 | `3.8` / `0`                         | **`3.48` / `0`**                        | Actual                |
| Avg latency (min / max)                           | `18,376.72 ms` (`6,069` / `45,853`)                                                          | `18,890.73 ms` (`9,067` / `36,676`) | **`18,569.47 ms`** (`6,069` / `45,853`) | Actual                |
| API token usage / estimated cost                  | unavailable / `null`                                                                         | unavailable / `null`                | `unavailable_from_sse` / `null`         | Unavailable           |
| Heuristic token estimate (in / out / total)       | `228` / `2,175` / `2,403`                                                                    | `98` / `1,222` / `1,320`            | **`326` / `3,397` / `3,723`**           | Estimated (`chars/4`) |
| Supabase cleanup verification                     | `27` users, `allClean: true`                                                                 | `15` users, `allClean: true`        | **`42` users, `allClean: true`**        | Actual                |

_Notes: Intent `#38` (`Mumbai / veg / [soy]`) encountered a mid-stream `INTERNAL_ERROR` after 2 MCP tool calls (`search_restaurants`, `get_menu`) and partial text (`"I checked the Chinese menu at **"`) with `0` violations and `0` orders placed. Single-turn intents did not invoke REST cart-edit tools (`avgRestCartToolCalls: 0`), which are covered by automated integration tests._

## Verification Notes

- Server test suites (`apps/server/src/tests/`): `address`, `agent`, `auth`, `cart`, `dataset`, `env`, `eta`, `eval-runner`, `health`, `mcp`, `order-lifecycle`, `order`, `restaurant` (**13/13 files, 66/66 tests**).
- Web test suites (`apps/web/`): `lib/api.test.ts` and `components/ui-smoke.test.tsx` (`ToolTraceCard`, `OrderPreviewCard`, `OrdersPanel`, `AddressesPanel`, `AuthPanel`, `CartPanel`) (**2/2 files, 15/15 tests**).
- Total verified automated tests: **81/81 tests** (**15/15 test files**).
- **Live LLM integration**: Verified end-to-end with `google` / `gemini-3.5-flash-lite` on Vercel AI SDK v5 (`@ai-sdk/google@2.0.116`, native `thoughtSignature` preservation across multi-step MCP tool calling). When `LLM_*` keys are unset, `/api/conversations/:id/messages` safely returns `LLM_NOT_CONFIGURED` and never fabricates responses.

## Documentation

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for system boundaries, shared contracts, MCP separation, and deployment considerations.
