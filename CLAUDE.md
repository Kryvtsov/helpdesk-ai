# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Key conventions

- Use **Bun** as the runtime and package manager — not npm/yarn/pnpm. Install with `bun install`, add deps with `bun add`, run scripts with `bun run <script>`. The server runs directly on Bun (`bun --hot src/index.ts`), no separate Node runtime.
- Use **TypeScript** throughout, in both `client/` and `server/` — no plain `.js` source files.
- Use the **context7 MCP server** to fetch up-to-date documentation for any library, framework, SDK, or CLI in this stack (React, Vite, Express 5, Prisma, the Anthropic/Claude API, SendGrid/Mailgun, Tailwind, React Router, etc.) before implementing against it — training data can be stale, especially for Express 5 and the Claude API. Resolve the library ID first, then query docs for the specific API surface you're about to use.

## Project overview

An AI-powered ticket management system: receives support emails, auto-classifies and summarizes them, drafts AI-suggested replies grounded in a knowledge base, and gives agents a dashboard to manage tickets. See `project-scope.md` for full feature/domain scope (ticket statuses, categories, user roles) and `implementation-plan.md` for the phased build-out (auth → user management → ticket CRUD → AI features → email integration → dashboard).

**Current state:** phases 1–2 (setup, authentication) are built: PostgreSQL + Prisma, Better Auth email/password login with database sessions, a login page, and protected client routes. Phase 3 (user management) has only started: `/users` is an admin-only page with just a heading, with no user API behind it. There are no ticket, AI, or email features yet, and the home page is a placeholder. Playwright e2e tests cover authentication and role-based access; there are no unit tests. The checkboxes in `implementation-plan.md` are not kept up to date, so check the code before assuming something is or isn't done.

## Architecture

Bun workspace monorepo with two packages:

- `client/` — React 19 + TypeScript, built with Vite. Dev server runs at `http://localhost:5173` and proxies `/api/*` to the server, or to `API_PROXY_TARGET` if set (see `client/vite.config.ts`).
- `server/` — Express 5 + TypeScript, run directly on Bun (no separate transpile step in dev). Entry point: `server/src/index.ts`. Listens on `PORT` (default 3001), CORS-restricted to `CLIENT_ORIGIN` (default `http://localhost:5173`).

Stack (see `tech-stack.md`):

- **Auth (in place):** Better Auth with database-backed sessions (not JWT)
- **Database (in place):** PostgreSQL via Prisma 7 with the `@prisma/adapter-pg` driver adapter
- **AI (planned):** Claude API (Anthropic) for classification, summaries, and suggested replies
- **Email (planned):** SendGrid or Mailgun for outbound replies and inbound webhooks
- **Deployment (planned):** Docker + a cloud provider

The repo root also holds the Playwright setup: `playwright.config.ts`, `e2e/`, and a `tsconfig.json` that covers only those.

Env vars are per-package `.env` files (see `server/.env.example`), not a root `.env`. Tests use `server/.env.test`.

### TypeScript configuration

- `server/tsconfig.json` runs in `strict` mode with `noUncheckedIndexedAccess` and `noImplicitOverride` — indexed array/object access is typed possibly-`undefined`, so guard before use.
- `client/tsconfig.app.json` runs in `strict` mode, targets ES2023/DOM, uses `verbatimModuleSyntax` (type-only imports must use `import type`) and `erasableSyntaxOnly`, and enforces `noUnusedLocals`/`noUnusedParameters`.
- The client uses TypeScript 6 and the server 5.9. Keep `strict` explicit in the client config: it is off by default before 6.0, and without it Better Auth's session type becomes `never` (`Property 'user' does not exist on type 'never'`) in editors that use the older version.
- Both packages use `moduleResolution: bundler` and allow importing `.ts` extensions directly.
- Neither `tsc` build ever emits JS for the client (`noEmit: true`) — Vite/Bun handle transpilation; `tsc` is purely a type checker there.

### Client

