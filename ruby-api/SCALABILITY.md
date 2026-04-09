# Ruby API — Bottlenecks, Limits & Future Roadmap

---

## Part 1 — Current system bottlenecks

### 1.1 Single Puma process, no worker concurrency config

**Location:** `docker-compose.yml` → `bundle exec rails server`  
**Problem:** The command starts Rails server with default Puma settings — 5 threads, 0 worker
processes. All requests are handled by one OS process on one container. A slow DB query or
CPU-heavy report blocks all other in-flight requests up to the thread count.

**Ceiling:** With 5 threads and ~20ms avg DB response, this process can sustain roughly
**~250 req/s** before queuing. CPU-bound report queries drop this substantially.

**Fix:** Run Puma explicitly with a `puma.rb` config:
```ruby
# config/puma.rb
workers ENV.fetch("WEB_CONCURRENCY") { 2 }
threads_count = ENV.fetch("RAILS_MAX_THREADS") { 5 }
threads threads_count, threads_count
```
Each worker forks the process; 2 workers × 5 threads = 10 concurrent request handlers.

---

### 1.2 No connection pooling beyond the app process

**Location:** `config/database.yml`  
```yaml
pool: <%= ENV.fetch("RAILS_MAX_THREADS") { 5 } %>
```
**Problem:** The pool size equals the thread count. With multiple Puma workers this means
each worker maintains its own pool, multiplying connections to PostgreSQL. At 2 workers × 5
threads = 10 connections, which is fine — but at 10 pods × 5 workers × 5 threads = 250
connections, PostgreSQL starts to degrade (default `max_connections = 100`).

**Fix:** Add **PgBouncer** as a connection pooler sitting between the app and Postgres.
PgBouncer in transaction-mode multiplexes hundreds of app connections onto a small pool
(e.g. 20 real DB connections), dramatically increasing horizontal scalability.

---

### 1.3 `impact_report` — full table scan with no limit

**Location:** `app/models/player.rb` → `impact_report`  
```sql
SELECT players.id, players.name, (best_score - first_score) AS impact
FROM players
INNER JOIN (SELECT DISTINCT ON (player_id) ...) first_scores ...
INNER JOIN (SELECT player_id, MAX(score) ...) max_scores ...
ORDER BY impact DESC
```
**Problem:** Both subqueries scan the entire `playthroughs` table. With no `WHERE` clause
this is an O(N) scan on every call. At 1 M playthroughs this query starts taking seconds.

**The only index on `playthroughs`** is `(player_id, created_at)`. A scan ordered by
`created_at ASC` to find the first score does use this index, but `MAX(score)` in the
second subquery cannot use it and requires a full index scan of all rows per player.

**Ceiling:** Tolerable up to roughly **500 K playthroughs** on commodity hardware before
P99 latency exceeds 1 s. Degrades linearly beyond that.

**Fixes:**
- Add a `score` index: `add_index :playthroughs, [:player_id, :score]`
- Or materialise the result in a **read model / cache** (see §4.2)
- Implement pagination

---

### 1.4 `weekly_summary` — GROUP BY on unbounded join

**Location:** `app/models/player.rb` → `weekly_summary`  
**Problem:** Correct — it filters by `created_at` within a week window, so the composite
`(player_id, created_at)` index is used. However it still joins and groups every matching
row for every player with any activity that week.

**Ceiling:** With 100 K active players × 20 playthroughs/week = 2 M rows scanned per
weekly summary call. At ~1 M rows this query starts taking >500 ms. Scales cubically when
combined with high concurrent read traffic.

**Fix:** Materialise weekly aggregates via a scheduled job (see §4.3).

---

### 1.5 No HTTP caching or rate limiting

**Location:** `config/application.rb` — middleware stack  
**Problem:** Every request hits Rails and then PostgreSQL. The `/impact_report` endpoint
returns the same data until a new playthrough is created, yet it is not cached. A burst
of concurrent hits (e.g. a leaderboard refresh loop) generates N identical full-table queries.

**Fix:** Add `Cache-Control: public, max-age=60` to read-only report endpoints using
a Rack middleware or a reverse proxy (Nginx/Caddy) in front of Puma. Add a Rails
rate limiter (Rails 7.2 ships `ActionController::RateLimiting`) for write endpoints.
Can I add this for specific endpoints

