/**
 * Lightweight structured logger for SM3 Flow.
 * Emits JSON lines suitable for Vercel / platform log aggregation.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogFields {
  [key: string]: unknown;
}

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const configuredLevel = (process.env.LOG_LEVEL as LogLevel) || 'info';
const minLevel = LEVEL_ORDER[configuredLevel] ?? 20;

function emit(level: LogLevel, message: string, fields?: LogFields) {
  if (LEVEL_ORDER[level] < minLevel) return;

  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    service: 'sm3-flow',
    runtime: process.env.VERCEL ? 'vercel' : 'node',
    ...fields,
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (message: string, fields?: LogFields) => emit('debug', message, fields),
  info: (message: string, fields?: LogFields) => emit('info', message, fields),
  warn: (message: string, fields?: LogFields) => emit('warn', message, fields),
  error: (message: string, fields?: LogFields) => emit('error', message, fields),
};
