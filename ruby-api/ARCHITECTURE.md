# Ruby API — Architecture Walkthrough

## Overview

This is a Ruby on Rails 7.2 **API-only** application backed by PostgreSQL. It exposes
REST endpoints for players, their playthroughs, and three aggregate report endpoints.

---

## File-by-file breakdown

```
ruby-api/
├── config.ru                      ← Rack entry point — boots the app
├── Gemfile                        ← Dependency declarations
├── config/
│   ├── application.rb             ← App-level config (API mode, CORS)
│   ├── routes.rb                  ← URL-to-controller mapping
│   ├── database.yml               ← DB connection (reads DATABASE_URL env var)
│   └── environments/              ← Per-env overrides (dev, test)
├── app/
│   ├── controllers/
│   │   ├── application_controller.rb   ← Shared base controller
│   │   ├── health_controller.rb        ← GET /health
│   │   ├── players_controller.rb       ← CRUD for players
│   │   ├── playthroughs_controller.rb  ← Nested playthroughs per player
│   │   └── reports_controller.rb       ← Aggregate query endpoints
│   └── models/
│       ├── application_record.rb       ← Shared base model
│       ├── player.rb                   ← Player + weekly/impact SQL queries
│       └── playthrough.rb              ← Playthrough + validations
├── db/
│   ├── migrate/                   ← Versioned schema changes
│   ├── schema.rb                  ← Auto-generated current schema snapshot
│   └── seeds.rb                   ← Dev/test fixture data (Star Trek names)
└── spec/                          ← RSpec tests
    ├── factories/                 ← FactoryBot test data builders
    └── requests/                  ← Integration tests (full HTTP stack)
```

---

## Key decisions explained

### 1. `config.ru` — Rack entry point
```ruby
require_relative 'config/environment'
run Rails.application
Rails.application.load_server
```
This is the standard Rack interface. When Puma starts (in Docker via `bundle exec puma`),
it loads this file. It boots Rails (`config/environment.rb` → `config/application.rb`),
then hands the Rack app object to Puma to handle HTTP.

---

### 2. `config/application.rb` — API-only mode + CORS
```ruby
config.api_only = true
```
Strips out everything a browser app doesn't need: sessions, cookies, view rendering,
asset pipeline. This makes the app significantly lighter and faster.

```ruby
config.middleware.insert_before 0, Rack::Cors do
  allow do
    origins '*'
    resource '*', headers: :any, methods: %i[get post put patch delete options head]
  end
end
```
CORS middleware is inserted **before all other middleware** (`insert_before 0`) so that
preflight `OPTIONS` requests are answered before any authentication or routing logic runs.
`origins '*'` is intentionally permissive for a dev/demo API.

---

### 3. `config/routes.rb` — URL structure
```ruby
resources :players, only: %i[index show create] do
  resources :playthroughs, only: %i[index create]
end
```
`resources` generates RESTful routes. Nesting playthroughs inside players reflects the
domain: a playthrough cannot exist without a player. `only:` locks down the surface area
— no `update` or `destroy` on players, intentionally preventing edits.

The three report routes are standalone `get` declarations because they don't map to a
single resource:
```ruby
get '/weekly_summary',       to: 'reports#weekly_summary'
get '/impact_report',        to: 'reports#impact_report'
get '/weekly_impact_report', to: 'reports#weekly_impact_report'
```

Full route table:
| Method | Path                              | Controller#Action              |
|--------|-----------------------------------|--------------------------------|
| GET    | /health                           | health#index                   |
| GET    | /players                          | players#index                  |
| GET    | /players/:id                      | players#show                   |
| POST   | /players                          | players#create                 |
| GET    | /players/:player_id/playthroughs  | playthroughs#index             |
| POST   | /players/:player_id/playthroughs  | playthroughs#create            |
| GET    | /weekly_summary                   | reports#weekly_summary         |
| GET    | /impact_report                    | reports#impact_report          |
| GET    | /weekly_impact_report             | reports#weekly_impact_report   |

---

### 4. `application_controller.rb` — Shared base
```ruby
class ApplicationController < ActionController::API
end
```
Inherits from `ActionController::API` (not `ActionController::Base`) because `api_only`
mode was set. It's kept empty — no authentication, no shared filters — keeping the scope
minimal for this demo.

