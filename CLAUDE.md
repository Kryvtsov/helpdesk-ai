# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Key conventions

- Use **Bun** as the runtime and package manager — not npm/yarn/pnpm. Install with `bun install`, add deps with `bun add`, run scripts with `bun run <script>`. The server runs directly on Bun (`bun --hot src/index.ts`), no separate Node runtime.
- Use **TypeScript** throughout, in both `client/` and `server/` — no plain `.js` source files.
- Use the **context7 MCP server** to fetch up-to-date documentation for any library, framework, SDK, or CLI in this stack (React, Vite, Express 5, Prisma, the Anthropic/Claude API, SendGrid/Mailgun, Tailwind, React Router, etc.) before implementing against it — training data can be stale, especially for Express 5 and the Claude API. Resolve the library ID first, then query docs for the specific API surface you're about to use.

## Project overview

An AI-powered ticket management system: receives support emails, auto-classifies and summarizes them, drafts AI-suggested replies grounded in a knowledge base, and gives agents a dashboard to manage tickets. See `project-scope.md` for full feature/domain scope (ticket statuses, categories, user roles) and `implementation-plan.md` for the phased build-out (auth → user management → ticket CRUD → AI features → email integration → dashboard).

**Current state:** early scaffold only — client and server boilerplate exist, but there is no database schema, no Prisma setup, no routes beyond `/api/health`, and no UI beyond the default Vite template. Consult `implementation-plan.md` to see what phase is next before assuming functionality exists.

## Architecture

Bun workspace monorepo with two packages:

- `client/` — React 19 + TypeScript, built with Vite. Dev server runs at `http://localhost:5173` and proxies `/api/*` to the server (see `client/vite.config.ts`).
- `server/` — Express 5 + TypeScript, run directly on Bun (no separate transpile step in dev). Entry point: `server/src/index.ts`. Listens on `PORT` (default 3001), CORS-restricted to `CLIENT_ORIGIN` (default `http://localhost:5173`).

Per `tech-stack.md`, the intended full stack (not all present yet) is:

- **Auth:** database-backed sessions (not JWT)
- **Database:** PostgreSQL via Prisma ORM
- **AI:** Claude API (Anthropic) for classification, summaries, and suggested replies
- **Email:** SendGrid or Mailgun for outbound replies and inbound webhooks
- **Deployment:** Docker + a cloud provider

Env vars are per-package `.env` files (see `server/.env.example`), not a root `.env`.

### TypeScript configuration

- `server/tsconfig.json` runs in `strict` mode with `noUncheckedIndexedAccess` and `noImplicitOverride` — indexed array/object access is typed possibly-`undefined`, so guard before use.
- `client/tsconfig.app.json` targets ES2023/DOM, uses `verbatimModuleSyntax` (type-only imports must use `import type`) and `erasableSyntaxOnly`, and enforces `noUnusedLocals`/`noUnusedParameters`.
- Both packages use `moduleResolution: bundler` and allow importing `.ts` extensions directly.
- Neither `tsc` build ever emits JS for the client (`noEmit: true`) — Vite/Bun handle transpilation; `tsc` is purely a type checker there.

### Client

- Entry: `client/src/main.tsx` → `client/src/App.tsx`. Currently just the Vite/React starter (renders a heading and pings `/api/health`).
- Linting is via `oxlint` (`client/.oxlintrc.json`), not ESLint — it enables the `react`, `typescript`, and `oxc` plugins with `react/rules-of-hooks` as an error.
- No routing, state management, or component library is wired up yet, despite `tech-stack.md` calling for React Router and Tailwind — add them when the corresponding implementation-plan phase is reached.

### Server

- Entry: `server/src/index.ts`. Currently just Express + `cors` + a JSON body parser and a single `/api/health` route.
- No database client, ORM, auth middleware, or additional routes exist yet — `tech-stack.md` specifies Prisma/PostgreSQL and session-based auth, but neither is set up.

## Commands

Run from the repo root (Bun workspaces):

```bash
bun install                # install all workspace deps

bun run dev:client         # start Vite dev server (client)
bun run dev:server         # start Express server with hot reload (server)

bun run build:client       # tsc -b && vite build
bun run build:server       # bun build → server/dist
```

Client-only (`cd client`):

```bash
bun run lint       # oxlint
bun run preview    # preview production build
```

Server-only (`cd server`):

```bash
bun run typecheck  # tsc --noEmit
bun run start      # run built dist/index.js
```

No test suite is configured yet in either package.