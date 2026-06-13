# SentinelAI

> AI-powered city-scale CCTV surveillance and investigation platform.

SentinelAI ingests video footage from networked cameras, runs AI-powered object detection and cross-camera re-identification, and presents a command-center dashboard for investigative teams. Analysts can track suspects, vehicles, and objects across the entire camera network, visualize movement paths on a live map, and build case timelines.

---

## Screenshots

| Command Center | Live Map |
|---|---|
| Dashboard with live stats, activity feed, and detection chart | Leaflet map with entity positions and camera markers |

| Entity Search | Video Ingestion |
|---|---|
| Filterable grid of tracked entities | Ingest video files and trigger AI processing |

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                        Client Browser                            │
│               React 19 + Vite  (surveillance-ui)                 │
│                                                                  │
│  Command Center │ Live Map │ Entities │ Cameras │ Video Feed     │
│  TanStack Query │ Wouter routing │ Leaflet │ shadcn/ui           │
└─────────────────────────────┬────────────────────────────────────┘
                              │  HTTP  /api/*
┌─────────────────────────────▼────────────────────────────────────┐
│                    Express 5 API Server                           │
│                                                                  │
│  /api/cameras        — camera CRUD                               │
│  /api/videos         — video ingestion + AI processing trigger   │
│  /api/entities       — entity search, tracks, sightings          │
│  /api/map/*          — entity positions, polylines, camera geo   │
│  /api/stats/*        — dashboard stats, activity feed, charts    │
│                                                                  │
│  Zod validation (drizzle-zod) · Pino structured logging          │
└─────────────────────────────┬────────────────────────────────────┘
                              │
┌─────────────────────────────▼────────────────────────────────────┐
│                  PostgreSQL 16 + Drizzle ORM                      │
│                                                                  │
│  cameras  ·  videos  ·  entities  ·  detections                  │
└─────────────────────────────┬────────────────────────────────────┘
                              │
┌─────────────────────────────▼────────────────────────────────────┐
│               AI Processor  (async, background)                   │
│                                                                  │
│  simulateProcessing() — synthetic YOLOv8-style detection         │
│  Cross-camera Re-ID via stable reid_id per entity                │
│  Swap in real model: artifacts/api-server/src/lib/ai-processor   │
└──────────────────────────────────────────────────────────────────┘
```

### Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 7, TanStack Query v5, Wouter, Tailwind CSS v4, shadcn/ui, Leaflet / react-leaflet |
| Backend | Node.js 24, Express 5, Zod, Pino |
| Database | PostgreSQL 16, Drizzle ORM |
| API Contracts | OpenAPI 3.1 spec → Orval codegen (React Query hooks + Zod schemas) |
| Monorepo | pnpm workspaces |
| Container | Docker multi-stage build, docker-compose, nginx |

### Monorepo Layout

```
.
├── artifacts/
│   ├── api-server/          # Express API (port 5000/8080)
│   │   └── src/
│   │       ├── routes/      # cameras, videos, entities, map, stats
│   │       ├── lib/
│   │       │   └── ai-processor.ts   ← swap in real YOLOv8 here
│   │       └── app.ts
│   └── surveillance-ui/     # React + Vite frontend (port 18692 dev)
│       └── src/
│           └── pages/       # dashboard, cameras, videos, entities, entity-detail, map
├── lib/
│   ├── api-spec/            # openapi.yaml (source of truth) + orval config
│   ├── api-zod/             # generated Zod schemas (used by API server)
│   ├── api-client-react/    # generated React Query hooks (used by UI)
│   └── db/                  # Drizzle schema + migrations
├── Dockerfile
├── docker-compose.yml
└── nginx.conf
```

---

## Database Schema

### `cameras`
| Column | Type | Description |
|---|---|---|
| id | serial PK | |
| name | text | Human-readable name |
| location | text | Location description |
| latitude | real | GPS latitude |
| longitude | real | GPS longitude |
| stream_url | text | RTSP/HLS stream URL |
| status | varchar(20) | `active` \| `inactive` \| `error` |

### `videos`
| Column | Type | Description |
|---|---|---|
| id | serial PK | |
| camera_id | int FK → cameras | |
| filename | text | Original filename |
| file_path | text | Server file path |
| duration_seconds | int | Video length |
| recorded_at | timestamp | When footage was captured |
| status | text | `pending` \| `processing` \| `completed` \| `failed` |
| processing_progress | int | 0–100 |
| error_message | text | Error detail if failed |

### `entities`
| Column | Type | Description |
|---|---|---|
| id | serial PK | |
| type | text | `person` \| `vehicle` \| `object` |
| reid_id | text UNIQUE | Cross-camera re-identification hash |
| label | text | Investigator-assigned label |
| notes | text | Case notes |
| first_seen_at | timestamp | Earliest detection time |
| last_seen_at | timestamp | Latest detection time |

### `detections`
| Column | Type | Description |
|---|---|---|
| id | serial PK | |
| video_id | int FK → videos | |
| entity_id | int FK → entities | |
| entity_type | text | Denormalized type |
| frame_timestamp | timestamp | UTC time of the frame |
| latitude | real | GPS-projected latitude |
| longitude | real | GPS-projected longitude |
| confidence | real | 0.0–1.0 model confidence |
| bbox | text JSON | `{x, y, w, h}` bounding box in pixels |

---

## REST API Reference

All endpoints are prefixed with `/api`.

### Health

```
GET /api/healthz
```
Response: `{ "status": "ok", "ts": "..." }`

---

### Cameras

#### List cameras
```http
GET /api/cameras
```
Response: `Camera[]`

#### Register camera
```http
POST /api/cameras
Content-Type: application/json

{
  "name": "Times Square North",
  "location": "42nd St & 7th Ave",
  "latitude": 40.758,
  "longitude": -73.9855,
  "streamUrl": "rtsp://cam.example.com/stream",
  "status": "active"
}
```

#### Get / Update / Delete camera
```http
GET    /api/cameras/:id
PATCH  /api/cameras/:id   { "name": "...", "status": "inactive" }
DELETE /api/cameras/:id
```

---

### Videos

#### List videos
```http
GET /api/videos?cameraId=1&status=completed&limit=50&offset=0
```

#### Ingest video
```http
POST /api/videos
Content-Type: application/json

{
  "cameraId": 1,
  "filename": "cam1_20260612.mp4",
  "filePath": "/data/recordings/cam1_20260612.mp4",
  "durationSeconds": 3600,
  "recordedAt": "2026-06-12T08:00:00Z"
}
```

#### Trigger AI processing
```http
POST /api/videos/:id/process
```
Returns `202 Accepted`:
```json
{
  "videoId": 5,
  "status": "processing",
  "startedAt": "2026-06-12T10:30:00.000Z",
  "estimatedSeconds": 18
}
```
Processing runs in the background. Poll `GET /api/videos/:id` and watch `processingProgress` (0–100) and `status`.

#### Get detections for video
```http
GET /api/videos/:id/detections?entityType=person
```

---

### Entities

#### Search entities
```http
GET /api/entities?type=person&query=Suspect&startTime=2026-06-12T00:00:00Z&limit=50
```
Query params: `type`, `query` (label search), `startTime`, `endTime`, `limit`, `offset`

#### Get entity
```http
GET /api/entities/:id
```

#### Update entity label / notes
```http
PATCH /api/entities/:id
Content-Type: application/json

{ "label": "Suspect A", "notes": "Spotted near Times Square at 10:30" }
```

#### Get movement track
```http
GET /api/entities/:id/tracks
```
Returns GPS track points ordered by time:
```json
[
  {
    "timestamp": "2026-06-12T10:15:00.000Z",
    "latitude": 40.758,
    "longitude": -73.9855,
    "cameraId": 3,
    "cameraName": "Times Square Camera 3",
    "confidence": 0.91
  }
]
```

#### Get cross-camera sightings
```http
GET /api/entities/:id/sightings
```

---

### Map

#### Entity last-known positions
```http
GET /api/map/entities?type=person&startTime=2026-06-12T00:00:00Z
```

#### Movement polylines (for multiple entities)
```http
GET /api/map/tracks?entityIds=1,2,3&startTime=...&endTime=...
```

#### Camera positions with status
```http
GET /api/map/cameras
```

---

### Stats

#### Dashboard summary
```http
GET /api/stats/dashboard
```
```json
{
  "totalCameras": 5,
  "activeCameras": 4,
  "totalVideos": 5,
  "processedVideos": 3,
  "processingQueue": 2,
  "totalEntities": 6,
  "personCount": 3,
  "vehicleCount": 2,
  "objectCount": 1,
  "totalDetections": 51,
  "recentDetections": 51
}
```

#### Activity feed
```http
GET /api/stats/activity?limit=20
```

#### Entity counts + hourly detection heatmap
```http
GET /api/stats/entity-counts
```

---

## Local Development

### Prerequisites
- Node.js 24+
- pnpm 10+  (`npm i -g pnpm`)
- PostgreSQL 16 running locally

### Setup

```bash
# 1. Clone the repo
git clone https://github.com/YOUR_USERNAME/sentinel-ai.git
cd sentinel-ai

# 2. Install dependencies
pnpm install

# 3. Copy environment variables
cp .env.example .env
# Edit .env and set DATABASE_URL

# 4. Push the database schema
pnpm --filter @workspace/db run push

# 5. Start the API server (terminal 1)
pnpm --filter @workspace/api-server run dev

# 6. Start the frontend (terminal 2)
pnpm --filter @workspace/surveillance-ui run dev
```

The UI will be at `http://localhost:18692` and the API at `http://localhost:8080/api`.

### Regenerate API code after schema changes

Edit `lib/api-spec/openapi.yaml`, then:
```bash
pnpm --filter @workspace/api-spec run codegen
pnpm run typecheck
```

---

## Docker Deployment

### Quick start

```bash
# 1. Copy env file
cp .env.example .env
# Edit .env — set DB_PASSWORD (and optionally SESSION_SECRET)

# 2. Build and start all services
docker compose up --build -d

# API  → http://localhost:5000/api
# UI   → http://localhost:80
```

### Services

| Service | Port | Description |
|---|---|---|
| `db` | 5432 | PostgreSQL 16 |
| `api` | 5000 | Express API server |
| `ui` | 80 | nginx serving React SPA + proxying /api |

### Run DB migrations in Docker

```bash
# After first start, run schema push against the containerized DB:
docker compose exec api node -e "
  const { drizzle } = require('drizzle-orm/node-postgres');
  // or use the push script from the host with DATABASE_URL pointing to localhost:5432
"

# Easier: run push from the host while Docker DB is running:
DATABASE_URL=postgres://sentinel:yourpassword@localhost:5432/sentinel_ai \
  pnpm --filter @workspace/db run push
```

### Environment variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string |
| `SESSION_SECRET` | Yes | Random hex string for session signing |
| `DB_PASSWORD` | Docker only | PostgreSQL password (used in docker-compose.yml) |
| `PORT` | Auto-set | API server port (set by workflow/container) |

### Production tips

- Set `SESSION_SECRET` to a long random value: `openssl rand -hex 32`
- Put nginx behind a TLS-terminating load balancer (AWS ALB, Cloudflare, etc.)
- Use a managed PostgreSQL instance (RDS, Supabase, Neon) and set `DATABASE_URL` accordingly — remove the `db` service from `docker-compose.yml`
- For real AI processing, deploy a Python sidecar (FastAPI + YOLOv8) and call it from `ai-processor.ts`

---

## Push to GitHub

### First time setup

```bash
# 1. Create a new repo on GitHub (github.com → New repository)
#    Name: sentinel-ai   Visibility: Private   Do NOT initialize with README

# 2. In your terminal, add the remote and push:
git remote add origin https://github.com/YOUR_USERNAME/sentinel-ai.git
git branch -M main
git push -u origin main
```

### On Replit specifically

Replit has a built-in **Git** panel (left sidebar → the branch icon). You can:
1. Click **Connect to GitHub**
2. Authorize Replit to access your GitHub account
3. Click **Create a GitHub repository** → name it `sentinel-ai`
4. Click **Push** — all commits are pushed automatically

Or use the Shell tab and run the commands above.

---

## Swapping in Real AI

The integration point is `artifacts/api-server/src/lib/ai-processor.ts`.

The `simulateProcessing(videoId, cameraId, durationSeconds)` function is what you replace. Here's the swap-in guide:

```typescript
export async function simulateProcessing(videoId, cameraId, durationSeconds) {
  // STEP 1: Get the video file path from the database
  const video = await db.select().from(videosTable).where(eq(videosTable.id, videoId));
  const filePath = video[0].filePath;

  // STEP 2: Call your Python/YOLOv8 sidecar via HTTP
  const response = await fetch("http://ai-sidecar:8000/process", {
    method: "POST",
    body: JSON.stringify({ videoPath: filePath, cameraId }),
    headers: { "Content-Type": "application/json" }
  });

  // STEP 3: Sidecar returns detections + reid_ids
  const { detections } = await response.json();
  // detections: [{ reidId, type, frameTimestamp, bbox, confidence, lat, lng }]

  // STEP 4: Write to DB — same pattern as the simulation
  for (const d of detections) {
    const entityId = await getOrCreateEntity(d.type, d.reidId, new Date(d.frameTimestamp));
    await db.insert(detectionsTable).values({ videoId, entityId, ...d });
  }

  // STEP 5: Mark complete
  await db.update(videosTable).set({ status: "completed", processingProgress: 100 });
}
```

The map, entity search, and dashboard all consume `detections` — no other code changes needed.

---

## Architecture Decisions

1. **Contract-first OpenAPI**: `lib/api-spec/openapi.yaml` is the single source of truth. Orval auto-generates typed React Query hooks and Zod schemas on every schema change — no manual client/server drift.

2. **Re-ID via stable UUIDs**: Each entity gets a `reid_id` (a UUID-prefix string) assigned at detection time. Cross-camera matching works by sharing the same `reid_id` — when a new detection arrives with a known `reid_id`, it's attached to the existing entity record.

3. **Async AI processing (202 pattern)**: `POST /videos/:id/process` returns `202 Accepted` immediately. The AI runs in the background and writes progress to the database. The frontend polls `getListVideosQueryKey()` every few seconds via TanStack Query invalidation.

4. **GPS projection stub**: Detections store `latitude`/`longitude` directly. In production, replace with a per-camera homography matrix that projects pixel `(x, y)` → world coordinates using camera calibration.

5. **Drizzle ORM + raw SQL**: Simple CRUD uses Drizzle's query builder. Complex aggregations (entity counts per camera, cross-camera sighting dedup, hourly heatmaps) use tagged `sql\`...\`` for full SQL expressiveness without an ORM fighting you.

---

## License

MIT
