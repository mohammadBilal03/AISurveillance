# SentinelAI — AI-Powered Surveillance Platform

An AI-powered city-scale CCTV intelligence platform for detecting, tracking, and re-identifying people, vehicles, and objects across camera networks.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000/8080)
- `pnpm --filter @workspace/surveillance-ui run dev` — run the frontend (Vite)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string, `SESSION_SECRET`

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React 19 + Vite, TanStack Query, Wouter, Tailwind v4, shadcn/ui, Leaflet (react-leaflet)
- API: Express 5, Pino logging
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)
- Container: Docker + docker-compose + nginx

## Where things live

- `lib/api-spec/openapi.yaml` — OpenAPI spec (source of truth for all routes and schemas)
- `lib/api-spec/orval.config.ts` — Orval codegen config (collision fix: no separate `schemas` output)
- `lib/api-zod/src/generated/api.ts` — Generated Zod schemas (import in API server)
- `lib/api-client-react/src/generated/api.ts` — Generated React Query hooks (import in frontend)
- `lib/db/src/schema/` — Drizzle schema tables: cameras, videos, entities, detections
- `artifacts/api-server/src/routes/` — All Express route handlers
- `artifacts/api-server/src/lib/ai-processor.ts` — AI simulation (swap in real YOLOv8 here)
- `artifacts/surveillance-ui/src/pages/` — All React pages (dashboard, cameras, videos, entities, map)
- `Dockerfile` + `docker-compose.yml` — Container setup (nginx reverse proxy + API + PostgreSQL)
- `README.md` — Full API reference, schema docs, architecture, and YOLOv8 swap-in guide

## Architecture decisions

- **Contract-first OpenAPI**: `lib/api-spec/openapi.yaml` is source of truth; Orval generates typed React Query hooks and Zod schemas. No manual drift.
- **db.execute().rows pattern**: With `drizzle-orm/node-postgres`, `db.execute(sql\`...\`)` returns a `QueryResult` object — always use `.rows[0]` to access results, NOT array destructuring.
- **Re-ID via stable UUIDs**: Each entity gets a stable `reidId` (UUID prefix) at detection time. Cross-camera matching appends detections to the same entity and updates `lastSeenAt`.
- **Async AI processing**: `POST /videos/:id/process` returns 202 immediately; AI simulation runs in background, writing progress to DB. Frontend polls via query invalidation.
- **Always-dark theme**: CSS uses `hsl(222 28% 7%)` background (deep navy), `hsl(186 100% 42%)` primary (electric cyan). No light mode.

## Product

- **Command Center**: Live stats, real-time activity feed, entity breakdown chart, hourly detection heatmap
- **Camera Registry**: Register, edit, delete cameras with GPS coordinates and stream URLs
- **Video Ingestion**: Register video files, trigger AI processing, monitor progress bars
- **Entity Search**: Filter/search detected entities (person/vehicle/object) with cross-camera stats
- **Entity Detail**: Full movement track, cross-camera sighting timeline, inline label editing
- **Live Map**: Leaflet map (OpenStreetMap) with entity positions, camera status markers, movement path polylines

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- **db.execute() returns QueryResult, not array**: Always use `result.rows[0]` — never `const [row] = await db.execute(...)`
- **Orval collision fix**: Do NOT add `schemas: { path: "...", type: "typescript" }` to the zod orval config. The zod output already generates schemas. Adding the TypeScript output causes naming collisions.
- **Leaflet CSS**: Must be imported dynamically inside the `useEffect` that initializes the map — or at the top of the map component — before calling `L.map()`
- **Leaflet default icon**: Must call `L.Icon.Default.mergeOptions()` with proper `iconUrl`/`iconRetinaUrl`/`shadowUrl` before creating any markers, or markers render as broken images
- **API base path**: Server handles full `/api` path prefix (set in `app.ts`). Client uses relative `/api` URLs — do not add Vite proxy configs.

## Pointers

- See `README.md` for full API reference, DB schema, and YOLOv8 swap-in guide
- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