---

### 1.6 No background job infrastructure

**Problem:** All work is synchronous in the request thread. Any future need to send a
notification, process a batch, or fan out to another service will block the request cycle.

**Fix:** Add **Sidekiq** (Redis-backed) as a background job runner. This is the
standard Rails pattern and integrates with ActiveJob with zero controller changes.

---

### 1.7 `SECRET_KEY_BASE` hardcoded in docker-compose

**Location:** `docker-compose.yml`  
```yaml
SECRET_KEY_BASE: dev_secret_key_base_replace_in_production
```
**Problem:** This is a dev convenience but a critical misconfiguration in production.
If deployed as-is, cookie/session data and signed tokens can be forged.

**Fix:** Pull from a secrets manager (AWS Secrets Manager, Vault, or at minimum a
`.env` file excluded from source control).

---

## Part 2 — Theoretical upper limits (current architecture)

### Single-node limits

| Resource | Current config | Practical ceiling | Hard ceiling |
|---|---|---|---|
| **Concurrent requests** | 5 threads | ~250 req/s (20ms DB latency) | ~1 K req/s (tune threads+workers) |
| **Players** | Unbounded | ~10 M rows before index bloat | PostgreSQL supports billions |
| **Playthroughs** | Unbounded | ~500 K rows before full-scan reports degrade | ~50 M with proper indexes |
| **DB connections** | 5 per process | Safe to ~50 total | Postgres default `max_connections=100` |
| **Response payload** | `GET /players` returns ALL players | ~50 K players before JSON serialisation alone takes >500ms | N/A — must paginate |

### Multi-node limits (horizontal scale, no other changes)

Running 5 Puma pods behind a load balancer:
- Concurrent requests: ~1,250 req/s
- DB connections: 5 pods × 5 workers × 5 threads = **125 connections** — already at
  Postgres default limit. PgBouncer becomes mandatory beyond 3 pods.

---

## Part 3 — Necessary additions and their bottlenecks

---

### 3.1 Authentication & Authorization

**What's needed:**
- Identify which human is making a request (authentication)
- Enforce what they're allowed to do (authorization)

**Recommended approach: JWT + role model**

```
New tables:
  users           (id, email, password_digest, role, created_at)
  player_users    (player_id, user_id)   ← which user "owns" which player
```

New gems:
```ruby
gem 'bcrypt'     # password hashing (ships with Rails, just uncomment)
gem 'jwt'        # token signing/verification
```

**New endpoints:**
```
POST /auth/register    → creates user, returns JWT
POST /auth/login       → verifies credentials, returns JWT
DELETE /auth/logout    → token blocklist entry (see below)
```

**Controller change — `ApplicationController` gains:**
```ruby
before_action :authenticate_user!

private

def authenticate_user!
  token = request.headers['Authorization']&.split(' ')&.last
  payload = JWT.decode(token, Rails.application.secret_key_base, true, algorithm: 'HS256')
  @current_user = User.find(payload[0]['sub'])
rescue JWT::DecodeError, ActiveRecord::RecordNotFound
  render json: { error: 'Unauthorized' }, status: :unauthorized
end
```

**Roles:**
- `admin` — can read/write all players and playthroughs
- `player` — can only write playthroughs for their own player record
- `viewer` — read-only access to reports

**Bottlenecks introduced:**
| Bottleneck | Detail | Ceiling | Fix |
|---|---|---|---|
| JWT decode on every request | `JWT.decode` + `User.find` = 1 SQL per request | ~2,000 req/s with hot DB cache | Cache `User` by ID in Redis; use `current_user` memoisation |
| Token revocation | Stateless JWTs can't be invalidated without a blocklist | 1 Redis/DB lookup per request | Redis SET with TTL = token expiry |
| `bcrypt` cost factor | Default cost=12; `authenticate` takes ~100ms CPU | ~50 login req/s per core | Acceptable — logins are infrequent; increase Puma threads for I/O separation |
| `player_users` join table | Every playthrough write needs an authorization check | Linear with user count | Index `player_users(user_id, player_id)` |