---

### 5. `app/models/player.rb` — Domain logic lives in the model
```ruby
has_many :playthroughs, dependent: :destroy
validates :name, presence: true, length: { minimum: 1, maximum: 255 }
```
The `dependent: :destroy` option is a Ruby-level safeguard. The database also enforces
this via `on_delete: :cascade` in the foreign key (set in the migration), so the cascade
happens even if a record is deleted by raw SQL.

The three class-level query methods (`weekly_summary`, `impact_report`,
`weekly_impact_report`) live on the model rather than the controller because they are
**business logic about Players**, not HTTP concerns. Controllers should stay thin.

`weekly_summary` uses ActiveRecord's query DSL:
```ruby
joins(:playthroughs)
  .where(playthroughs: { created_at: week_start...week_end })
  .group("players.id")
  .select("players.id", "players.name",
          "SUM(playthroughs.score) AS total_score",
          "SUM(playthroughs.time_spent) AS total_duration")
  .order(Arel.sql("#{sort_column} DESC"))
```
`Arel.sql()` is required when passing a raw SQL string to `order` in Rails 7 — Rails
raises an error otherwise to prevent SQL injection. The `sort_column` variable is
pre-validated against an allowlist (`%w[score duration]`) in the controller before
reaching here.

`impact_report` and `weekly_impact_report` drop down to `find_by_sql` because they need
`DISTINCT ON (player_id)` — a PostgreSQL-specific construct that ActiveRecord cannot
express through its DSL. This is an explicit, documented trade-off.

---

### 6. `app/models/playthrough.rb` — Validation and a scope
```ruby
validates :started_at,  presence: true
validates :score,       numericality: { only_integer: true, greater_than_or_equal_to: 0 }
validates :time_spent,  numericality: { only_integer: true, greater_than_or_equal_to: 0 }
validate  :started_at_not_in_future
```
`started_at` is client-provided (the game client sets it) so it must be validated
server-side. A 5-minute skew tolerance handles typical clock drift:
```ruby
def started_at_not_in_future
  if started_at > Time.now.utc + 5.minutes
    errors.add(:started_at, "cannot be in the future")
  end
end
```

The `for_week` scope encapsulates the Monday-anchored ISO week calculation so it can be
reused without duplicating the date arithmetic.

---

### 7. `db/migrate/` — Schema versioning
Migrations are numbered by timestamp (`20260408000001`, `20260408000002`) so they apply
in deterministic order. Key decisions in the playthroughs migration:

- `timestamptz` for `started_at`, `created_at`, `updated_at` — PostgreSQL normalises all
  `timestamptz` values to UTC regardless of the session timezone, avoiding timezone bugs.
- Composite index on `(player_id, created_at)` — the `weekly_summary` query filters by
  `player_id` AND ranges over `created_at`, so the compound index serves both predicates
  in one seek.
- `foreign_key: { on_delete: :cascade }` — database-enforced referential integrity,
  independent of the Rails app layer.

---

### 8. `db/schema.rb` — Snapshot of current schema
Auto-generated by Rails after migrations run. Never edit by hand; always use migrations.
Checked into source control so `bin/rails db:schema:load` can recreate the schema from
scratch without replaying every migration.

---

### 9. `db/seeds.rb` — Reproducible dev data
Seeds 15 Star Trek players with ~20 playthroughs each, spread across 28 days with
score progression and random jitter. The guard at the top detects a partial seed and
cleans up before re-seeding — important because `db:seed:replant` replants seeds after
truncation, and partial data from an interrupted run would break score-progression logic.

---

### 10. `spec/` — Test structure
- **`spec_helper.rb`** — pure RSpec config (no Rails).
- **`rails_helper.rb`** — Rails+RSpec bridge: loads the app, configures FactoryBot,
  DatabaseCleaner (truncation strategy per test), and shoulda-matchers.
- **`factories/`** — FactoryBot definitions; allow tests to create records with
  `create(:player)` instead of `Player.create!(name: 'x')`.
- **`spec/requests/`** — full HTTP integration tests: they exercise the entire Rails
  stack (routing → controller → model → DB → serialisation) and make assertions on
  the HTTP response. No mocking of the database layer.

---

## Code path for a single request: `POST /players/:player_id/playthroughs`

