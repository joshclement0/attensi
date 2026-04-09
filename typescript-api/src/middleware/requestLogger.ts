/**
 * src/middleware/requestLogger.ts
 *
 * Express middleware that emits one structured log line per completed request.
 *
 * Timing uses process.hrtime.bigint() (nanosecond resolution, monotonic clock)
 * so it is unaffected by system clock adjustments.
 *
 * --- Sampling ---
 * Set LOG_SAMPLE_RATE=0.1 to log only 10 % of 2xx/3xx responses.
 * 4xx/5xx responses and unhandled exceptions are always logged.
 * Default: 1.0 (log every request).
 *
 * --- Health-check suppression ---
 * GET /health is excluded. Orchestrator probes run every few seconds and
 * produce noise with zero diagnostic value.
 *
 * Log levels by status range:
 *   2xx / 3xx → info
 *   4xx       → warn   (client errors — worth noting but not urgent)
 *   5xx       → error  (server errors — always log, routed to stderr in prod)
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../lib/logger';

const SAMPLE_RATE    = Math.min(1, Math.max(0, parseFloat(process.env.LOG_SAMPLE_RATE ?? '1.0')));
const EXCLUDED_PATHS = new Set(['/health']);

// ─── Helpers ────────────────────────────────────────────────────────────────

function clientIp(req: Request): string {
  // X-Forwarded-For is set by load balancers/proxies; prefer it over the raw
  // socket address so the real client IP is recorded.
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
  return req.socket.remoteAddress ?? 'unknown';
}

function shouldLog(path: string, status: number): boolean {
  if (EXCLUDED_PATHS.has(path)) return false;   // suppress probe traffic
  if (status >= 400) return true;               // always log errors
  return SAMPLE_RATE >= 1.0 || Math.random() < SAMPLE_RATE;
}

// ─── Middleware ──────────────────────────────────────────────────────────────

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const started = process.hrtime.bigint();  // nanoseconds, monotonic

  // 'finish' fires when the response has been flushed to the OS buffer.
  // Using an event rather than wrapping next() means the log entry records
  // the true end-to-end server time, including async route handler work.
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1_000_000;
    const status     = res.statusCode;
    const path       = req.path;

    if (!shouldLog(path, status)) return;

    const meta = {
      method:      req.method,
      path,
      status,
      duration_ms: parseFloat(durationMs.toFixed(2)),
      ip:          clientIp(req),
    };

    const summary = `${req.method} ${path} ${status}`;

    if (status >= 500) {
      logger.error(summary, meta);
    } else if (status >= 400) {
      logger.warn(summary, meta);
    } else {
      logger.info(summary, meta);
    }
  });

  next();
}
