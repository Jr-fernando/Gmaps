import { dbGet, dbRun, isCloudflareDatabaseEnabled } from '../db.js';

const clients = new Map();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 120;

const hashKey = async (value) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const limiter = (namespace, maxRequests) => async (req, res, next) => {
  const client = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  if (isCloudflareDatabaseEnabled()) {
    try {
      const key = `${namespace}:${await hashKey(client)}`;
      const startedAt = new Date(now).toISOString();
      const expiresAt = new Date(now + WINDOW_MS).toISOString();
      await dbRun(`INSERT INTO rate_limits (key, count, window_started_at, expires_at) VALUES (?, 1, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          count = CASE WHEN rate_limits.expires_at <= excluded.window_started_at THEN 1 ELSE rate_limits.count + 1 END,
          window_started_at = CASE WHEN rate_limits.expires_at <= excluded.window_started_at THEN excluded.window_started_at ELSE rate_limits.window_started_at END,
          expires_at = CASE WHEN rate_limits.expires_at <= excluded.window_started_at THEN excluded.expires_at ELSE rate_limits.expires_at END`, [key, startedAt, expiresAt]);
      const record = await dbGet('SELECT count, expires_at FROM rate_limits WHERE key = ?', [key]);
      res.setHeader('RateLimit-Limit', maxRequests);
      res.setHeader('RateLimit-Remaining', Math.max(0, maxRequests - Number(record?.count || 0)));
      if (Number(record?.count || 0) > maxRequests) {
        res.setHeader('Retry-After', Math.max(1, Math.ceil((Date.parse(record.expires_at) - now) / 1000)));
        return res.status(429).json({ error: 'Muitas requisições. Tente novamente em instantes.' });
      }
      return next();
    } catch (error) {
      return next(error);
    }
  }

  const key = `${namespace}:${client}`;
  const record = clients.get(key);
  const current = !record || now - record.startedAt >= WINDOW_MS
    ? { startedAt: now, count: 1 }
    : { ...record, count: record.count + 1 };

  clients.set(key, current);
  res.setHeader('RateLimit-Limit', maxRequests);
  res.setHeader('RateLimit-Remaining', Math.max(0, maxRequests - current.count));
  if (current.count > maxRequests) {
    res.setHeader('Retry-After', Math.ceil((WINDOW_MS - (now - current.startedAt)) / 1000));
    return res.status(429).json({ error: 'Muitas requisições. Tente novamente em instantes.' });
  }
  return next();
};

export const rateLimit = limiter('api', MAX_REQUESTS);
export const authRateLimit = limiter('auth', 12);