```
HTTP POST /players/42/playthroughs
Body: { "playthrough": { "started_at": "2026-04-09T10:00:00Z", "score": 850, "time_spent": 300 } }
```

### Step 1 — Puma receives the TCP request
Puma is the web server (Gemfile: `gem 'puma', '~> 6.0'`). It wraps the raw HTTP into a
Rack `env` hash and calls `Rails.application.call(env)`.

### Step 2 — Rack middleware stack (`config/application.rb`)
The request passes through the middleware stack in order:
1. **Rack::Cors** — checks the `Origin` header. For this request there is no `Origin`
   (it's a direct API call), so CORS passes through without adding response headers.
2. Remaining Rails middleware (parameter parsing, etc.)

### Step 3 — Router (`config/routes.rb`)
Rails matches `POST /players/42/playthroughs` against:
```ruby
resources :players, only: %i[index show create] do
  resources :playthroughs, only: %i[index create]
end
```
Match found: `playthroughs#create`. Rails extracts `{ player_id: "42" }` and merges it
into `params`.

### Step 4 — `before_action :set_player` (`playthroughs_controller.rb`)
Before the `create` action runs, Rails executes:
```ruby
def set_player
  @player = Player.find(params[:player_id])
rescue ActiveRecord::RecordNotFound
  render json: { error: 'Player not found' }, status: :not_found
end
```
This issues `SELECT * FROM players WHERE id = 42 LIMIT 1`.  
If not found → renders 404 and halts the chain (no `create` runs).  
If found → `@player` is set and execution continues.

### Step 5 — `create` action (`playthroughs_controller.rb`)
```ruby
def create
  playthrough = @player.playthroughs.new(playthrough_params)
  if playthrough.save
    render json: playthrough, status: :created
  else
    render json: { errors: playthrough.errors.full_messages }, status: :unprocessable_entity
  end
end
```
`@player.playthroughs.new(...)` builds a new `Playthrough` with `player_id: 42`
already set (Rails scopes the association automatically).

`playthrough_params` strips the request body down to the permitted attributes:
```ruby
def playthrough_params
  params.require(:playthrough).permit(:started_at, :score, :time_spent)
end
```
Any extra keys in the JSON body are silently dropped (strong parameters).

### Step 6 — `playthrough.save` triggers model validations (`playthrough.rb`)
Rails runs all validators before issuing SQL:
- `presence` on `started_at`, `score`, `time_spent`
- `numericality` on `score` (integer ≥ 0) and `time_spent` (integer ≥ 0)
- Custom `started_at_not_in_future` — checks `started_at <= Time.now.utc + 5.minutes`

If any validation fails → `save` returns `false`, `playthrough.errors` is populated, and
the controller renders:
```json
{ "errors": ["Score must be greater than or equal to 0"] }
```
with HTTP 422.

### Step 7 — INSERT to PostgreSQL (`db/schema.rb`)
All validations pass. ActiveRecord issues:
```sql
INSERT INTO playthroughs (player_id, started_at, score, time_spent, created_at, updated_at)
VALUES (42, '2026-04-09 10:00:00+00', 850, 300, NOW(), NOW())
RETURNING *;
```
`created_at`/`updated_at` are managed by ActiveRecord's timestamps. Because the columns
are `timestamptz`, PostgreSQL stores them in UTC regardless of the server timezone.

### Step 8 — Response serialisation
`save` returns `true`. Rails serialises the persisted `Playthrough` object to JSON using
its default `as_json` (all column values). The controller renders:
```json
{
  "id": 101,
  "player_id": 42,
  "started_at": "2026-04-09T10:00:00.000Z",
  "score": 850,
  "time_spent": 300,
  "created_at": "2026-04-09T12:34:56.789Z",
  "updated_at": "2026-04-09T12:34:56.789Z"
}
```
HTTP status: **201 Created**.

### Full call-stack summary
```
Puma (TCP)
  └── Rack middleware (Rack::Cors, param parsing)
        └── Rails Router → PlaythroughsController
              └── before_action: set_player
                    └── Player.find(42)          [SELECT]
              └── create action
                    └── @player.playthroughs.new(params)
                    └── playthrough.save
                          └── Validations (presence, numericality, custom)
                          └── INSERT INTO playthroughs ...   [INSERT]
                    └── render json: playthrough, status: :created
```