---

### 3.2 Player Grouping (Teams / Organisations)

**What's needed:** Players grouped into teams, teams into organisations. Reports scoped
to a group rather than the global leaderboard.

**Schema additions:**
```sql
CREATE TABLE organisations (
  id         bigserial PRIMARY KEY,
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE teams (
  id              bigserial PRIMARY KEY,
  organisation_id bigint NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  name            text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE team_memberships (
  team_id    bigint NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  player_id  bigint NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  joined_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, player_id)
);
```

**New routes:**
```
GET  /organisations/:org_id/weekly_summary
GET  /teams/:team_id/weekly_summary
POST /teams/:team_id/players   → add player to team
```

**Model change on `Player`:**
```ruby
has_many :team_memberships
has_many :teams, through: :team_memberships
has_many :organisations, through: :teams
```

**Query change for scoped weekly summary:**
```ruby
def self.weekly_summary_for_team(team_id, date, sort_by: :score)
  joins(:team_memberships, :playthroughs)
    .where(team_memberships: { team_id: team_id })
    .where(playthroughs: { created_at: week_range(date) })
    .group("players.id")
    .select(...)
end
```

**Bottlenecks introduced:**
| Bottleneck | Detail | Ceiling | Fix |
|---|---|---|---|
| Multi-join queries | `players JOIN team_memberships JOIN playthroughs` — 3-way join on every report | ~100 K members per team before query degrades | Composite index on `team_memberships(team_id, player_id)`; materialised aggregates |
| Stale group membership | If a player is removed mid-week their older playthroughs are excluded retroactively | Data consistency issue, not a perf issue | Store `effective_from`/`effective_until` on memberships |
| N+1 in team listing | `GET /teams` with member counts requires a counter cache or a subquery | Linear with team count | Use `counter_cache: true` on `team_memberships` belongs_to |

---

### 3.3 Friend Associations

**What's needed:** Players can follow/friend other players. Friend-scoped leaderboards.

**Schema (directed follow graph):**
```sql
CREATE TABLE friendships (
  follower_id bigint NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  followed_id bigint NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followed_id),
  CHECK (follower_id <> followed_id)
);
CREATE INDEX ON friendships (followed_id);  -- reverse lookup
```

**Mutual friendship** = two directed rows. Asymmetric follow (Twitter-style) = one row.
For a game leaderboard, symmetric (mutual-only) friendships are more natural.

**New routes:**
```
POST   /players/:id/follow       → create friendship
DELETE /players/:id/follow       → remove friendship
GET    /players/:id/friends      → list mutual friends
GET    /players/:id/leaderboard  → weekly_summary scoped to friends
```

**Scoped leaderboard query:**
```ruby
def self.weekly_summary_for_friends(player_id, date, sort_by: :score)
  friend_ids = Friendship
    .where(follower_id: player_id)
    .joins("INNER JOIN friendships f2 ON f2.follower_id = friendships.followed_id AND f2.followed_id = #{player_id}")
    .pluck(:followed_id)
    .push(player_id)   # include self

  where(id: friend_ids)
    .joins(:playthroughs)
    .where(playthroughs: { created_at: week_range(date) })
    .group("players.id")
    .select(...)
end
```

**Bottlenecks introduced:**
| Bottleneck | Detail | Ceiling | Fix |
|---|---|---|---|
| Mutual-friend self-join | The `WHERE (a,b) AND (b,a)` pattern becomes expensive as the friendship graph grows | Degrades at ~10 K friends per player | Cache friend lists in Redis (invalidate on follow/unfollow) |
| Friend leaderboard N friends × N playthroughs | `WHERE player_id IN (friend_ids)` with a large `IN` list can cause plan instability | `IN` lists > ~1,000 items degrade on some DB versions | Use a temp table or CTE instead of `IN` list |
| Viral follow cascades | A popular player being unfollowed triggers many cache invalidations simultaneously | Thundering herd at large scale | Rate-limit follow/unfollow; use async cache warming |
| Graph traversal (friends-of-friends) | Not currently needed but frequently requested as a feature | Postgres is ill-suited for deep graph traversal | Add **Apache AGE** (GraphDB extension for Postgres) or separate **Neo4j** instance |

