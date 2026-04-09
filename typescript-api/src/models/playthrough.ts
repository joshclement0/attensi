import { EntityManager } from 'typeorm';
import { AppDataSource } from '../lib/dataSource';
import { PlayerEntity } from '../entities/PlayerEntity';
import { PlaythroughEntity } from '../entities/PlaythroughEntity';
import { ValidationError } from './player';

// Maximum clock-skew tolerance for client-provided started_at (ms).
const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;

export class Playthrough {
  private readonly id:        number;
  private readonly playerId:  number;
  private readonly startedAt: Date;
  private readonly score:     number;
  private readonly timeSpent: number;
  // Server-set receipt time — authoritative ordering source (acts as recorded_at).
  private readonly createdAt: Date;
  private readonly updatedAt: Date;

  constructor(data: {
    id: number;
    playerId: number;
    startedAt: Date;
    score: number;
    timeSpent: number;
    createdAt: Date;
    updatedAt: Date;
  }) {
    this.id        = data.id;
    this.playerId  = data.playerId;
    this.startedAt = data.startedAt;
    this.score     = data.score;
    this.timeSpent = data.timeSpent;
    this.createdAt = data.createdAt;
    this.updatedAt = data.updatedAt;
  }

  getId():        number { return this.id; }
  getPlayerId():  number { return this.playerId; }
  getStartedAt(): Date   { return this.startedAt; }
  getScore():     number { return this.score; }
  getTimeSpent(): number { return this.timeSpent; }
  getCreatedAt(): Date   { return this.createdAt; }
  getUpdatedAt(): Date   { return this.updatedAt; }

  toJSON() {
    return {
      id:         this.id,
      player_id:  this.playerId,
      started_at: this.startedAt,
      score:      this.score,
      time_spent: this.timeSpent,
      created_at: this.createdAt,
      updated_at: this.updatedAt,
    };
  }

  // --- Validation ----------------------------------------------------------

  static validate(data: {
    startedAt: unknown;
    score: unknown;
    timeSpent: unknown;
  }): string[] {
    const errors: string[] = [];

    if (!data.startedAt) {
      errors.push("started_at can't be blank");
    } else {
      const ts = new Date(data.startedAt as string);
      if (isNaN(ts.getTime())) {
        errors.push('started_at is not a valid ISO 8601 timestamp');
      } else if (ts.getTime() > Date.now() + CLOCK_SKEW_TOLERANCE_MS) {
        errors.push('started_at cannot be in the future');
      }
    }

    if (data.score === undefined || data.score === null) {
      errors.push("score can't be blank");
    } else if (!Number.isInteger(data.score) || (data.score as number) < 0) {
      errors.push('score must be a non-negative integer');
    }

    if (data.timeSpent === undefined || data.timeSpent === null) {
      errors.push("time_spent can't be blank");
    } else if (!Number.isInteger(data.timeSpent) || (data.timeSpent as number) < 0) {
      errors.push('time_spent must be a non-negative integer');
    }

    return errors;
  }

  // --- Persistence ---------------------------------------------------------

  static async create(
    playerId: number,
    data: { startedAt: unknown; score: unknown; timeSpent: unknown }
  ): Promise<{ playthrough: Playthrough; newPersonalBest: boolean; personalBestImprovement: number | null }> {
    const errors = Playthrough.validate(data);
    if (errors.length > 0) throw new ValidationError(errors);

    return AppDataSource.transaction('SERIALIZABLE', async (em: EntityManager) => {
      // Read previous score inside the transaction for consistency
      const prevRows = await em.query(
        `SELECT score FROM playthroughs WHERE player_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [playerId]
      );
      const previousScore: number | null = prevRows[0] ? parseInt(prevRows[0].score, 10) : null;

      // Read best-ever improvement inside the transaction
      let bestEverImprovement: number | null = null;
      if (previousScore !== null) {
        const impRows = await em.query(
          `SELECT MAX(score - prev_score) AS best_improvement
           FROM (
             SELECT score, LAG(score) OVER (ORDER BY created_at ASC) AS prev_score
             FROM playthroughs
             WHERE player_id = $1
           ) pairs
           WHERE prev_score IS NOT NULL`,
          [playerId]
        );
        const val = impRows[0]?.best_improvement;
        bestEverImprovement = val !== null && val !== undefined ? parseInt(val, 10) : null;
      }

      // Insert the new playthrough
      const repo   = em.getRepository(PlaythroughEntity);
      const entity = repo.create({
        playerId,
        startedAt: new Date(data.startedAt as string),
        score:     data.score     as number,
        timeSpent: data.timeSpent as number,
      });
      const saved      = await repo.save(entity);
      const playthrough = new Playthrough(saved);

      // Atomic conditional personal_best update
      await em.createQueryBuilder()
        .update(PlayerEntity)
        .set({ personalBest: data.score as number })
        .where('id = :id AND (personal_best IS NULL OR personal_best < :score)', {
          id: playerId,
          score: data.score as number,
        })
        .execute();

      // Compute new_personal_best flag
      let newPersonalBest: boolean;
      let personalBestImprovement: number | undefined;
      if (previousScore === null) {
        newPersonalBest = true;
      } else {
        const currentImprovement = playthrough.getScore() - previousScore;
        newPersonalBest          = currentImprovement > (bestEverImprovement ?? 0);
        if (newPersonalBest) {
          personalBestImprovement = currentImprovement;
        }
      }

      return { playthrough, newPersonalBest, personalBestImprovement: personalBestImprovement ?? null };
    });
  }

  private static async previousScoreFor(playerId: number): Promise<number | null> {
    const rows = await AppDataSource.query(
      `SELECT score FROM playthroughs WHERE player_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [playerId]
    );
    return rows[0] ? parseInt(rows[0].score, 10) : null;
  }

  private static async bestImprovementFor(playerId: number): Promise<number | null> {
    const rows = await AppDataSource.query(
      `SELECT MAX(score - prev_score) AS best_improvement
       FROM (
         SELECT score, LAG(score) OVER (ORDER BY created_at ASC) AS prev_score
         FROM playthroughs
         WHERE player_id = $1
       ) pairs
       WHERE prev_score IS NOT NULL`,
      [playerId]
    );
    const val = rows[0]?.best_improvement;
    return val !== null && val !== undefined ? parseInt(val, 10) : null;
  }

  static async forPlayer(playerId: number): Promise<Playthrough[]> {
    const records = await AppDataSource.getRepository(PlaythroughEntity)
      .find({ where: { playerId }, order: { createdAt: 'DESC' } });
    return records.map((r) => new Playthrough(r));
  }

  /**
   * Returns all playthroughs for a player whose server receipt time (created_at)
   * falls within the Monday-anchored ISO week containing `date`, in UTC.
   */
  static async forWeek(playerId: number, date: Date): Promise<Playthrough[]> {
    const weekStart = getWeekStart(date);
    const weekEnd   = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);

    const records = await AppDataSource.getRepository(PlaythroughEntity)
      .createQueryBuilder('pt')
      .where('pt.player_id = :playerId', { playerId })
      .andWhere('pt.created_at >= :weekStart', { weekStart })
      .andWhere('pt.created_at < :weekEnd',   { weekEnd })
      .orderBy('pt.created_at', 'ASC')
      .getMany();

    return records.map((r) => new Playthrough(r));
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