- Entry: `client/src/main.tsx` (`BrowserRouter`) → `client/src/App.tsx` (routes). Pages live in `src/pages/`.
- Authenticated pages go inside the `ProtectedLayout` route, and admin-only pages inside the `AdminRoute` route nested in it (see Authentication).
- UI: Tailwind v4 (configured in `src/index.css`, no config file) and shadcn/ui components in `src/components/ui/`, built on Base UI rather than Radix. Prefer these components and the theme tokens (`text-foreground`, `bg-muted`, …) over hand-styled elements. `src/index.css` also holds global rules for pointer cursors and Chrome autofill.
- Forms: `react-hook-form` + `zod` via `zodResolver`; see `src/pages/LoginPage.tsx` for the pattern.
- `@/` is an alias for `client/src/`, defined in both the tsconfigs and `vite.config.ts`.
- Linting is via `oxlint` (`client/.oxlintrc.json`), not ESLint — it enables the `react`, `typescript`, and `oxc` plugins with `react/rules-of-hooks` as an error.

### Server

- Entry: `server/src/index.ts`. Routes: `/api/auth/*` (Better Auth) and `/api/health` (also checks the database). The Better Auth handler must stay mounted **before** `express.json()`.
- `src/env.ts` validates settings at startup and throws if they are unsafe. Import `CLIENT_ORIGIN`, `BETTER_AUTH_SECRET`, and `isProduction` from it instead of reading `process.env`.
- `src/middleware/errorHandler.ts` turns errors into generic JSON without stack traces. Keep it registered after all routes.
- `src/db.ts` exports the shared `prisma` client. The generated client is in `src/generated/prisma` — import from there, not `@prisma/client`.

## Authentication

Better Auth with email/password only, and sessions stored in PostgreSQL. There is no OAuth, email verification, password reset, or 2FA.

**Request flow:** browser → same-origin `/api/auth/*` → Vite proxy → Express → Better Auth handler → Prisma. The session is an `httpOnly`, `SameSite=Lax` cookie, so client code never handles tokens.

### Server side

- `server/src/auth.ts` — the Better Auth config. `trustedOrigins` comes from `CLIENT_ORIGIN`; auth requests from other origins are rejected.
- `server/src/index.ts` — mounts the handler at `/api/auth/{*any}`. It must stay **before** `express.json()`, or auth requests hang. CORS uses `credentials: true`.
- `server/src/middleware/requireAuth.ts` — returns 401 `{ error: "Unauthorized" }` without a session, otherwise sets `req.session` (`{ user, session }`). No route uses it yet; add it to every new protected route:

  ```ts
  app.get("/api/tickets", requireAuth, handler); // role: req.session?.user.role
  ```

- Tables: `user`, `session`, `account` (password hashes, `providerId: "credential"`), `verification`. Don't rename their columns; Better Auth expects them.
- Settings not overridden in `auth.ts` use Better Auth's defaults, including 7-day sessions (renewed at most once a day while in use), and 8–128 character passwords.
- Rate limiting is on only when `NODE_ENV` is `production`, which `bun run start` sets (sign-in: 3 attempts per 10 seconds per IP, kept in memory). The IP comes from the `x-client-ip` header, which `index.ts` always overwrites with `req.ip` so clients can't spoof it. Behind a reverse proxy, set Express's `trust proxy` to match it, or all users share one limit.

### Roles

- `user.role` is the Prisma enum `Role`: `admin` or `agent`, defaulting to `agent` in Better Auth. The database column has no default, so direct Prisma inserts must set it.
- It is declared with `input: false`, so clients can't set it. If roles change, update `schema.prisma`, `server/src/auth.ts`, and `client/src/lib/auth-client.ts` together.
- Admin-only API routes must use `requireAdmin` (`server/src/middleware/requireAdmin.ts`) after `requireAuth`; it returns 403 `{ error: "Forbidden" }` to non-admins. No route uses it yet: `app.get("/api/users", requireAuth, requireAdmin, handler)`.
- In the client, `AdminRoute` and the admin-only "Users" link in `NavBar` are UX only and don't protect data.

### Creating users

Public sign-up is off (`disableSignUp: true`), which also blocks `auth.api.signUpEmail`. The only built-in way to create a user today is `bun run db:seed-admin` (admins only; there is no script for agents), which reads `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_NAME`, and exits with an error if the email already exists.