---

### 3.4 Notifications / Real-time Events

**What's needed:** Push players' scores to a leaderboard in real-time; notify a player
when a friend beats their score.

**Approach:** Add **Action Cable** (WebSockets, built into Rails) backed by Redis pub/sub.

```
New dependencies:
  gem 'redis'
  gem 'redis-client'

New config:
  config/cable.yml → adapter: redis, url: ENV['REDIS_URL']

New channel:
  app/channels/leaderboard_channel.rb
```

After a `Playthrough` is saved, broadcast:
```ruby
# in playthroughs_controller.rb, after save:
ActionCable.server.broadcast("leaderboard", { player_id: playthrough.player_id, score: playthrough.score })
```

**Bottlenecks introduced:**
| Bottleneck | Detail | Ceiling | Fix |
|---|---|---|---|
| WebSocket connections held open | Each connected browser holds an OS socket + Ruby thread or fiber | ~1 K concurrent connections per Puma process (with async adapter) | Use **Falcon** or **Iodine** as the server; they handle WebSockets natively with evented I/O |
| Redis pub/sub fan-out | 1 broadcast → Redis → N subscribed pods | Linear with pod count | Acceptable up to ~50 pods; beyond that add a dedicated Cable server |
| Notification storm | A top-100 leaderboard update triggers 100 client pushes per second per event | ~10 K events/s saturates a single Redis instance | Batch updates; debounce broadcasts to 1/s per leaderboard |

---

### 3.5 Pagination

**What's needed:** `GET /players` currently returns ALL players with no limit. Already a
bug at scale (see §2).

**Implementation:**
```ruby
# players_controller.rb
def index
  page     = [params[:page].to_i, 1].max
  per_page = [[params[:per_page].to_i, 1].max, 100].min  # clamp 1..100
  offset   = (page - 1) * per_page

  players = Player.order(created_at: :desc).limit(per_page).offset(offset)
  total   = Player.count

  render json: {
    data:        players,
    total:       total,
    page:        page,
    per_page:    per_page,
    total_pages: (total.to_f / per_page).ceil
  }
end
```

**Cursor-based pagination** (better for leaderboards that change while the user scrolls):
```
GET /players?after=<opaque_cursor>
```
Uses `WHERE id < :cursor ORDER BY id DESC LIMIT :n` — avoids the `OFFSET` problem where
rows shift as the dataset changes.

**Bottlenecks introduced:**
| Bottleneck | Detail | Ceiling | Fix |
|---|---|---|---|
| `OFFSET` pagination | `OFFSET 10000` forces Postgres to scan and discard 10 K rows | Degrades at deep pages for large datasets | Switch to keyset/cursor pagination for reports with >10 pages |
| `COUNT(*)` on every request | Getting `total_pages` requires a full table count | Slow on tables > 10 M rows | Use `pg_class.reltuples` estimate for display; exact count only for admin |

---

### 3.6 Caching Layer (Redis)

**What's needed:** Avoid re-running expensive report queries on every request.

**Implementation with Rails low-level cache:**
```ruby
# config/environments/production.rb
config.cache_store = :redis_cache_store, { url: ENV['REDIS_URL'] }

# reports_controller.rb
def impact_report
  result = Rails.cache.fetch('impact_report', expires_in: 5.minutes) do
    Player.impact_report
  end
  render json: result
end
```

Invalidate on new playthrough:
```ruby
# playthroughs_controller.rb — after save
Rails.cache.delete('impact_report')
Rails.cache.delete("weekly_summary:#{Date.today.beginning_of_week}")
```

**Bottlenecks introduced:**
| Bottleneck | Detail | Ceiling | Fix |
|---|---|---|---|
| Cache stampede | Multiple requests hit an expired key simultaneously, all trigger DB queries | At >50 req/s for the same key this generates 50 simultaneous report queries | Use `race_condition_ttl: 10` option in `fetch` — Rails handles this natively |
| Stale cache | If invalidation fails (e.g. exception before `cache.delete`), data drifts | Correctness issue | Use TTL as a safety net; consider write-through rather than delete-on-write |
| Redis as SPOF | If Redis goes down, all cache reads fail and fall through to the DB | All traffic hits DB simultaneously | Make Redis failure graceful: `rescue Redis::ConnectionError` and query DB directly |

