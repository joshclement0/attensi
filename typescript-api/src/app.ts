import 'reflect-metadata';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import playersRouter      from './routes/players';
import playthroughsRouter from './routes/playthroughs';
import reportsRouter      from './routes/reports';
import { requestLogger }  from './middleware/requestLogger';
import { logger }         from './lib/logger';

const app = express();

app.use(cors());
app.use(express.json());

// Request logger runs before routing so every request — including 404s from
// unknown paths — is captured. Health-check suppression is handled inside the
// middleware itself.
app.use(requestLogger);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', message: 'Hello from TypeScript API' });
});

app.use('/players', playersRouter);
app.use('/players/:playerId/playthroughs', playthroughsRouter);
app.use('/', reportsRouter);

// Global error handler — catches any unhandled thrown errors in route handlers.
// Logs to the structured logger (stderr in production, stdout in development)
// before returning a generic 500 to the client so internal details are never
// leaked in the response body.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = err instanceof Error ? err.message : String(err);
  const stack   = err instanceof Error ? err.stack   : undefined;
  logger.error('Unhandled error', { error: message, stack });
  res.status(500).json({ error: 'Internal server error' });
});

export default app;