`server/src/scripts/seed-admin.ts` is the pattern for creating users in code: one `user` row plus one `account` row with `providerId: "credential"`, `accountId` equal to the user's id, and a password hashed with `hashPassword` from `better-auth/crypto`. Store emails in **lowercase**, because sign-in lowercases the email before looking it up. The seed script does this itself, and requires a 12–128 character `ADMIN_PASSWORD`.

### Client side

- `client/src/lib/auth-client.ts` exports `useSession`, `signIn`, and `signOut`. It sets no `baseURL`, so requests stay same-origin.
- `signIn.email()` and `signOut()` return `{ error }` for server errors but can throw on network failure, so handle both (see `LoginPage.tsx` and `NavBar.tsx`).
- `signOut` is a wrapper: always import it from this file rather than calling `authClient.signOut()`. After a successful sign-out it clears the `useSession` data through Better Auth's `$store`. Without that, the old session stays until the next `get-session` succeeds, and `LoginPage` redirects back to `/`. Re-run the sign-out tests after upgrading `better-auth`.
- `ProtectedLayout.tsx` shows a loading state, redirects to `/login` without a session, and otherwise renders `NavBar` and the page. This is for UX only; the server must still protect its data.
- `AdminRoute.tsx` redirects non-admins to `/`. It must be nested inside `ProtectedLayout`, which handles the loading and signed-out states.
- `LoginPage.tsx` always goes to `/` after sign-in. `ProtectedLayout` passes the original location in `state.from`, but it isn't used yet.

### Environment variables (`server/.env`)

- `BETTER_AUTH_SECRET` — required, at least 32 characters; the server won't start without it. Generate with `openssl rand -base64 32`. Never commit it.
- `BETTER_AUTH_URL` — the server's URL (`http://localhost:3001` in dev). Must be the public `https://` URL in production, or the server won't start.
- `CLIENT_ORIGIN` — the client's URL, used for both CORS and `trustedOrigins`. Required in production.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` — used only by the seed script.

### Versions and troubleshooting

- Keep `better-auth` (client and server) and `@better-auth/prisma-adapter` on the same version, and upgrade them together. A 1.7.1 / 1.7.25 mix made every login fail with "Invalid email or password" despite correct credentials.
- `account.issuer` is a leftover from 1.7.0–1.7.2. It is optional and unused: don't write to it or make it required.
- Restart the dev server after upgrading packages; hot reload does not pick them up.
- For a 401 on login, check the server log: the API gives the same message for every cause, but the log says "User not found", "Password not found", or "Invalid password".
- The root `package.json` pins patched `body-parser` and `proxy-addr` with `overrides`, because Express's own ranges allow vulnerable versions.
- Better Auth skills are in `.claude/skills/` (best practices, security, email/password, organizations, 2FA).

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
bun run start      # run built dist/index.js in production mode

bun run db:migrate --name <name>  # create and apply a migration (dev)
bun run db:generate               # regenerate the Prisma client
bun run db:studio                 # browse the database
bun run db:seed-admin             # create the initial admin user
```

## End-to-end testing

Always use the `e2e-test-writer` agent to write, extend, or fix Playwright tests, instead of writing them in the main conversation. This is a standing request to use that agent, so there is no need to ask first.

- Tell it which feature or flow to cover, which roles matter, and any behavior that isn't clear from the code. It starts without the conversation's context.
- Use it after building or changing a user-facing flow when the user asks for tests. Don't add tests nobody asked for.
- Run one at a time: test runs share ports and a database.
- It doesn't change application code. If it reports a bug, tell the user, fix the bug in the main conversation if they want that, then run the tests again.
- Pass on its actual test results, including failures and anything it left untested.

To only run the existing tests, use `bun run test:e2e` from the repo root; no agent is needed. It can't start while another run or the Playwright UI (`bun run test:e2e:ui`) is open; if that is the user's, ask them to close it instead of stopping it. Setup steps, test database details, and test conventions are in `.claude/agents/e2e-test-writer.md`. Keep them there rather than in this file.
