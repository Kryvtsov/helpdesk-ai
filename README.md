# Helpdesk AI

AI-powered ticket management system. See `project-scope.md`, `tech-stack.md`, and `implementation-plan.md`.

## Structure

- `client/` — React + TypeScript, built with Vite
- `server/` — Express + TypeScript, run on Bun

## Getting started

```bash
bun install

# copy server env
cp server/.env.example server/.env

# run both (separate terminals)
bun run dev:server
bun run dev:client
```

Client runs at `http://localhost:5173` and proxies `/api/*` requests to the server at `http://localhost:3001`.