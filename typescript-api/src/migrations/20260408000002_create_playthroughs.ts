import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePlaythroughs20260408000002 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "playthroughs" (
        "id"         SERIAL      PRIMARY KEY,
        "player_id"  BIGINT      NOT NULL
                                 REFERENCES "players"("id") ON DELETE CASCADE,
        "started_at" TIMESTAMPTZ NOT NULL,
        "score"      INTEGER     NOT NULL,
        "time_spent" INTEGER     NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "index_playthroughs_on_player_id_and_created_at"
        ON "playthroughs" ("player_id", "created_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "playthroughs"`);
  }
}
