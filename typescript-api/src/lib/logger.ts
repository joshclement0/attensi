/**
 * src/lib/logger.ts
 *
 * Zero-dependency structured logger. Format is determined by NODE_ENV:
 *
 *   development  — coloured, human-readable lines to stdout, e.g.
 *     [12:34:56.789] INFO   GET /players 200  duration_ms=12.34 ip="127.0.0.1"
 *
 *   production   — newline-delimited JSON to stdout (one object per line), e.g.
 *     {"timestamp":"2026-04-09T12:34:56.789Z","level":"info","message":"GET /players 200","duration_ms":12.34}
 *     Compatible with CloudWatch, Datadog, Loki, Fluentd, and any log aggregator
 *     that tails the container's stdout/stderr streams.
 *
 * Log level is controlled by LOG_LEVEL (debug | info | warn | error).
 * Default: "debug" in development, "info" in production.
 *
 * Usage:
 *   import { logger } from './lib/logger';
 *   logger.info('Server started', { port: 3002 });
 *   logger.error('DB connection failed', { error: err.message });
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogMeta {
  [key: string]: unknown;
}

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Numeric priority values — only emit messages at or above MIN_LEVEL.
const LEVEL_VALUES: Record<LogLevel, number> = {
  debug: 10,
  info:  20,
  warn:  30,
  error: 40,
};

function resolveMinLevel(): LogLevel {
  const raw = process.env.LOG_LEVEL?.toLowerCase();
  if (raw && raw in LEVEL_VALUES) return raw as LogLevel;
  return IS_PRODUCTION ? 'info' : 'debug';
}

const MIN_LEVEL_VALUE = LEVEL_VALUES[resolveMinLevel()];

// ANSI colour codes (development only — never emitted in production JSON)
const COLORS: Record<LogLevel, string> = {
  debug: '\x1b[37m',  // white
  info:  '\x1b[32m',  // green
  warn:  '\x1b[33m',  // yellow
  error: '\x1b[31m',  // red
};
const RESET = '\x1b[0m';

// ─── Formatters ─────────────────────────────────────────────────────────────

function formatPretty(level: LogLevel, message: string, meta?: LogMeta): string {
  // Timestamp: HH:MM:SS.mmm extracted from the ISO string — avoids a date
  // library dependency while still being fast and human-readable.
  const ts    = new Date().toISOString().slice(11, 23);
  const color = COLORS[level];
  const label = level.toUpperCase().padEnd(5);

  let line = `${color}[${ts}] ${label}${RESET}  ${message}`;

  if (meta && Object.keys(meta).length > 0) {
    const fields = Object.entries(meta)
      .map(([k, v]) => `${k}=${typeof v === 'string' ? `"${v}"` : String(v)}`)
      .join('  ');
    line += `  ${fields}`;
  }

  return line;
}

function formatJson(level: LogLevel, message: string, meta?: LogMeta): string {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message,
    ...meta,
  });
}

// ─── Core write ─────────────────────────────────────────────────────────────

function write(level: LogLevel, message: string, meta?: LogMeta): void {
  if (LEVEL_VALUES[level] < MIN_LEVEL_VALUE) return;

  const line = IS_PRODUCTION
    ? formatJson(level, message, meta)
    : formatPretty(level, message, meta);

  // In production, route errors to stderr so that log aggregators can separate
  // the error stream from the access-log stream without additional parsing.
  const stream = (IS_PRODUCTION && level === 'error')
    ? process.stderr
    : process.stdout;

  stream.write(line + '\n');
}

// ─── Public API ─────────────────────────────────────────────────────────────

export const logger = {
  debug: (message: string, meta?: LogMeta): void => write('debug', message, meta),
  info:  (message: string, meta?: LogMeta): void => write('info',  message, meta),
  warn:  (message: string, meta?: LogMeta): void => write('warn',  message, meta),
  error: (message: string, meta?: LogMeta): void => write('error', message, meta),
};
