import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  createSession,
  destroySession,
  getAuthUser,
  getClientIp,
  hashPassword,
  issueCsrfCookie,
  verifyPassword,
} from '../security/auth.js';
import { checkRateLimit } from '../security/rateLimit.js';
import { cleanText, isSafeHttpOrRelativeUrl, slugify } from '../security/sanitize.js';
import { newId, nowIso } from '../db/database.js';
import { writeAuditLog } from '../services/audit.js';
import { HttpError, readJsonBody, sendJson } from '../http.js';

const registerSchema = z.object({
  email: z.string().email().max(180),
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_.-]+$/),
  displayName: z.string().min(2).max(60),
  password: z.string().min(8).max(128),
  accountType: z.enum(['USER', 'DEVELOPER']).optional().default('USER'),
  studioName: z.string().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().min(3).max(180),
  password: z.string().min(1).max(128),
});

const profileUpdateSchema = z.object({
  displayName: z.string().min(2).max(60).optional(),
  bio: z.string().max(500).optional(),
  avatarUrl: z.string().max(500).nullable().optional(),
  studioName: z.string().max(80).optional(),
  websiteUrl: z.string().max(300).optional(),
});

export async function handleAuthRoutes(
  db: DatabaseSync,
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string
): Promise<boolean> {
  if (method === 'GET' && pathname === '/api/auth/csrf') {
    const token = issueCsrfCookie(req, res);
    sendJson(res, 200, { csrfToken: token });
    return true;
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const csrfToken = issueCsrfCookie(req, res);
    const user = getAuthUser(db, req);
    if (!user) {
      sendJson(res, 200, { user: null, csrfToken });
      return true;
    }
    const dev = db
      .prepare(`SELECT studio_name, website_url, bio, verified FROM developer_profiles WHERE user_id = ?`)
      .get(user.id);
    sendJson(res, 200, {
      user: {
        ...user,
        developerProfile: dev
          ? {
              studioName: String(dev.studio_name),
              websiteUrl: dev.website_url ? String(dev.website_url) : null,
              bio: dev.bio ? String(dev.bio) : null,
              verified: Boolean(dev.verified),
            }
          : null,
      },
      csrfToken,
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/register') {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`register:${ip}`, 10, 15 * 60 * 1000);
    if (!rl.allowed) {
      throw new HttpError(429, `Too many registration attempts. Try again in ${rl.retryAfterSeconds}s.`);
    }

    const regSetting = db.prepare(`SELECT value FROM site_settings WHERE key = 'allowRegistration'`).get();
    if (regSetting && regSetting.value === 'false') {
      throw new HttpError(403, 'New registrations are currently disabled by the administrator.');
    }

    const body = registerSchema.parse(await readJsonBody(req));
    const email = body.email.toLowerCase().trim();
    const username = body.username.toLowerCase().trim();

    const exists = db
      .prepare(`SELECT id FROM users WHERE lower(email) = ? OR lower(username) = ?`)
      .get(email, username);
    if (exists) {
      throw new HttpError(409, 'An account with this email or username already exists.');
    }

    const userId = newId('user');
    const roleId = body.accountType === 'DEVELOPER' ? 'role_developer' : 'role_user';
    const ts = nowIso();

    db.prepare(
      `INSERT INTO users (id, email, username, display_name, password_hash, is_active, role_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(userId, email, username, cleanText(body.displayName, 60), hashPassword(body.password), roleId, ts, ts);

    if (body.accountType === 'DEVELOPER') {
      db.prepare(
        `INSERT INTO developer_profiles (id, user_id, studio_name, bio, verified, created_at, updated_at)
         VALUES (?, ?, ?, '', 0, ?, ?)`
      ).run(newId('dev'), userId, cleanText(body.studioName || body.displayName, 80), ts, ts);
    }

    createSession(db, res, userId, req);
    writeAuditLog(db, {
      actorId: userId,
      action: 'USER_REGISTERED',
      targetType: 'USER',
      targetId: userId,
      details: { accountType: body.accountType },
      ipAddress: ip,
    });

    sendJson(res, 201, {
      user: {
        id: userId,
        email,
        username,
        displayName: cleanText(body.displayName, 60),
        role: body.accountType,
        avatarUrl: null,
        bio: null,
        isActive: true,
        createdAt: ts,
      },
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`login:${ip}`, 15, 10 * 60 * 1000);
    if (!rl.allowed) {
      throw new HttpError(429, `Too many login attempts. Try again in ${rl.retryAfterSeconds}s.`);
    }

    const body = loginSchema.parse(await readJsonBody(req));
    const identifier = body.email.toLowerCase().trim();
    const userRow = db
      .prepare(
        `SELECT u.id, u.email, u.username, u.display_name, u.password_hash, u.avatar_url, u.bio, u.is_active, u.created_at,
                r.name AS role_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE lower(u.email) = ? OR lower(u.username) = ?
         LIMIT 1`
      )
      .get(identifier, identifier);

    if (!userRow || !verifyPassword(body.password, String(userRow.password_hash))) {
      writeAuditLog(db, {
        action: 'LOGIN_FAILED',
        targetType: 'AUTH',
        severity: 'SECURITY',
        details: { identifier },
        ipAddress: ip,
      });
      throw new HttpError(401, 'Invalid email/username or password.');
    }

    if (!userRow.is_active) {
      throw new HttpError(403, 'This account has been deactivated by an administrator.');
    }

    createSession(db, res, String(userRow.id), req);
    writeAuditLog(db, {
      actorId: String(userRow.id),
      action: 'LOGIN_SUCCEEDED',
      targetType: 'AUTH',
      targetId: String(userRow.id),
      ipAddress: ip,
    });

    sendJson(res, 200, {
      user: {
        id: String(userRow.id),
        email: String(userRow.email),
        username: String(userRow.username),
        displayName: String(userRow.display_name),
        role: String(userRow.role_name),
        avatarUrl: userRow.avatar_url ? String(userRow.avatar_url) : null,
        bio: userRow.bio ? String(userRow.bio) : null,
        isActive: true,
        createdAt: String(userRow.created_at),
      },
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const user = getAuthUser(db, req);
    destroySession(db, req, res);
    if (user) {
      writeAuditLog(db, {
        actorId: user.id,
        action: 'LOGOUT',
        targetType: 'AUTH',
        targetId: user.id,
        ipAddress: getClientIp(req),
      });
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === 'PATCH' && pathname === '/api/auth/profile') {
    const user = getAuthUser(db, req);
    if (!user) throw new HttpError(401, 'Authentication required.');
    const body = profileUpdateSchema.parse(await readJsonBody(req));
    if (body.avatarUrl && !isSafeHttpOrRelativeUrl(body.avatarUrl)) {
      throw new HttpError(400, 'Avatar URL must be an HTTP(S) URL or local asset path.');
    }
    if (body.websiteUrl && !isSafeHttpOrRelativeUrl(body.websiteUrl)) {
      throw new HttpError(400, 'Website URL must use HTTP or HTTPS.');
    }

    const displayName = body.displayName ? cleanText(body.displayName, 60) : user.displayName;
    const bio = body.bio !== undefined ? cleanText(body.bio, 500) : user.bio;
    const avatarUrl = body.avatarUrl !== undefined ? body.avatarUrl : user.avatarUrl;
    const ts = nowIso();

    db.prepare(`UPDATE users SET display_name = ?, bio = ?, avatar_url = ?, updated_at = ? WHERE id = ?`).run(
      displayName,
      bio,
      avatarUrl,
      ts,
      user.id
    );

    if (body.studioName !== undefined) {
      const studioName = cleanText(body.studioName, 80) || slugify(displayName);
      const existingDev = db.prepare(`SELECT id FROM developer_profiles WHERE user_id = ?`).get(user.id);
      if (existingDev) {
        db.prepare(`UPDATE developer_profiles SET studio_name = ?, website_url = ?, updated_at = ? WHERE user_id = ?`).run(
          studioName,
          body.websiteUrl ?? null,
          ts,
          user.id
        );
      } else {
        db.prepare(
          `INSERT INTO developer_profiles (id, user_id, studio_name, website_url, bio, verified, created_at, updated_at)
           VALUES (?, ?, ?, ?, '', 0, ?, ?)`
        ).run(newId('dev'), user.id, studioName, body.websiteUrl ?? null, ts, ts);
      }
    }

    sendJson(res, 200, {
      user: { ...user, displayName, bio, avatarUrl },
    });
    return true;
  }

  return false;
}
