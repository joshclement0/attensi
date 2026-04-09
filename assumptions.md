# Assumptions

## Database Constraints

- `players` table:
  - `name` is a required string field (NOT NULL).
  - `name` has no enforced uniqueness constraint — two players can share the same name (they are differentiated by `id`).
  - No maximum length is enforced at the database level beyond the default Rails string limit (255 characters), though validation at the model level will enforce a reasonable minimum (1 character).
  - `personal_best` is a nullable integer column that stores the highest `score` recorded by the player across all their playthroughs. It is `NULL` for a player who has no playthroughs. It is updated in-place on every successful playthrough creation (only when the new score exceeds the current value). The migration backfills this column from existing data via `MAX(score)` per player.

- `playthroughs` table:
  - `player_id` is a required foreign key (NOT NULL) with a corresponding `REFERENCES players(id)` constraint.
  - Deleting a player will cascade-delete all associated playthroughs (dependent: :destroy).
  - `started_at` is the timestamp of when the player began the segment that culminated in this checkpoint. It is client-provided and stored as `timestamptz` (PostgreSQL timezone-aware timestamp), normalised to UTC on storage. The client must send an ISO 8601 string with an explicit UTC offset (e.g. `2026-04-08T10:30:00Z`). With each new checkpoint the game resets this value, so it represents the start of the *current* segment only.
  - `recorded_at` is **not** a separate API-accepted field. The server's `created_at` column (set automatically at insert time) serves as the authoritative checkpoint receipt timestamp. This prevents clients from backdating events and provides the canonical ordering for Impact Report calculations.
  - `score` is a required integer (NOT NULL), with a minimum value of 0 — negative scores are not valid. It represents the player's **cumulative score at the time of the checkpoint**, not an incremental delta since the last checkpoint. This interpretation is consistent with the Impact Report definition, where impact is `best_score - first_score` across all playthroughs.
  - `time_spent` represents active play time in seconds for the segment (client-provided integer, NOT NULL, minimum 0). It cannot be derived server-side as `created_at - started_at` because that would include time the game was paused, backgrounded, or spent in transit. Only the client knows true active play time.
  - There is no unique constraint on playthroughs — a player may have multiple playthroughs with identical values.

---

## Endpoints

- **GET /players** — Returns all players.
  - Returns `200 OK` with an array of player objects, ordered by `created_at` descending.

- **GET /players/:id** — Returns a single player.
  - Returns `200 OK` with the player as JSON.
  - Returns `404 Not Found` if the player does not exist.

- **POST /players** — Creates a player.
  - Only `name` is accepted in the request body; other fields are ignored.
  - Ruby API expects the body nested under the model key: `{"player": {"name": "Alice"}}`.
  - TypeScript API expects a flat body: `{"name": "Alice"}`.
  - Returns `201 Created` with the created player as JSON on success.
  - Returns `422 Unprocessable Entity` with error details if validation fails.

- **GET /players/:player_id/playthroughs** — Returns all playthroughs for a player.
  - Returns `404 Not Found` if the given `player_id` does not exist.
  - Returns `200 OK` with an array of playthrough objects, ordered by `created_at` descending.

- **POST /players/:player_id/playthroughs** — Creates a playthrough for a player.
  - Accepts `started_at` (ISO 8601 with UTC offset), `score` (integer), and `time_spent` (integer seconds) in the request body.
  - `recorded_at` / `created_at` is set by the server at insert time and is not accepted from the client.
  - Returns `404 Not Found` if the given `player_id` does not exist.
  - Ruby API expects the body nested: `{"playthrough": {"started_at": "...", "score": 100, "time_spent": 60}}`.
  - TypeScript API expects a flat body: `{"started_at": "...", "score": 100, "time_spent": 60}`.
  - Returns `422 Unprocessable Entity` if `started_at` is missing, unparseable, or in the future relative to the server clock by more than a small tolerance.
  - Returns `201 Created` with the created playthrough as JSON on success. The response always includes `new_personal_best` (boolean). When `new_personal_best` is `true` and a previous playthrough exists (i.e. there is a score to measure improvement against), `personal_best_improvement` is also included as the integer point gain over the previous score. In all other cases `personal_best_improvement` is omitted from the response.
  - After a successful save, the player's `personal_best` column is updated if the new score exceeds the stored value.

