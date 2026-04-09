import 'reflect-metadata';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { PlayerEntity } from '../entities/PlayerEntity';
import { PlaythroughEntity } from '../entities/PlaythroughEntity';

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  synchronize: false,
  logging: process.env.NODE_ENV !== 'production',
  entities: [PlayerEntity, PlaythroughEntity],
  migrations: [join(__dirname, '../migrations/*.{ts,js}')],
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
});
