# Attensi API

A RESTful JSON API for tracking player progress and game playthroughs.

## Architecture

| Service          | Description                                       | Port |
|------------------|---------------------------------------------------|------|
| `ruby-api`       | Ruby on Rails 7.2 API (primary backend)           | 3001 |
| `typescript-api` | TypeScript/Express API with TypeORM               | 3001 |
| `frontend`       | React (Vite) SPA                                  | 5173 |
| `db`             | PostgreSQL 16 database                            | 5432 |

> Both APIs are exposed on host port `3001`. Only one runs at a time (selected via `COMPOSE_PROFILES`), so there is no port conflict.

Both APIs share the same PostgreSQL database. Each API manages schema via its own migration files — Rails uses `ActiveRecord::Migration` and the TypeScript API uses TypeORM migrations. The migration files have matching timestamps and use `CREATE TABLE IF NOT EXISTS`, so whichever API starts first creates the tables and the other skips them safely. TypeORM runs with `synchronize: false` to prevent automatic schema changes outside of migrations.

## Prerequisites

- [Docker](https://www.docker.com/) and Docker Compose v2

## Quick Start

1. Start all services:
   ```bash
   COMPOSE_PROFILES=ruby docker compose up --build
   ```
   > To use the TypeScript API instead, set `COMPOSE_PROFILES=typescript`.

2. Verify the backend is healthy:
   ```bash
   curl http://localhost:3001/health
   ```

3. Open the frontend at **http://localhost:5173**

---

## Switching Between Backends

Set `COMPOSE_PROFILES` to choose which backend to run. Both APIs are exposed on host port `3001`, so the frontend always connects to the same URL regardless of which is active.

```bash
# Ruby API (default)
COMPOSE_PROFILES=ruby docker compose up --build

# TypeScript API
COMPOSE_PROFILES=typescript docker compose up --build
```

---

## Running Individual Services

```bash
# Database + Ruby API only
COMPOSE_PROFILES=ruby docker compose up db ruby-api

# Database + TypeScript API only
COMPOSE_PROFILES=typescript docker compose up db typescript-api

# Everything (both APIs)
COMPOSE_PROFILES=ruby,typescript docker compose up
```

---

## Database Setup

Both APIs run their migrations automatically on startup. If you need to run them manually:

```bash
# Rails
docker compose exec ruby-api bundle exec rails db:create db:migrate

# TypeScript
docker compose exec typescript-api node_modules/.bin/tsx src/migrate.ts
```

Both sets of migrations are idempotent — whichever runs first creates the tables; the other skips them.

---

## API Endpoints

Both APIs expose identical endpoints with identical request body shapes.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Liveness check |
| `GET` | `/players` | List all players (includes `personal_best`) |
| `GET` | `/players/:id` | Get a single player (includes `personal_best`) |
| `POST` | `/players` | Create a player |
| `GET` | `/players/:id/playthroughs` | List all playthroughs for a player |
| `POST` | `/players/:id/playthroughs` | Record a checkpoint (returns personal best feedback) |
| `GET` | `/weekly_summary?week=YYYY-MM-DD&sort=score\|duration` | Weekly score/duration totals (default sort: `score`) |
| `GET` | `/impact_report` | Best−first score improvement per player |
| `GET` | `/weekly_impact_report?week=YYYY-MM-DD` | Score improvement scoped to a single week |

### Example: create a player

```bash
curl -X POST http://localhost:3001/players \
  -H 'Content-Type: application/json' \
  -d '{"name": "Alice"}'
```

### Example: record a checkpoint

```bash
curl -X POST http://localhost:3001/players/1/playthroughs \
  -H 'Content-Type: application/json' \
  -d '{"started_at": "2026-04-09T10:00:00Z", "score": 850, "time_spent": 300}'
```

The response always includes `new_personal_best: true|false`. When `new_personal_best` is `true` **and** there was a previous score to compare against, `personal_best_improvement` is also included with the point gain:

```json
{
  "id": 5,
  "player_id": 1,
  "score": 850,
  "time_spent": 300,
  "started_at": "2026-04-09T10:00:00.000Z",
  "new_personal_best": true,
  "personal_best_improvement": 150
}
```

The player's `personal_best` field is updated automatically on each playthrough creation and is returned by all player endpoints.

---

## Environment Variables

### Ruby API (`ruby-api/`)

| Variable           | Description                                          |
|--------------------|------------------------------------------------------|
| `DATABASE_URL`     | PostgreSQL connection string                         |
| `RAILS_ENV`        | Rails environment (`development`, `test`, `production`) |
| `SECRET_KEY_BASE`  | Rails secret key base                                |

### TypeScript API (`typescript-api/`)

| Variable       | Description                          |
|----------------|--------------------------------------|
| `DATABASE_URL` | PostgreSQL connection string         |
| `PORT`         | Port to listen on (default: `3002`)  |

### Frontend (`frontend/`)

| Variable       | Description                              |
|----------------|------------------------------------------|
| `VITE_API_URL` | Backend API base URL (sourced from root `API_URL`) |

---

## Project Structure

```
.
├── docker-compose.yml
├── .env                   # Local credentials (git-ignored)
├── .env.example           # Template — copy to .env to get started
├── ruby-api/              # Rails API
├── typescript-api/        # Express/TypeScript API
└── frontend/              # React + Vite SPA
```
