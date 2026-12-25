# Twiggy Genie — Architecture

## 1. Overview

Twiggy Genie is designed around three clearly separated logical components housed inside a single TypeScript monorepo:

1. **Twiggy Commerce API** (`apps/server/src/{routes,controllers,services,repositories}`)
2. **Twiggy MCP Server** (`apps/server/src/mcp`)
3. **Genie AI Web Application** (`apps/web`)

All three rely on **`@twiggy-genie/shared`** (`packages/shared`) as the single source of truth for Zod validation schemas, TypeScript contracts, constants, and operational error classes.

```text
+-------------------------------------------------------------------+
|                     Genie AI Web Application                      |
|           Next.js App Router + React + Vercel AI SDK              |
|               (Configurable LLM Provider Adapter)                 |
+-------------------------------+-----------------------------------+
                                |
          +---------------------+---------------------+
          | (MCP tool calls)                          | (REST / Auth)
          v                                           v
+---------------------------+           +---------------------------+
|    Twiggy MCP Server      |           |    Twiggy Commerce API    |
|  apps/server/src/mcp/     |           |  routes -> controllers    |
|  (External AI clients     |           +-------------+-------------+
|   & Genie use same tools) |                         |
+-------------+-------------+                         |
              |                                       v
              +-------------------------> +---------------------------+
                                          |     Domain Services       |
                                          | apps/server/src/services/ |
                                          +-------------+-------------+
                                                        |
                                                        v
                                          +---------------------------+
                                          |       Repositories        |
                                          |apps/server/src/repositories|
                                          +-------------+-------------+
                                                        |
                                                        v
                                          +---------------------------+
                                          |  PostgreSQL via Prisma    |
                                          +---------------------------+
```

## 2. Component Responsibilities

### Twiggy Commerce API

- Exposes authenticated REST endpoints for user profiles, restaurant discovery, menus, carts, and order lifecycle.
- Controllers handle HTTP parsing/serialization only; business logic belongs in `services/`; database queries belong in `repositories/` using Prisma.
- Uses centralized middleware for request logging, 404 handling, and structured error serialization (`error-handler.ts`).

### Twiggy MCP Server

- Built using the official `@modelcontextprotocol/sdk` TypeScript SDK.
- Lives in `apps/server/src/mcp/` and may run in the same Node.js process as the Commerce API to simplify local development and deployment.
- **Strict boundary**: MCP handlers must NOT duplicate business logic or query Prisma directly. They validate tool inputs/outputs with `@twiggy-genie/shared` schemas and invoke the same domain `services/` used by the REST API.
- **Parity guarantee**: The Genie AI web application will interact with commerce capabilities through the exact same MCP tool definitions exposed to external AI clients.

### Genie AI Web Application

- Next.js App Router frontend with React, TypeScript, Tailwind CSS, shadcn/ui, and Lucide icons.
- Integrates with the Vercel AI SDK using a configurable LLM provider (`LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`).
- Never stores secrets in `NEXT_PUBLIC_*` variables.

### Order Simulator (Planned)

- `apps/server/src/simulator/` will drive deterministic, configurable order status progression separate from HTTP controllers and MCP transport code.

## 3. Shared Package (`@twiggy-genie/shared`)

All contracts are defined once as Zod schemas and exported alongside inferred TypeScript types:

- `constants/` — API routes, HTTP status codes, error codes, dietary tags, order statuses, LLM providers, and planned MCP tool names.
- `schemas/common.schema.ts` — UUIDs, currency (`INR`), pagination, health response, API success/error envelopes.
- `schemas/user.schema.ts` — User profile, dietary preferences, Indian postal-code addresses, auth request/response contracts.
- `schemas/catalog.schema.ts` — Restaurants, dishes, customization groups/options.
- `schemas/order.schema.ts` — Cart items, price breakdowns, carts, order requests, orders.
- `schemas/mcp.schema.ts` — MCP tool result envelope and input/output schemas for planned commerce tools.
- `utils/errors.ts` — `AppError` hierarchy (`ValidationError`, `BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `InternalServerError`).

## 4. Configuration & Security

- All runtime configuration is validated at startup with Zod (`apps/server/src/config/env.ts` and `apps/web/lib/env.ts`).
- Invalid values fail fast with explicit field-level errors.
- No secrets, API keys, database passwords, or JWT signing keys are ever hardcoded.
- `DATABASE_URL` and `JWT_SECRET` are strictly required when `NODE_ENV=production`.
- Unexpected server errors are logged server-side and never leak stack traces in HTTP responses.

## 5. Module System & Builds

- `@twiggy-genie/shared` and `@twiggy-genie/server` run as native Node.js ESM (`"type": "module"`, `NodeNext` resolution).
- `@twiggy-genie/web` uses Next.js bundler resolution with `transpilePackages: ['@twiggy-genie/shared']`.
- Root `pnpm build` compiles workspaces in topological dependency order (`shared` before `server` and `web`).

## 6. Deployment Notes

- Local development runs the backend on port `4000` and frontend on port `3000`.
- Production builds produce compiled JavaScript in `apps/server/dist` (`pnpm --filter @twiggy-genie/server start`) and a Next.js production build in `apps/web/.next` (`pnpm --filter @twiggy-genie/web start`).
- The backend exposes `GET /api/health` for liveness probes and handles `SIGINT`/`SIGTERM` for graceful shutdown.

## 7. Implementation Status

**Implemented in this foundation step:**

- Monorepo workspace, strict TypeScript configs, ESLint, Prettier, Vitest setup
- `@twiggy-genie/shared` contract schemas, inferred types, constants, and error classes
- Backend Express app, Zod environment validation, structured logger, global error handling, graceful shutdown, `GET /api/health`, and Prisma schema scaffold
- Frontend Next.js App Router scaffold, Tailwind CSS v4, shadcn/ui setup, error boundaries, and placeholder landing page
- Server integration & env validation tests

**Not yet implemented (next milestones):**

- Prisma database models and migrations
- Authentication routes (JWT + bcrypt)
- Restaurants, menus, carts, and orders APIs
- MCP server tools and transports
- Order lifecycle simulator
- Genie AI chat/ordering UI and LLM provider integration
