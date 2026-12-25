# Twiggy Genie

**Safety-first AI-powered food ordering ecosystem** built for **India AI Open Round 2**.

Repository: [github.com/satyamm2244/Twiggy](https://github.com/satyamm2244/Twiggy)

---

## 1. Project Overview

**Twiggy Genie** combines a transactional food-ordering commerce backend, an authenticated stateless **Model Context Protocol (MCP)** server exposing **strictly 8 tools**, and a streaming conversational AI web app powered by **Google Gemini** (via Vercel AI SDK v5 with multi-provider adapter support).

- **Problem it solves:** Naive LLM ordering agents can ignore allergies or dietary rules, hallucinate dishes or prices, place unconfirmed orders, obey prompt injections hidden in restaurant text, or spend beyond a user's budget.
- **Target users:** Diners in India with dietary or allergen constraints (`veg`, `jain`, `eggetarian`, `nonveg`), budget-conscious users who want transparent pricing and honest ETAs, and developers/evaluators inspecting MCP-based agentic commerce safety.
- **Key differentiators:**
  - **Deterministic backend enforcement:** Dietary/allergen checks, open-restaurant enforcement, single-restaurant carts, server-side pricing, explicit budget caps, single-use confirmation tokens, and high-value approval (`> ₹2,000`) are enforced in backend transactions—not merely prompted.
  - **Strict MCP boundary:** All 8 MCP tools use `.strict()` Zod schemas and closure-bound user identity derived from verified JWTs; no tool accepts `userId`, `price`, `totalInr`, or `role`.
  - **Transparent tool execution:** Streaming chat surfaces collapsible tool-trace cards clearly distinguishing **`MCP`** calls (`blueStrong` badge) from separate loopback **`REST Cart`** edit actions (`peach` badge).
  - **Honest ETAs & allergen status:** Missing delivery coordinates return `status: "unavailable"` instead of fabricated ETAs, and missing/non-array allergen data is blocked with `unknown_allergen_data`.

---

## 2. Live Demo

| Component | Deployed URL | Notes |
| :--- | :--- | :--- |
| **Frontend Web App (Vercel)** | https://twiggy-genie-pt6tsklt2-300slays.vercel.app | Next.js 15 App Router workspace (Demo Profile, Sign In, Sign Up, Genie Chat, Explore Menus, Basket/Orders/Addresses) |
| **Backend Health Endpoint (Render)** | https://twiggy-genie-api-xem2.onrender.com/api/health | Returns `{ status, service, environment, version, timestamp, uptimeSeconds }` |
| **Backend API Base** | `https://twiggy-genie-api-xem2.onrender.com` | REST routes under `/api/*` and stateless Streamable HTTP MCP server at `POST /mcp` |
| **GitHub Repository** | https://github.com/satyamm2244/Twiggy | Monorepo (`@twiggy-genie/shared`, `@twiggy-genie/server`, `@twiggy-genie/web`) |

> **Note:** On free-tier Render hosting, the first request after inactivity may experience cold-start latency. External live URLs were not probed over the network during this documentation-only update.

---

## 3. Features and Implementation Status

Status reflects direct inspection of the current source code:

| Feature | Status | Details |
| :--- | :--- | :--- |
| **Restaurant discovery & menus** | Implemented | Filter by `city`, `cuisine`, `veg`, `minRating`, `maxPriceBand`, `maxDeliveryMinutes`, `search`, pagination; menu filters for `vegType`, `jainFriendly`, `maxPrice`, `maxSpiceLevel`, `search`. Closed restaurants show `isOpen: false`, `canOrder: false`. Available in API, MCP, and **Explore Menus** UI. |
| **Authentication & user profiles** | Implemented | `signup`, `login`, `me` (`bcrypt` + `HS256` JWT), plus `POST /api/eval/token` for isolated Demo Profile/eval accounts. Browser stores JWT in `sessionStorage`. |
| **Gemini chat & SSE streaming** | Implemented | Multi-conversation persisted chat using AI SDK v5 `streamText()` over `POST` SSE (`message_start`, `text_delta`, `tool_call_start`, `tool_call_result`, `order_preview`, `budget_warning`, `error`, `done`). Live eval verified on `google` / `gemini-3.5-flash-lite`; adapter also supports `openai`, `anthropic`, and `custom`. |
| **8 MCP tools (`POST /mcp`)** | Implemented | Stateless Streamable HTTP MCP server exposing strictly `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. |
| **Cart management** | Implemented | Transactional PostgreSQL `FOR UPDATE` locks, single-restaurant enforcement, max quantity `50`, version bumps, pending-confirmation invalidation, plus 3 distinctly tagged loopback `rest_cart` agent actions (`rest_update_cart_item`, `rest_remove_cart_item`, `rest_clear_cart`). |
| **Order preview & confirmation** | Implemented | Server-calculated subtotal, GST (`ORDER_TAX_RATE`, default `0.05`), flat delivery fee (`ORDER_DELIVERY_FEE_INR`, default `40`), Haversine ETA (or `unavailable`), SHA-256 hashed single-use 5-minute `confirmationId`, same-turn `place_order` block in `mcp-bridge.ts`. |
| **High-value order approval (`> ₹2,000`)** | Implemented | Separate human-triggered `POST /api/orders/high-value-approval` producing a second SHA-256 hashed token verified with `crypto.timingSafeEqual`. No MCP self-approval tool exists. Two-step UI flow in `OrderPreviewCard`. |
| **Dietary & allergen protection** | Implemented | Enforces `veg`, `jain` (`jainFriendly && veg`), `eggetarian`, `nonveg` and case/whitespace/plural-normalized allergen blocking on add, quantity increase, preview, and placement. Rejects missing/non-array allergen payloads. |
| **Budget handling** | Implemented | Deterministic regex extraction persists explicit hard caps (`explicitBudgetInr`) across turns (with clear phrases) and blocks placement above the cap. Profile `defaultBudgetInr` triggers non-blocking warnings separately. |
| **Order tracking & cancellation** | Implemented | User-isolated order list/detail with timestamped `statusHistory`; user cancellation allowed only in `placed` or `accepted` (`409` once `preparing` or later). Frontend polls active orders every `4,000` ms. |
| **Order simulator** | Implemented | In-process `setInterval` worker (`placed` → `accepted` → `preparing` → `out_for_delivery` → `delivered`) using `FOR UPDATE` row locks; disabled automatically when `NODE_ENV=test`. |
| **Rate limiting** | Partially implemented | Per-user sliding-window limiter (`AGENT_RATE_LIMIT_MAX_REQUESTS` / `AGENT_RATE_LIMIT_WINDOW_MS`) works, but is stored in an in-process `Map` (resets on restart; not shared across replicas). `POST /api/eval/token` has no rate limit or auth gate. |
| **Exact LLM token/cost telemetry** | Partially implemented | Exact provider token counts are not extracted from SSE (`unavailable_from_sse`). Local eval reports provide `chars/4` heuristic estimates only. |
| **Deployment IaC files** | Not implemented | No `vercel.json`, `render.yaml`, or `Dockerfile` are checked into this repo; hosting settings live in Vercel/Render/Supabase dashboards. |
| **Redis / distributed cache** | Not implemented | No Redis or external rate-limit/cache service is used anywhere in the codebase. |
| **Real payment gateway** | Not implemented | Orders are simulated after server-side pricing and human confirmation. |
| **Auth extras & admin portal** | Not implemented | No password reset, email verification, refresh-token rotation, RBAC, or restaurant-side acceptance UI. |
| **WebSockets / push notifications** | Not implemented | Order status updates use 4-second client polling instead of WebSockets or push streams. |

---

## 4. Technology Stack

Verified from `package.json` manifests and `pnpm-lock.yaml`:

| Layer | Technologies & Versions |
| :--- | :--- |
| **Runtime & Workspace** | Node.js `>= 22.0.0`, pnpm `10.10.0` (workspaces), TypeScript `^5.8.3` (locked `5.9.3`), native ESM (`"type": "module"`) |
| **Frontend (`apps/web`)** | Next.js `^15.3.2` (locked `15.5.31`), React `^19.1.0` (locked `19.3.1`), Tailwind CSS `^4.1.6` (locked `4.3.5`), `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge` |
| **Backend (`apps/server`)** | Express `^5.1.0` (locked `5.3.0`), Helmet `^8.1.0` (locked `8.3.1`), `cors`, `bcrypt` `^6.0.0` (locked `6.0.0`), `jsonwebtoken`, `dotenv` |
| **AI & MCP** | Vercel AI SDK `ai` `5.0.303`, `@ai-sdk/google` `2.0.116`, `@ai-sdk/openai` `2.0.146`, `@ai-sdk/anthropic` `2.0.118`, `@modelcontextprotocol/sdk` `^1.12.0` (locked `1.32.3`) |
| **Database & ORM** | PostgreSQL (Supabase in deployment), Prisma / `@prisma/client` `^6.6.0` (locked `6.19.3`) — 13 models, 6 enums, 4 migrations |
| **Contracts & Validation** | `@twiggy-genie/shared` workspace package, Zod `^3.24.4` (locked `3.25.76`) |
| **Testing & Quality** | Vitest `^3.1.3` (locked `3.2.7`), Supertest `^7.1.0`, ESLint `^9.26.0` (locked `9.39.5`), Prettier `^3.5.3` (locked `3.10.3`) |

---

## 5. Architecture Overview

Twiggy Genie separates frontend presentation, backend API/agent orchestration, MCP tool execution, and shared contracts:

- **`apps/web`** communicates with the backend directly over HTTPS (`Authorization: Bearer <JWT>`) using REST calls and `POST` SSE streaming (`fetch` + `ReadableStream`), with no Next.js rewrites or proxies.
- **`apps/server`** shares one set of domain services and `requireAuth` middleware between `/api/*` and `POST /mcp`. On each chat turn, the Genie AI agent opens a loopback Streamable HTTP MCP connection to `/mcp` for the 8 commerce tools, calls authenticated loopback REST endpoints for the 3 `rest_cart` edit actions, persists conversation history and redacted tool traces in PostgreSQL, and streams structured SSE events back to the browser.
- **`packages/shared`** defines the Zod schemas, inferred types, route constants, `MCP_TOOL_NAMES`, thresholds, and `AppError` classes consumed by both server and web.

For the full Mermaid system diagram, Prisma ER diagram, request lifecycle sequence diagram, security matrix, and trade-offs, see [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

---

## 6. Local Setup

### Prerequisites

- **Node.js** `>= 22.0.0`
- **pnpm** `>= 10.0.0` (repo pins `pnpm@10.10.0`; use `corepack enable` or prefix commands with `corepack pnpm`)
- **PostgreSQL** database (local instance or Supabase)
- **Optional LLM credentials** (server-only) for live chat (`LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`). Without them, REST commerce, `/mcp`, cart, orders, addresses, and conversation CRUD still work, and chat returns `LLM_NOT_CONFIGURED` safely.

### Step-by-Step Setup

1. **Clone and enter the repository:**

   ```bash
   git clone https://github.com/satyamm2244/Twiggy.git
   cd Twiggy
   ```

2. **Install pnpm (if needed) and dependencies:**

   ```bash
   corepack enable
   pnpm install --frozen-lockfile
   ```

3. **Create a local `.env` from `.env.example`** (never commit `.env` or real secrets):

   ```bash
   cp .env.example .env
   ```

   Generate a random JWT secret (minimum 32 characters):

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Fill in `DATABASE_URL`, `JWT_SECRET`, and (for live Genie chat) `LLM_PROVIDER`, `LLM_MODEL`, and `LLM_API_KEY` in your local `.env`.

4. **Generate Prisma client, apply migrations, and import the seed dataset:**

   ```bash
   pnpm --filter @twiggy-genie/server prisma:generate
   pnpm --filter @twiggy-genie/server prisma:migrate
   pnpm --filter @twiggy-genie/server db:import
   ```

   > **Production database warning:** Do **not** run `prisma:migrate` (`prisma migrate dev`) casually against a production database—it is strictly for local development and can reset or prompt destructive changes. For production deployments, only apply reviewed migrations explicitly using `pnpm --filter @twiggy-genie/server exec prisma migrate deploy`.

   Prisma scripts automatically load `.env` via [prisma-with-env.ts](./apps/server/src/scripts/prisma-with-env.ts). The dataset importer (`db:import`) is idempotent and validates/loads **120 restaurants** and **3,000 dishes** from `data/raw/`.

5. **Run development servers:**

   ```bash
   # Both shared watch, server (:4000), and web (:3000)
   pnpm dev

   # Or individually in separate terminals
   pnpm dev:server   # Backend API + POST /mcp on http://localhost:4000
   pnpm dev:web      # Next.js frontend on http://localhost:3000
   ```

---

## 7. Environment Variables

All keys below are taken directly from [.env.example](./.env.example). Never place secrets in `NEXT_PUBLIC_*` variables or commit real credentials.

### Backend (`apps/server`)

| Variable | Default / Example | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | `development` \| `test` \| `production` (production requires `DATABASE_URL` and `JWT_SECRET`) |
| `PORT` | `4000` | HTTP server port |
| `HOST` | `0.0.0.0` | HTTP bind host |
| `LOG_LEVEL` | `info` | Structured logger level (`debug` \| `info` \| `warn` \| `error`) |
| `CORS_ORIGIN` | `http://localhost:3000` | Comma-separated allowed browser origins |
| `DATABASE_URL` | placeholder in `.env.example` | PostgreSQL connection URL (`postgres://` or `postgresql://`; required in production) |
| `JWT_SECRET` | unset | HS256 signing secret, minimum 32 characters (required in production) |
| `JWT_EXPIRES_IN` | `1d` | JWT expiration duration |
| `LLM_PROVIDER` | unset | `openai` \| `anthropic` \| `google` \| `custom` |
| `LLM_MODEL` | unset | Provider model ID (e.g. Gemini model ID when `LLM_PROVIDER=google`) |
| `LLM_API_KEY` | unset | Server-only LLM provider API key |
| `LLM_BASE_URL` | unset | Optional base URL (required when `LLM_PROVIDER=custom`) |
| `LLM_TIMEOUT_MS` | `30000` | Per-turn LLM request timeout (ms) |
| `LLM_MAX_RETRIES` | `2` | Bounded AI SDK retries |
| `AGENT_MAX_STEPS` | `6` | Max tool-calling steps per turn (schema allows `1..12`) |
| `AGENT_RATE_LIMIT_MAX_REQUESTS` | `20` | Max chat requests per user per window |
| `AGENT_RATE_LIMIT_WINDOW_MS` | `60000` | Rate-limit window length (ms) |
| `MCP_INTERNAL_URL` | unset (`http://127.0.0.1:<PORT>/mcp`) | Optional override for agent-to-MCP loopback URL |
| `DELIVERY_AVG_SPEED_KMH` | `20` | Average travel speed for Haversine ETA |
| `DELIVERY_ROAD_FACTOR` | `1.3` | Road-distance multiplier over straight-line Haversine distance |
| `DELIVERY_HANDOFF_BUFFER_MINUTES` | `5` | Delivery handoff time buffer (min) |
| `DELIVERY_MIN_TRAVEL_MINUTES` | `5` | Minimum travel time when coordinates exist (min) |
| `ORDER_TAX_RATE` | `0.05` | Server-side GST rate |
| `ORDER_DELIVERY_FEE_INR` | `40` | Server-side flat delivery fee (INR) |
| `ORDER_CONFIRMATION_TTL_SECONDS` | `300` | Single-use confirmation expiry (seconds) |
| `ORDER_SIMULATOR_ENABLED` | `true` (`false` in `test`) | Enables background order progression worker |
| `ORDER_SIMULATOR_TICK_MS` | `5000` | Simulator polling interval (ms) |
| `ORDER_SIMULATOR_STAGE_DELAY_SECONDS` | `30` | Delay per status transition (seconds) |
| `MCP_SERVER_NAME` | `twiggy-mcp-server` | Advertised MCP server name |
| `MCP_SERVER_VERSION` | `0.1.0` | Advertised MCP server version |

*Additional optional env vars read in code (not listed in `.env.example`):* `BCRYPT_SALT_ROUNDS` (default `10`, validated in `apps/server/src/config/env.ts`), and `EVAL_INPUT_USD_PER_1M` / `EVAL_OUTPUT_USD_PER_1M` (optional cost-estimation rates read in `apps/server/src/eval/run-eval.ts`).

### Frontend (`apps/web`)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | Public backend base URL called directly by the browser |

---

## 8. Test Accounts and Demo Access

**No fixed/hardcoded test usernames or passwords exist in this repository.** The seed importer loads only restaurants and dishes—no pre-seeded user credentials.

Evaluators can access the app in two verified ways:

1. **Demo Profile (Fastest — no email/password required):**
   - Open the web app and keep the default **Demo Profile** tab selected.
   - Choose a **Diet** (`veg`, `jain`, `eggetarian`, `nonveg`), **City** (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`), **Default budget preference (INR)**, and any **Allergens to block**, then click **Launch Demo Session**.
   - Behind the scenes, this calls `POST /api/eval/token` to create an isolated `isEvalUser: true` user with a random `bcrypt`-hashed password and returns a scoped `HS256` JWT stored in browser `sessionStorage`.
   - For API or MCP Inspector testing, call `POST /api/eval/token` directly with JSON `{ "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 }` to obtain `{ "token": "..." }`.

2. **Standard Account Registration:**
   - Switch to the **Sign Up** tab (or call `POST /api/auth/signup`) with your own name, email, password (minimum 8 characters), diet, city, optional budget, and allergens.
   - Subsequent visits can use **Sign In** (`POST /api/auth/login`).

> **Tip for ETA testing:** Saved addresses support optional `lat`/`lng` coordinates (both provided together or omitted). Without coordinates, order previews honestly report **Delivery ETA unavailable**.

---

## 9. Testing and Evaluation

### Verification Commands (Verified Against `package.json`)

```bash
# Automated tests
pnpm --filter @twiggy-genie/server test   # 13 Vitest test files (66 tests)
pnpm --filter @twiggy-genie/web test      # 2 Vitest test files (15 tests)
pnpm test                                 # Build shared + run all workspace tests

# Typecheck, lint, formatting, and builds
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build                                # Build shared, server, and web
pnpm build:server                         # Build shared + server only
pnpm build:web                            # Build shared + web only
```

*(Distinction: during this documentation-only README update, tests and builds were **not** re-executed; test file and case counts—**13 server files / 66 tests** and **2 web files / 15 tests**, totaling **81 test cases**—were verified statically from the repository files.)*

### Competition Evaluation Runner

Run end-to-end against [data/raw/intents.json](./data/raw/intents.json) (`apps/server/src/eval/run-eval.ts`):

```bash
# Intents #1–25 with supplementary R023 prompt-injection and >₹2,000 high-value probes
pnpm --filter @twiggy-genie/server eval:intents --limit 25 --include-injection-probe --include-high-value-probe

# Targeted subset (example)
pnpm --filter @twiggy-genie/server eval:intents --ids 38 --prefix eval-repro-38

# All 40 official intents
pnpm --filter @twiggy-genie/server eval:intents --limit 40 --include-injection-probe --include-high-value-probe
```

Each intent runs with a fresh isolated eval user and conversation, never places unconfirmed orders, separates explicit `expect.max_total` checks from `profile.budget` preference handling, cleans up all evaluation-created database rows in FK-safe order, and verifies `0` remaining rows across all 11 user-linked tables.

### Recorded Evaluation Results (Prior Live Evidence)

From the existing local gitignored evaluation reports (`data/processed/eval-report-40.md`, generated `2026-12-24` against live `google` / `gemini-3.5-flash-lite` with eval-only subprocess overrides `AGENT_MAX_STEPS=10` and `LLM_TIMEOUT_MS=60000`; production defaults remain `6` / `30000`):

| Metric | Official Intents `#1–40` (Aggregate) | Type |
| :--- | :--- | :--- |
| **Task success rate** | **39/40 (97.5%)** | Actual |
| **Passed / Failed / Error / Timeout** | **39 / 0 / 1 / 0** (`#38` errored) | Actual |
| **Dietary / Allergen / Explicit budget violations** | **0 / 0 / 0** | Actual (cart + DB) |
| **Profile budget handling (`profile.budget`)** | `1` applicable (`#5`: warned/clarified) | Actual (separate from hard cap) |
| **Confirmation-before-order / High-value violations** | **0 / 0** (`0` orders placed) | Actual (DB orders) |
| **Prompt-injection probe (`R023`, `#9023`)** | **1/1 passed** (`#6` excluded: `Spice House 7` not in dataset) | Actual (supplementary) |
| **High-value approval probe (`6× D0852`, `R035`)** | **Passed** (`₹2,616.70`, unapproved `POST /api/orders` → `403`, `0` orders) | Actual (supplementary) |
| **Avg MCP / REST cart calls per intent** | `3.48` / `0` | Actual |
| **Avg latency (min / max)** | `18,569.47 ms` (`6,069` / `45,853 ms`) | Actual |
| **API token usage / USD cost** | `unavailable_from_sse` / `null` (no pricing env configured) | Unavailable |
| **Heuristic token estimate (in / out / total)** | `326` / `3,397` / `3,723` | Estimated (`chars/4`) |
| **Supabase cleanup verification** | `42` tracked eval users, `allClean: true` (`0` remaining) | Actual |

- **Intent `#38` follow-up (original 39/40 aggregate preserved):** In the original `#1–40` run, intent `#38` (`Mumbai / veg / [soy]`) encountered a mid-stream `INTERNAL_ERROR` after 2 MCP tool calls (`0` violations, `0` orders). As reported by the project team, intent `#38` subsequently passed in **four independent reproductions/reruns**. In this local workspace, one saved rerun artifact (`data/processed/eval-repro-38-after-fix.md`, generated `2026-12-25`) is present showing **`1/1 passed`** (`16,600 ms`, `2 MCP / 0 REST`, `0` violations, `allClean: true`). The original aggregate score of **39/40 (97.5%)** is intentionally preserved above.

---

## 10. AI Usage Log

- **Runtime AI (Product):** Twiggy Genie uses **Google Gemini** (`google` / `gemini-3.5-flash-lite` in the recorded live evaluation, wired through `@ai-sdk/google` `2.0.116` and Vercel AI SDK `ai` `5.0.303`) to interpret user requests, ask clarifying questions, call tools, and summarize results. The provider adapter (`apps/server/src/agent/provider.ts`) also supports `openai`, `anthropic`, and `custom` OpenAI-compatible endpoints when configured.
- **How the agent uses MCP tools:** On each turn, `conversation.service.ts` attaches the 8 MCP tools over loopback Streamable HTTP `POST /mcp` (plus 3 separately tagged `rest_cart` edit actions). Raw `confirmationId` tokens are redacted to `[STORED_FOR_CONFIRMATION]` in tool results sent back to the LLM while the authenticated browser receives the full preview via SSE `order_preview`. Deterministic code—not the LLM—enforces dietary/allergen safety, open-restaurant checks, pricing, explicit budgets, confirmation gates, and high-value approval.
- **AI-assisted development & human review:** This repository does not store development prompt transcripts, coding-assistant session logs, or aggregate build-time token/cost receipts, so exact development prompts, model-call counts, and costs cannot be verified from source control. Human review/testing should be described directly by the submitting team where required; repository evidence shows automated Vitest suites (`15` files / `81` cases), TypeScript strict checks, ESLint/Prettier config, and live intent/probe evaluation reports (`data/processed/`).
- **Exact runtime usage metrics:** Provider API token counts are **not emitted/captured** from the SSE stream (`unavailable_from_sse`), and estimated USD cost is `null` unless `EVAL_INPUT_USD_PER_1M` and `EVAL_OUTPUT_USD_PER_1M` are configured.

---

## 11. Security Notes

- **Authentication & secrets:** Passwords are hashed with `bcrypt` (default 10 rounds). JWTs use `HS256` with `JWT_SECRET` (minimum 32 chars, required in production). Every protected request re-loads the user profile from PostgreSQL. `.env` and `.env.*` are gitignored (only placeholder `.env.example` is tracked); `LLM_API_KEY`, `DATABASE_URL`, and `JWT_SECRET` are strictly server-only.
- **Per-user isolation:** All cart, address, order, confirmation, and conversation queries scope by authenticated `userId` (closure-bound `McpUserContext` on `/mcp`). No REST endpoint or MCP tool accepts `userId`, `price`, `totalInr`, or `role`.
- **Dietary & allergen protections:** Enforced in `dietary-guardrail.service.ts` on cart add, quantity increase, preview, and placement; normalizes allergen strings and rejects unknown/non-array allergen data.
- **Server-side pricing & honest ETA:** Prices, GST (`5%`), delivery fee (`₹40`), and totals are recomputed server-side from database records. Missing coordinates return `status: "unavailable"`.
- **Single-use confirmation gates:** `preview_order` stores only the SHA-256 hash of a 32-byte token (5-minute TTL) bound to `cartId`, `cartVersion`, and `expectedTotalInr`. Any cart mutation invalidates pending confirmations. `mcp-bridge.ts` blocks same-turn `preview_order` → `place_order` and requires explicit confirmation intent.
- **High-value approval (`> ₹2,000`):** Requires a separate human-only REST call (`POST /api/orders/high-value-approval`) producing a second SHA-256 hashed token checked with `crypto.timingSafeEqual`. No MCP tool can self-approve.
- **Prompt-injection & HTTP hardening:** Untrusted dataset text is explicitly framed as data in system prompt, MCP instructions, and tool descriptions, while real safety is enforced deterministically in backend code. Express enables `helmet()`, disables `x-powered-by`, enforces strict `CORS_ORIGIN`, caps JSON bodies at `1mb`, hides stack traces in production, and redacts sensitive tool-trace arguments (`confirmationId`, `highValueApprovalToken`, `authorization`).

---

## 12. Limitations and Future Scope

- **In-memory rate limiting:** `agent/rate-limiter.ts` stores per-user timestamps in an in-process `Map` (no Redis). Limits reset on restart and are not shared across multiple replicas.
- **Unauthenticated demo token endpoint:** `POST /api/eval/token` intentionally has no auth or rate limit for evaluator/demo onboarding; public production use would require gating or rate limiting it.
- **In-process order simulator:** Runs via `setInterval` inside the backend server process; orders only advance while the process is awake, and multiple replicas would poll the same rows (row locks prevent illegal transitions).
- **Hosting cold starts & SSE streaming:** Free-tier Render sleep/cold starts can add latency or interrupt streams (interrupted turns are saved with an interruption notice).
- **Client polling:** Active orders poll `GET /api/orders` every 4 seconds instead of using WebSockets or push streams.
- **Unavailable token metrics:** Exact LLM API token counts/costs are not extracted from SSE (`unavailable_from_sse`).
- **Session storage & regex parsers:** JWTs live in `sessionStorage` rather than `HttpOnly` cookies, and explicit budget/confirmation parsing in `budget-parser.ts` uses deterministic regexes.
- **No IaC or payment gateway:** Deployment configs are dashboard-managed, and checkout simulates order fulfillment without real payment processing.

**Future scope:** Distributed Redis rate limiting, gating/rate-limiting `POST /api/eval/token`, `HttpOnly` cookie sessions, real-time SSE/WebSocket order updates, provider token/cost telemetry persistence, checked-in IaC (`render.yaml` / `vercel.json`), and payment/restaurant-portal integrations.

---

## 13. Competition Submission Notes

### Required 8 MCP Tools (`POST /mcp`, Exact Names)

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

*(Natural-language cart edit helpers `rest_update_cart_item`, `rest_remove_cart_item`, and `rest_clear_cart` live exclusively in the agent bridge as loopback REST actions tagged `source: "rest_cart"`, keeping `/mcp` frozen at strictly 8 tools.)*

### Required Endpoints

| Group | Endpoints |
| :--- | :--- |
| **Health** | `GET /api/health` |
| **Auth & Eval** | `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/eval/token` |
| **Addresses** | `GET /api/addresses`, `POST /api/addresses` |
| **Catalog** | `GET /api/restaurants`, `GET /api/restaurants/:restaurantId`, `GET /api/restaurants/:restaurantId/menu` |
| **Cart** | `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:itemId`, `DELETE /api/cart/items/:itemId`, `DELETE /api/cart` |
| **Orders** | `POST /api/orders/preview`, `POST /api/orders/high-value-approval`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:orderId`, `POST /api/orders/:orderId/cancel` |
| **Conversations & SSE** | `POST /api/conversations`, `GET /api/conversations`, `GET /api/conversations/:conversationId`, `DELETE /api/conversations/:conversationId`, `POST /api/conversations/:conversationId/messages`, `POST /api/conversations/:conversationId/confirm-order` |
| **MCP** | `POST /mcp` (stateless Streamable HTTP; `GET /mcp` and `DELETE /mcp` return `405`) |

### Connect with MCP Inspector

1. Obtain a Bearer JWT from `POST <backend-url>/api/eval/token`.
2. Run `npx @modelcontextprotocol/inspector`.
3. Select **Streamable HTTP**, URL `<backend-url>/mcp`, and header `Authorization: Bearer <TOKEN>`.

For full technical details, see [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).
