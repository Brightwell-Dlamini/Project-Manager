/**
 * Production security middleware for SM3 Flow Express application.
 * Applies standard security headers and attaches a request ID.
 */

import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import { logger } from '../lib/logger.ts';

export interface RequestWithId extends Request {
  requestId?: string;
}

/**
 * Apply a baseline set of security response headers.
 * Compatible with both long-running Node and Vercel serverless.
 */
export function securityHeaders(req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.path.startsWith('/api/')) {
    res.setHeader('X-Frame-Options', 'DENY');
  }
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0'); // modern browsers rely on CSP; avoid legacy mode
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  );
  // HSTS only when served over HTTPS (production)
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

/**
 * Attach a short request ID for correlation in logs and responses.
 */
export function requestId(req: RequestWithId, res: Response, next: NextFunction) {
  const incoming = req.headers['x-request-id'];
  const id =
    typeof incoming === 'string' && incoming.trim().length > 0
      ? incoming.trim().slice(0, 64)
      : crypto.randomUUID().slice(0, 12);
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}

/**
 * Lightweight request logger (method, path, status, duration).
 * Skips high-frequency health checks in production to reduce noise.
 */
export function requestLogger(req: RequestWithId, res: Response, next: NextFunction) {
  const start = Date.now();
  const path = req.path || req.url;

  res.on('finish', () => {
    if (path === '/api/health' && process.env.NODE_ENV === 'production') {
      return;
    }
    logger.info('http_request', {
      requestId: req.requestId,
      method: req.method,
      path,
      status: res.statusCode,
      durationMs: Date.now() - start,
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 120) : undefined,
    });
  });

  next();
}