- **GET /weekly_summary** — Returns weekly stats.
  - Accepts a `week` query parameter (ISO 8601 date string, e.g. `2026-03-30`) to identify _which_ week to query. The provided date will be normalised to the Monday of that week.
  - If no `week` parameter is provided, defaults to the current week.
  - Week boundaries are **Monday 00:00:00 UTC to Sunday 23:59:59 UTC**. A playthrough falls into a week based on its `created_at` (server receipt time) in UTC. This means a player in a negative-offset timezone playing late Sunday local time may have their playthrough attributed to the following week — this is an accepted MVP trade-off.
  - Accepts a `sort` query parameter with valid values: `score` or `duration`. Defaults to `score` descending if not provided.
  - Only players with at least one playthrough in the given week are included.
  - `total_score` is the sum of all `score` values for playthroughs in the week.
  - `total_duration` is the sum of all `time_spent` values for playthroughs in the week.
  - Sorting is always descending (highest first).

- **GET /impact_report** — Returns impact report.
  - "Impact" is defined as: `best_score - first_score` for a player (where `first_score` is the score of the playthrough with the earliest `created_at` — the first checkpoint the server ever received — and `best_score` is the highest `score` across all playthroughs, regardless of week). `created_at` is used rather than `started_at` because it is server-controlled and tamper-resistant.
  - Players with only one playthrough are included, with an impact of 0 if their first and best score are the same.
  - Players with no playthroughs at all are excluded from this report.
  - Results are sorted descending by impact (highest impact first).
  - No pagination is applied at this stage.

---

## Models

- **Player**
  - Fields: `id`, `name`, `personal_best` (nullable integer), `created_at`, `updated_at`.
  - `personal_best` holds the highest score ever recorded for this player. It is `null` until the player's first playthrough is saved, and is updated automatically on each subsequent playthrough creation.
  - Validates presence of `name`.
  - Has many playthroughs.

- **Playthrough**
  - Fields: `id`, `player_id`, `started_at` (timestamptz), `score`, `time_spent`, `created_at` (timestamptz, server-set), `updated_at`.
  - `started_at` is parsed from the client-supplied ISO 8601 string and stored in UTC.
  - `created_at` acts as the authoritative `recorded_at` — the server clock time the checkpoint was received and persisted.
  - Validates presence of `player_id`, `started_at`, `score`, `time_spent`.
  - Validates `score` and `time_spent` are integers greater than or equal to 0.
  - Belongs to a player.

- No additional domain models (e.g. sessions, auth tokens) are introduced for this MVP.
- No authentication or authorisation layer is added — all endpoints are public.

### Implementation notes

- The Ruby API uses ActiveRecord with Rails 7.2. The TypeScript API uses **TypeORM 0.3.20** (not Prisma) with a PostgreSQL adapter.
- Both APIs share the same PostgreSQL database. Table schema is managed exclusively via Rails migrations; TypeORM runs with `synchronize: false`.
- TypeORM entities use `@BeforeInsert`/`@BeforeUpdate` lifecycle hooks to populate `created_at`/`updated_at` rather than `@CreateDateColumn`/`@UpdateDateColumn`. This is required because the `tsx` dev runner (esbuild-based) does not emit decorator metadata, which those decorators depend on. A `DEFAULT now()` clause is also set at the database level as a safety net.
- The database timestamp columns carry a `DEFAULT now()` constraint added after initial migration.

---

## Testing

- Unit tests cover model validations (presence, numericality).
- Integration/request tests cover each endpoint's happy path and the primary error cases (invalid input, missing player).
- The Weekly Summary endpoint is tested with at least: a specific week with data, an empty week, and sorting by both `score` and `duration`.
- The Impact Report endpoint is tested with: multiple players across different improvement levels, a player with a single playthrough, and a player with no playthroughs (confirming exclusion).
- Tests use PostgreSQL (the same adapter as production) rather than SQLite, so query logic — including `DISTINCT ON`, `timestamptz` arithmetic, and composite indexes — is fully exercised.
- Factory helpers (FactoryBot or equivalent) are used to reduce test setup boilerplate.
- No test coverage thresholds are enforced at this stage.
