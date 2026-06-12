# SentinelAI — AI-Powered Surveillance Platform

SentinelAI is a city-scale CCTV intelligence platform. It ingests video footage, runs AI-powered detection and cross-camera re-identification, and presents a command-center dashboard for investigative teams.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Client Browser                           │
│                  React + Vite (surveillance-ui)                  │
│   Dashboard │ Cameras │ Videos │ Entities │ Map (Leaflet)        │
└──────────────────────────────┬──────────────────────────────────┘
                               │ HTTP /api/*
┌──────────────────────────────▼──────────────────────────────────┐
│                     Express 5 API Server                         │
│  /api/cameras    /api/videos    /api/entities   /api/map/*       │
│  /api/stats/*    /api/healthz                                    │
│                    Zod validation (drizzle-zod)                  │
└──────────────────────────────┬──────────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────────┐
│               PostgreSQL + Drizzle ORM                           │
│  cameras │ videos │ entities │ detections                        │
└─────────────────────────────────────────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────────┐
│                    AI Processor (async)                          │
│  simulateProcessing() — YOLOv8-style detection simulation        │
│  Cross-camera Re-ID via reid_id (UUID-stable per entity)         │
│  Swap in real model: artifacts/api-server/src/lib/ai-processor  │
└─────────────────────────────────────────────────────────────────┘
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, Vite, TanStack Query, Wouter, Tailwind CSS v4, shadcn/ui, Leaflet |
| Backend | Node.js 24, Express 5, Zod, Pino |
| Database | PostgreSQL 16, Drizzle ORM |
| Contracts | OpenAPI 3.1, Orval codegen |
| Monorepo | pnpm workspaces |
| Container | Docker + docker-compose |

## Database Schema

### `cameras`
| Column | Type | Description |
|--------|------|-------------|
| id | serial PK | |
| name | text | Human-readable name |
| location | text | Location description |
| latitude | real | GPS latitude |
| longitude | real | GPS longitude |
| stream_url | text | RTSP/HLS stream URL |
| status | varchar(20) | active \| inactive \| error |

### `videos`
| Column | Type | Description |
|--------|------|-------------|
| id | serial PK | |
| camera_id | int FK | References cameras |
| filename | text | Original filename |
| status | text | pending \| processing \| completed \| failed |
| processing_progress | int | 0–100% |
| duration_seconds | int | Video length |
| recorded_at | timestamp | When footage was recorded |

### `entities`
| Column | Type | Description |
|--------|------|-------------|
| id | serial PK | |
| type | text | person \| vehicle \| object |
| reid_id | text UNIQUE | Cross-camera re-identification hash |
| label | text | Investigator-assigned label |
| first_seen_at | timestamp | |
| last_seen_at | timestamp | |

### `detections`
| Column | Type | Description |
|--------|------|-------------|
| id | serial PK | |
| video_id | int FK | |
| entity_id | int FK | |
| entity_type | text | Denormalized type |
| frame_timestamp | timestamp | UTC time of frame |
| latitude | real | GPS-projected location |
| longitude | real | GPS-projected location |
| confidence | real | 0.0–1.0 |
| bbox | text JSON | {x, y, w, h} bounding box |

---

## REST API Reference

Base URL: `/api`

### Health
| Method | Path | Description |
|--------|------|-------------|
| GET | `/healthz` | Liveness check |

### Cameras
| Method | Path | Description |
|--------|------|-------------|
| GET | `/cameras` | List all cameras |
| POST | `/cameras` | Register new camera |
| GET | `/cameras/:id` | Get camera by ID |
| PATCH | `/cameras/:id` | Update camera |
| DELETE | `/cameras/:id` | Delete camera |

**POST /cameras body:**
```json
{
  "name": "Times Square North",
  "location": "42nd St & 7th Ave",
  "latitude": 40.758,
  "longitude": -73.9855,
  "streamUrl": "rtsp://cam.example.com/stream",
  "status": "active"
}
```

### Videos
| Method | Path | Description |
|--------|------|-------------|
| GET | `/videos` | List videos (query: cameraId, status, limit, offset) |
| POST | `/videos` | Ingest video record |
| GET | `/videos/:id` | Get video by ID |
| DELETE | `/videos/:id` | Delete video |
| POST | `/videos/:id/process` | Trigger AI processing |
| GET | `/videos/:id/detections` | List detections for video |

**POST /videos/:id/process response:**
```json
{
  "videoId": 4,
  "status": "processing",
  "startedAt": "2026-06-12T10:30:00.000Z",
  "estimatedSeconds": 18
}
```

### Entities
| Method | Path | Description |
|--------|------|-------------|
| GET | `/entities` | Search entities (query: type, query, startTime, endTime, limit) |
| GET | `/entities/:id` | Get entity by ID |
| PATCH | `/entities/:id` | Update entity label/notes |
| GET | `/entities/:id/tracks` | Movement track (GPS points) |
| GET | `/entities/:id/sightings` | Cross-camera sightings |

### Map
| Method | Path | Description |
|--------|------|-------------|
| GET | `/map/entities` | Entity last-known positions (query: type, startTime, endTime) |
| GET | `/map/tracks` | Movement polylines (query: entityIds, startTime, endTime) |
| GET | `/map/cameras` | Camera positions with status |

### Stats
| Method | Path | Description |
|--------|------|-------------|
| GET | `/stats/dashboard` | Aggregate platform stats |
| GET | `/stats/activity` | Recent detection activity feed |
| GET | `/stats/entity-counts` | Entity counts by type + detection heatmap |

---

## Development

### Prerequisites

- Node.js 24+
- pnpm 10+
- PostgreSQL 16 (or use Docker)

### Setup

```bash
# Install dependencies
pnpm install

# Push DB schema
DATABASE_URL=postgres://... pnpm --filter @workspace/db run push

# Seed example data
DATABASE_URL=postgres://... pnpm --filter @workspace/db run seed

# Start API server
pnpm --filter @workspace/api-server run dev

# Start frontend (separate terminal)
pnpm --filter @workspace/surveillance-ui run dev
```

### Codegen

After modifying `lib/api-spec/openapi.yaml`:

```bash
pnpm --filter @workspace/api-spec run codegen
```

---

## Docker

```bash
# Build and start all services
docker-compose up --build

# API: http://localhost:5000/api
# UI:  http://localhost:80
```

Environment variables for docker-compose:
- `DB_PASSWORD` — PostgreSQL password (default: `sentinelpass`)

---

## Swapping in Real AI

The AI processor lives at `artifacts/api-server/src/lib/ai-processor.ts`.

`simulateProcessing(videoId, cameraId, durationSeconds)` is the integration point. Replace the synthetic detection loop with:

1. **Download video** from `filePath` or `streamUrl`
2. **Run YOLOv8** inference frame-by-frame (e.g. via Python subprocess or FastAPI sidecar)
3. **Run Re-ID model** (e.g. OSNet, StrongReID) to assign stable `reidId`
4. **Project detections** to GPS coordinates using camera calibration matrix
5. **Write detections** to DB using the same `db.insert(detectionsTable)` pattern

The rest of the platform (API, UI, map) consumes these detections automatically.

---

## Architecture Decisions

- **Contract-first OpenAPI**: `lib/api-spec/openapi.yaml` is the single source of truth. Orval generates typed React Query hooks and Zod schemas — no drift between client and server.
- **Re-ID via stable UUIDs**: Each entity gets a `reidId` (stable hash) at detection time. Cross-camera matching updates `lastSeenAt` and appends detections to the same entity record.
- **AI processor is async**: `POST /videos/:id/process` returns `202 Accepted` immediately; the simulation runs in the background. Frontend polls via `getListVideosQueryKey()` invalidation.
- **GPS projection stub**: Detections store `latitude`/`longitude` directly. In production, replace with a camera-homography projection from pixel (x, y) → world coordinates.
- **Drizzle ORM + raw SQL**: Simple CRUD uses Drizzle query builder; complex aggregations (entity counts per camera, activity feed joins) use tagged `sql\`...\`` for full SQL expressiveness.