---

### 3.7 API Versioning

**What's needed:** Ability to evolve the API without breaking existing clients.

**Implementation (URL-based versioning):**
```ruby
# config/routes.rb
scope '/v1' do
  resources :players, only: %i[index show create] do
    resources :playthroughs, only: %i[index create]
  end
  ...
end
```

Or header-based (cleaner URLs):
```ruby
# application_controller.rb
before_action :check_api_version

def check_api_version
  version = request.headers['Accept-Version'] || 'v1'
  unless %w[v1 v2].include?(version)
    render json: { error: "Unsupported API version: #{version}" }, status: :not_acceptable
  end
end
```

**Bottlenecks introduced:**
| Bottleneck | Detail | Ceiling | Fix |
|---|---|---|---|
| Version proliferation | Supporting v1 + v2 + v3 adds routing complexity and test matrix size | Manageable up to ~3 active versions; beyond that becomes a maintenance burden | Deprecate and sunset old versions with `Sunset` response headers |
| Shared models across versions | Both v1 and v2 controllers hit the same `Player` model; schema changes break old versions | Coupling risk, not a perf issue | Use serialisers (e.g. `blueprinter` or `fast_jsonapi`) to decouple DB shape from API shape |

---

### 3.8 Audit Logging

**What's needed:** Record who did what and when, for compliance and debugging.

**Schema:**
```sql
CREATE TABLE audit_logs (
  id          bigserial PRIMARY KEY,
  user_id     bigint REFERENCES users(id) ON DELETE SET NULL,
  action      text NOT NULL,      -- 'create_playthrough', 'delete_player', etc.
  resource    text NOT NULL,      -- 'Playthrough', 'Player'
  resource_id bigint,
  metadata    jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_logs (user_id, created_at);
CREATE INDEX ON audit_logs (resource, resource_id);
```

**Bottleneck — synchronous writes:**
Every mutating request now writes two rows (the resource + the audit log) in the same
transaction. Under write-heavy load this adds ~5 ms per request.

**Fix:** Write audit logs asynchronously via a Sidekiq job. Accept that audit logs may
be slightly delayed (seconds) rather than strictly real-time.

**Ceiling:** Audit logs grow unboundedly. At 1 M writes/day, this table grows by ~365 M
rows/year. Add a monthly partition strategy or archive to cold storage (S3 + Athena).

---

## Part 4 — Architectural evolution path

### 4.1 Immediate (0–10 K users)
- Tune Puma workers (`WEB_CONCURRENCY=2`)
- Add `per_page` / `limit` to `GET /players`
- Add `bcrypt` + JWT authentication
- Pull `SECRET_KEY_BASE` from environment secrets, not docker-compose

### 4.2 Short-term (10 K–100 K users)
- Add PgBouncer between app and Postgres
- Add Redis + Action Cable for real-time leaderboard
- Add rate limiting on write endpoints (`ActionController::RateLimiting`)
- Add a `score` index on `playthroughs` for impact report
- Add cursor-based pagination for leaderboard endpoints

### 4.3 Medium-term (100 K–1 M users)
- Materialise weekly aggregates: a nightly/hourly Sidekiq job writes pre-computed
  results to a `weekly_stats` table; reports read from there, not from the raw table
- Add read replica for all `GET` report endpoints (`Octopus` gem or Rails native
  `connects_to`)
- Introduce player grouping and team-scoped leaderboards
- API versioning (`/v1`) to allow evolving the response shape safely

### 4.4 Long-term (1 M+ users)
- Extract reports into a dedicated **read service** backed by a data warehouse
  (Redshift, BigQuery, or ClickHouse) for analytics queries
- Replace synchronous CORS with an API Gateway (Kong, AWS API Gateway) handling
  auth, rate limiting, and routing at the edge
- Shard `playthroughs` by `player_id` range if the table exceeds 500 M rows
- Add graph database for social features (friends-of-friends, social graph analytics)
- Consider event sourcing: playthroughs are naturally immutable events —
  an event stream (Kafka) makes fan-out, analytics, and audit trivial
