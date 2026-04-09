import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPersonalBestToPlayers20260408000003 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "personal_best" INTEGER
    `);
    await queryRunner.query(`
      UPDATE "players"
      SET "personal_best" = (
        SELECT MAX("score")
        FROM "playthroughs"
        WHERE "playthroughs"."player_id" = "players"."id"
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "players" DROP COLUMN IF EXISTS "personal_best"`);
  }
}
