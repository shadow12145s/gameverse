import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { newId, nowIso } from '../db/database.js';

export const SESSION_COOKIE = 'gv_session';
export const CSRF_COOKIE = 'gv_csrf';

export type UserRoleName = 'USER' | 'DEVELOPER' | 'ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: UserRoleName;
  avatarUrl: string | null;
  bio: string | null;
  isActive: boolean;
  createdAt: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHmac('sha256', config.sessionSecret).update(token).digest('hex');
}

export function hashIp(ip: string | undefined): string {
  return crypto
    .createHmac('sha256', config.sessionSecret)
    .update(ip || 'unknown')
    .digest('hex')
    .slice(0, 24);
}

export function parseCookies(req: IncomingMessage): Record<string, string> {
  const raw = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function appendSetCookie(res: ServerResponse, cookieValue: string) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieValue]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieValue]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieValue]);
  }
}

export function setCookie(
  res: ServerResponse,
  name: string,
  value: string,
  opts: { httpOnly?: boolean; maxAgeSeconds?: number; sameSite?: 'Lax' | 'Strict' | 'None'; secure?: boolean }
) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/'];
  if (opts.maxAgeSeconds !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`);
  parts.push(`SameSite=${opts.sameSite || 'Lax'}`);
  if (opts.httpOnly) parts.push('HttpOnly');
  if (opts.secure ?? config.cookieSecure) parts.push('Secure');
  appendSetCookie(res, parts.join('; '));
}

export function clearCookie(res: ServerResponse, name: string, httpOnly = true) {
  setCookie(res, name, '', { httpOnly, maxAgeSeconds: 0 });
}

export function issueCsrfCookie(req: IncomingMessage, res: ServerResponse): string {
  const cookies = parseCookies(req);
  const existing = cookies[CSRF_COOKIE];
  if (existing && /^[a-f0-9]{48}$/.test(existing)) {
    return existing;
  }
  const token = crypto.randomBytes(24).toString('hex');
  setCookie(res, CSRF_COOKIE, token, { httpOnly: false, maxAgeSeconds: 60 * 60 * 24 * 7, sameSite: 'Lax' });
  return token;
}

export function verifyCsrf(req: IncomingMessage): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  // Check Origin header when present
  const origin = req.headers.origin;
  if (origin) {
    const cleanOrigin = origin.replace(/\/+$/, '');
    const hostHeader = req.headers.host;
    const sameHost =
      hostHeader &&
      (cleanOrigin === `http://${hostHeader}` || cleanOrigin === `https://${hostHeader}`);
    if (!sameHost && !config.allowedOrigins.has(cleanOrigin)) {
      return false;
    }
  }

  // Double-submit CSRF cookie + header check
  const cookies = parseCookies(req);
  const cookieToken = cookies[CSRF_COOKIE];
  const headerToken = req.headers['x-csrf-token'];
  const headerVal = Array.isArray(headerToken) ? headerToken[0] : headerToken;
  if (!cookieToken || !headerVal) return false;
  try {
    const a = Buffer.from(cookieToken, 'utf8');
    const b = Buffer.from(headerVal, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function createSession(db: DatabaseSync, res: ServerResponse, userId: string, req: IncomingMessage): void {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + config.sessionTtlMs).toISOString();
  const ip = getClientIp(req);
  const ua = (req.headers['user-agent'] || '').slice(0, 240);

  db.prepare(
    `INSERT INTO sessions (id, token_hash, user_id, ip_address, user_agent, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(newId('sess'), tokenHash, userId, ip, ua, expiresAt, nowIso());

  setCookie(res, SESSION_COOKIE, rawToken, {
    httpOnly: true,
    maxAgeSeconds: Math.floor(config.sessionTtlMs / 1000),
    sameSite: 'Lax',
  });
  issueCsrfCookie(req, res);
}

export function destroySession(db: DatabaseSync, req: IncomingMessage, res: ServerResponse): void {
  const cookies = parseCookies(req);
  const raw = cookies[SESSION_COOKIE];
  if (raw) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashToken(raw));
  }
  clearCookie(res, SESSION_COOKIE, true);
}

export function getAuthUser(db: DatabaseSync, req: IncomingMessage): AuthUser | null {
  const cookies = parseCookies(req);
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return null;
  const tokenHash = hashToken(raw);
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.username, u.display_name, u.avatar_url, u.bio, u.is_active, u.created_at,
              r.name AS role_name, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN roles r ON r.id = u.role_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash);

  if (!row) return null;
  const expiresAt = String(row.expires_at || '');
  if (!expiresAt || Date.parse(expiresAt) <= Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  if (!row.is_active) return null;

  return {
    id: String(row.id),
    email: String(row.email),
    username: String(row.username),
    displayName: String(row.display_name),
    role: (String(row.role_name) as UserRoleName) || 'USER',
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    bio: row.bio ? String(row.bio) : null,
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
  };
}

export function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded && process.env.TRUST_PROXY === 'true') {
    const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded).split(',')[0].trim();
    if (first) return first.slice(0, 64);
  }
  return (req.socket?.remoteAddress || 'unknown').slice(0, 64);
}
