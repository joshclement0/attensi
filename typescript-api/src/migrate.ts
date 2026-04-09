import 'reflect-metadata';
import { AppDataSource } from './lib/dataSource';

async function main(): Promise<void> {
  await AppDataSource.initialize();
  console.log('Running migrations...');
  const applied = await AppDataSource.runMigrations();
  console.log(`Applied ${applied.length} migration(s).`);
  await AppDataSource.destroy();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
