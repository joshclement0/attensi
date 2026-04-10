import 'reflect-metadata';
import { AppDataSource } from './lib/dataSource';

async function main(): Promise<void> {
  await AppDataSource.initialize();

  const result = await AppDataSource.query<{ count: string }[]>(
    'SELECT COUNT(*)::int AS count FROM players'
  );
  const existing = parseInt(result[0].count, 10);

  // If a previous seed run was interrupted (partial data), start clean.
  if (existing > 0 && existing < 15) {
    console.log(`Partial seed detected (${existing} player(s)). Cleaning up...`);
    await AppDataSource.query('DELETE FROM players');
  }

  if (existing > 0 && existing >= 15) {
    console.log(`Database already has ${existing} player(s) — skipping seed.`);
    await AppDataSource.destroy();
    return;
  }

  console.log('Seeding database with 15 players and ~20 playthroughs each...');

  const now = Date.now();

  const starTrekNames = [
    'James Kirk', 'Spock', 'Leonard McCoy', 'Montgomery Scott',
    'Hikaru Sulu', 'Nyota Uhura', 'Pavel Chekov', 'Jean-Luc Picard',
    'William Riker', 'Data', 'Deanna Troi', 'Geordi La Forge',
    'Worf', 'Beverly Crusher', 'Benjamin Sisko',
  ];

  for (let i = 0; i < starTrekNames.length; i++) {
    const playerRows = await AppDataSource.query<{ id: number }[]>(
      `INSERT INTO players (name, created_at, updated_at)
       VALUES ($1, NOW(), NOW()) RETURNING id`,
      [starTrekNames[i]]
    );
    const playerId = playerRows[0].id;

    const baseScore = Math.floor(Math.random() * 200) + 100; // 100–300
    const step      = Math.floor(Math.random() * 16) + 10;   // 10–25 per playthrough

    for (let j = 0; j < 20; j++) {
      // Spread evenly across 28 days oldest-first, with ±18 h jitter.
      // Clamp so that started_at is always at least 60 s in the past.
      const nominalMs  = (27 - (j * 27) / 19) * 86_400_000;
      const jitterMs   = (Math.random() * 2 - 1) * 18 * 3_600_000;
      const offsetMs   = Math.max(nominalMs + jitterMs, 60_000);
      const startedAt  = new Date(now - offsetMs);

      const score     = Math.max(1, baseScore + j * step + Math.floor(Math.random() * 31) - 15);
      const timeSpent = Math.floor(Math.random() * 541) + 60; // 60–600 s

      await AppDataSource.query(
        `INSERT INTO playthroughs
           (player_id, started_at, score, time_spent, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $2, $2)`,
        [playerId, startedAt, score, timeSpent]
      );
    }

    await AppDataSource.query(
      `UPDATE players
       SET personal_best = (SELECT MAX(score) FROM playthroughs WHERE player_id = $1)
       WHERE id = $1`,
      [playerId]
    );
  }

  console.log('Done! Seeded 15 players with 20 playthroughs each.');
  await AppDataSource.destroy();
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
