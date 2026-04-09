import 'reflect-metadata';
import { AppDataSource } from './lib/dataSource';
import app from './app';
import { logger } from './lib/logger';

const port = process.env.PORT ? parseInt(process.env.PORT) : 3002;

AppDataSource.initialize()
  .then(() => {
    logger.info('TypeORM connected');
    app.listen(port, '0.0.0.0', () => {
      logger.info(`TypeScript API running on port ${port}`);
    });
  })
  .catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    logger.error('TypeORM failed to connect', { error: message });
    process.exit(1);
  });
