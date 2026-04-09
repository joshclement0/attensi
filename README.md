# Attensi API

A RESTful JSON API for tracking player progress and game playthroughs.

## Architecture

| Service          | Description                                       | Port |
|------------------|---------------------------------------------------|------|
| `ruby-api`       | Ruby on Rails 7.2 API (primary backend)           | 3001 |
| `typescript-api` | TypeScript/Express API with TypeORM               | 3002 |
| `frontend`       | React (Vite) SPA                                  | 5173 |
| `db`             | PostgreSQL 16 database                            | 5432 |

Both APIs share the same PostgreSQL database. Schema is managed via Rails migrations; the TypeScript API runs with TypeORM `synchronize: false`.

## Prerequisites

- [Docker](https://www.docker.com/) and Docker Compose v2

## Quick Start

1. Copy the environment file:
   ```bash
   cp .env.example .env
   ```

2. Start all services:
   ```bash
   docker compose up --build
   ```

3. Verify the backends are healthy:
   ```bash
   curl http://localhost:3001/health   # Ruby API
   curl http://localhost:3002/health   # TypeScript API
   ```

4. Open the frontend at **http://localhost:5173**

---

## Switching Between Backends

The frontend reads `API_URL` from the root `.env` to determine which backend to connect to.

```env
# .env

# Use the Ruby API (default)
API_URL=http://localhost:3001

# Use the TypeScript API instead
API_URL=http://localhost:3002
```

After changing the value, restart the frontend:

```bash
docker compose restart frontend
```

---

## Running Individual Services

```bash
# Database + Ruby API only
docker compose up db ruby-api

# Database + TypeScript API only
docker compose up db typescript-api

# Everything
docker compose up
```

---

## Database Setup

Run the Rails migrations to create the schema (only needed once, or after a `docker volume rm`):

```bash
docker compose exec ruby-api bundle exec rails db:create db:migrate
```

The TypeScript API shares the same database and tables — no separate migration step is needed.

---

## API Endpoints

Both APIs expose identical endpoints. The only difference is the request body shape for POST requests: the Ruby API uses Rails-style nested params (e.g. `{"player": {...}}`), while the TypeScript API uses flat params (e.g. `{"name": "Alice"}`).

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Liveness check |
| `GET` | `/players` | List all players (includes `personal_best`) |
| `GET` | `/players/:id` | Get a single player (includes `personal_best`) |
| `POST` | `/players` | Create a player |
| `GET` | `/players/:id/playthroughs` | List all playthroughs for a player |
| `POST` | `/players/:id/playthroughs` | Record a checkpoint (returns personal best feedback) |
| `GET` | `/weekly_summary?week=YYYY-MM-DD` | Weekly score/duration totals |
| `GET` | `/impact_report` | Best−first score improvement per player |

### Example: create a player (Ruby API)

```bash
curl -X POST http://localhost:3001/players \
  -H 'Content-Type: application/json' \
  -d '{"player": {"name": "Alice"}}'
```

### Example: create a player (TypeScript API)

```bash
curl -X POST http://localhost:3002/players \
  -H 'Content-Type: application/json' \
  -d '{"name": "Alice"}'
```

### Example: record a checkpoint

```bash
# Ruby API
curl -X POST http://localhost:3001/players/1/playthroughs \
  -H 'Content-Type: application/json' \
  -d '{"playthrough": {"started_at": "2026-04-09T10:00:00Z", "score": 850, "time_spent": 300}}'

# TypeScript API
curl -X POST http://localhost:3002/players/1/playthroughs \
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

### Root `.env`

| Variable  | Default                   | Description                              |
|-----------|---------------------------|------------------------------------------|
| `API_URL` | `http://localhost:3001`   | Which backend the frontend points to     |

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
├── .env                   # Local overrides (git-ignored)
├── .env.example           # Template — copy to .env to get started
├── ruby-api/              # Rails API
├── typescript-api/        # Express/TypeScript API
└── frontend/              # React + Vite SPA
```
