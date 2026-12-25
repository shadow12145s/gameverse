import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ZodError } from 'zod';
import { config } from './config.js';
import { getDb } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { applyAppSecurityHeaders } from './security/headers.js';
import { getClientIp, verifyCsrf } from './security/auth.js';
import { checkRateLimit } from './security/rateLimit.js';
import { UrlValidationError } from './security/urlGuard.js';
import { HttpError, sendError } from './http.js';
import { handleAuthRoutes } from './routes/auth.js';
import { handlePublicRoutes } from './routes/games.js';
import { handleUserRoutes } from './routes/user.js';
import { handleAdminRoutes } from './routes/admin.js';
import { handleHostedRoutes } from './routes/hosted.js';

const STATIC_MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function serveSpaFallback(res: http.ServerResponse, pathname: string): boolean {
  if (!fs.existsSync(config.distDir)) return false;
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const candidate = path.resolve(config.distDir, rel);
  const relCheck = path.relative(config.distDir, candidate);
  if (!relCheck.startsWith('..') && !path.isAbsolute(relCheck) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    const ext = path.extname(candidate).toLowerCase();
    applyAppSecurityHeaders(res);
    res.writeHead(200, {
      'Content-Type': STATIC_MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    fs.createReadStream(candidate).pipe(res);
    return true;
  }
  const indexHtml = path.join(config.distDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    applyAppSecurityHeaders(res);
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(indexHtml).pipe(res);
    return true;
  }
  return false;
}

export function createGameverseServer(dbOverride?: ReturnType<typeof getDb>) {
  const db = dbOverride || getDb();
  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || `${config.host}:${config.port}`;
      const url = new URL(req.url || '/', `http://${host}`);
      const pathname = url.pathname;
      const method = (req.method || 'GET').toUpperCase();

      // Hosted game packages and uploaded images have their own isolated security headers
      if (handleHostedRoutes(db, req, res, pathname)) {
        return;
      }

      applyAppSecurityHeaders(res);

      if (pathname.startsWith('/api/')) {
        const ip = getClientIp(req);
        const rl = checkRateLimit(`api:${ip}`, 240, 60 * 1000);
        if (!rl.allowed) {
          res.setHeader('Retry-After', String(rl.retryAfterSeconds));
          sendError(res, 429, 'Too many requests. Please slow down.');
          return;
        }

        if (!verifyCsrf(req)) {
          sendError(res, 403, 'CSRF validation failed. Refresh the page and try again.');
          return;
        }

        if (await handleAuthRoutes(db, req, res, method, pathname)) return;
        if (await handlePublicRoutes(db, req, res, method, url)) return;
        if (await handleUserRoutes(db, req, res, method, pathname)) return;
        if (await handleAdminRoutes(db, req, res, method, url)) return;

        sendError(res, 404, `API endpoint not found: ${method} ${pathname}`);
        return;
      }

      // Serve production frontend bundle
      if (method === 'GET' && serveSpaFallback(res, pathname)) {
        return;
      }

      sendError(res, 404, 'Not found. Build the client with `pnpm build` or use the Vite dev server.');
    } catch (err) {
      if (err instanceof HttpError) {
        sendError(res, err.statusCode, err.message, err.details);
        return;
      }
      if (err instanceof UrlValidationError) {
        sendError(res, err.statusCode, err.message);
        return;
      }
      if (err instanceof ZodError) {
        sendError(
          res,
          400,
          'Validation failed.',
          err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
        );
        return;
      }
      console.error('[SERVER ERROR]', err);
      sendError(res, 500, 'An unexpected internal error occurred.');
    }
  });

  return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const db = getDb();
  const seedRes = seedDatabase(db);
  if (seedRes.adminCreated) {
    console.log(`[GAMEVERSE] Seeded owner admin account: ${seedRes.adminEmail}`);
    if (seedRes.generatedAdminPassword) {
      console.log(`[GAMEVERSE] Initial owner password saved securely to data/ADMIN_BOOTSTRAP.txt`);
    }
  }
  const server = createGameverseServer(db);
  server.listen(config.port, config.host, () => {
    console.log(`[GAMEVERSE v2.0] API & hosting server listening at http://${config.host}:${config.port}`);
  });
}
