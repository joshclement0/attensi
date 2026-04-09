import { AppDataSource } from '../lib/dataSource';
import { PlayerEntity } from '../entities/PlayerEntity';

export class ValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join(', '));
    this.name = 'ValidationError';
  }
}

export interface WeeklySummaryRow {
  id: number;
  name: string;
  total_score: number;
  total_duration: number;
}

export interface ImpactReportRow {
  id: number;
  name: string;
  impact: number;
}

export interface WeeklyImpactRow {
  id: number;
  name: string;
  weekly_impact: number;
}

export class Player {
  private readonly id: number;
  private readonly name: string;
  private readonly personalBest: number | null;
  private readonly createdAt: Date;
  private readonly updatedAt: Date;

  constructor(data: { id: number; name: string; personalBest: number | null; createdAt: Date; updatedAt: Date }) {
    this.id          = data.id;
    this.name        = data.name;
    this.personalBest = data.personalBest;
    this.createdAt   = data.createdAt;
    this.updatedAt   = data.updatedAt;
  }

  getId():           number          { return this.id; }
  getName():         string          { return this.name; }
  getPersonalBest(): number | null   { return this.personalBest; }
  getCreatedAt():    Date            { return this.createdAt; }
  getUpdatedAt():    Date            { return this.updatedAt; }

  toJSON() {
    return {
      id:            this.id,
      name:          this.name,
      personal_best: this.personalBest,
      created_at:    this.createdAt,
      updated_at:    this.updatedAt,
    };
  }

  // --- Validation ----------------------------------------------------------

  static validate(name: unknown): string[] {
    const errors: string[] = [];
    if (typeof name !== 'string' || name.trim().length === 0) {
      errors.push("Name can't be blank");
    } else if (name.length > 255) {
      errors.push('Name is too long (maximum 255 characters)');
    }
    return errors;
  }

  // --- Persistence ---------------------------------------------------------

  static async create(name: string): Promise<Player> {
    const errors = Player.validate(name);
    if (errors.length > 0) throw new ValidationError(errors);

    const repo   = AppDataSource.getRepository(PlayerEntity);
    const entity = repo.create({ name, personalBest: null });
    const saved  = await repo.save(entity);
    return new Player(saved);
  }

  static async updatePersonalBest(id: number, score: number): Promise<void> {
    await AppDataSource.getRepository(PlayerEntity)
      .createQueryBuilder()
      .update()
      .set({ personalBest: score })
      .where('id = :id AND (personal_best IS NULL OR personal_best < :score)', { id, score })
      .execute();
  }

  static async findAll(): Promise<Player[]> {
    const repo    = AppDataSource.getRepository(PlayerEntity);
    const records = await repo.find({ order: { createdAt: 'DESC' } });
    return records.map((r) => new Player(r));
  }

  static async findById(id: number): Promise<Player | null> {
    const repo   = AppDataSource.getRepository(PlayerEntity);
    const record = await repo.findOneBy({ id });
    return record ? new Player(record) : null;
  }

  // --- Aggregate queries ---------------------------------------------------

  /**
   * Returns players with summed score and duration for the ISO week containing
   * `date` (weeks start Monday 00:00:00 UTC).
   * Sorted descending by `sortBy` ('score' | 'duration').
   */
  static async weeklySummary(
    date: Date,
    sortBy: 'score' | 'duration' = 'score'
  ): Promise<WeeklySummaryRow[]> {
    const weekStart = getWeekStart(date);
    const weekEnd   = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    const orderBy   = sortBy === 'duration' ? 'total_duration' : 'total_score';

    const rows: WeeklySummaryRow[] = await AppDataSource.query(
      `SELECT
         players.id,
         players.name,
         SUM(playthroughs.score)::int       AS total_score,
         SUM(playthroughs.time_spent)::int  AS total_duration
       FROM players
       INNER JOIN playthroughs ON playthroughs.player_id = players.id
       WHERE playthroughs.created_at >= $1
         AND playthroughs.created_at <  $2
       GROUP BY players.id, players.name
       ORDER BY ${orderBy} DESC`,
      [weekStart, weekEnd]
    );

    return rows.map((r) => ({
      id:             Number(r.id),
      name:           r.name,
      total_score:    Number(r.total_score),
      total_duration: Number(r.total_duration),
    }));
  }

  /**
   * Returns all players with at least one playthrough, sorted by impact descending.
   * Impact = best_score − first_score (score of earliest created_at row).
   */
  static async impactReport(): Promise<ImpactReportRow[]> {
    const rows: ImpactReportRow[] = await AppDataSource.query(
      `SELECT
         players.id,
         players.name,
         (max_scores.best_score - first_scores.first_score)::int AS impact
       FROM players
       INNER JOIN (
         SELECT DISTINCT ON (player_id)
           player_id,
           score AS first_score
         FROM playthroughs
         ORDER BY player_id, created_at ASC
       ) first_scores ON first_scores.player_id = players.id
       INNER JOIN (
         SELECT player_id, MAX(score) AS best_score
         FROM playthroughs
         GROUP BY player_id
       ) max_scores ON max_scores.player_id = players.id
       ORDER BY impact DESC`
    );

    return rows.map((r) => ({
      id:     Number(r.id),
      name:   r.name,
      impact: Number(r.impact),
    }));
  }

  /**
   * Returns players who have at least one playthrough in the ISO week containing
   * `date`, sorted descending by weekly_impact.
   * Weekly impact = MAX(score) − MIN(score) within the week.
   */
  static async weeklyImpactReport(date: Date): Promise<WeeklyImpactRow[]> {
    const weekStart = getWeekStart(date);
    const weekEnd   = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);

    const rows: WeeklyImpactRow[] = await AppDataSource.query(
      `SELECT
         players.id,
         players.name,
         (MAX(playthroughs.score) - MIN(playthroughs.score))::int AS weekly_impact
       FROM players
       INNER JOIN playthroughs ON playthroughs.player_id = players.id
       WHERE playthroughs.created_at >= $1
         AND playthroughs.created_at <  $2
       GROUP BY players.id, players.name
       ORDER BY weekly_impact DESC`,
      [weekStart, weekEnd]
    );

    return rows.map((r) => ({
      id:            Number(r.id),
      name:          r.name,
      weekly_impact: Number(r.weekly_impact),
    }));
  }
}

// ---------------------------------------------------------------------------

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (day - 1));
  d.setUTCHours(0, 0, 0, 0);
  return d;
}
