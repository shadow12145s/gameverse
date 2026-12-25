import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { getAuthUser } from '../security/auth.js';
import { applyHostedGameHeaders } from '../security/headers.js';
import { storage } from '../storage/adapter.js';
import { sendError } from '../http.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.data': 'application/octet-stream',
  '.pck': 'application/octet-stream',
  '.unityweb': 'application/octet-stream',
};

const SAFE_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);

export function handleHostedRoutes(
  db: DatabaseSync,
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string
): boolean {
  // Uploaded thumbnails / banners
  if (pathname.startsWith('/uploads/images/')) {
    const filename = path.posix.basename(pathname);
    if (!filename || filename.includes('..') || !SAFE_IMAGE_EXTS.has(path.extname(filename).toLowerCase())) {
      sendError(res, 404, 'Image not found.');
      return true;
    }
    const filePath = storage.getObjectPath(`images/${filename}`);
    if (!filePath) {
      sendError(res, 404, 'Image not found.');
      return true;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=604800, immutable',
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  }

  // Hosted static HTML5 game files: /hosted/:slug/:version/*
  if (!pathname.startsWith('/hosted/')) return false;

  const rest = pathname.slice('/hosted/'.length);
  const parts = rest.split('/').filter(Boolean);
  if (parts.length < 2) {
    sendError(res, 404, 'Hosted game file not found.');
    return true;
  }
  const slug = parts[0];
  const version = parts[1];
  if (!/^[a-z0-9-]+$/.test(slug) || !/^[a-zA-Z0-9._-]+$/.test(version) || version.includes('..')) {
    sendError(res, 400, 'Invalid hosted game path.');
    return true;
  }

  const game = db
    .prepare(`SELECT id, publish_status, owner_id FROM games WHERE slug = ? LIMIT 1`)
    .get(slug);
  if (!game) {
    sendError(res, 404, 'Hosted game not found.');
    return true;
  }
  if (String(game.publish_status) !== 'PUBLISHED') {
    const user = getAuthUser(db, req);
    if (!user || (user.role !== 'ADMIN' && user.id !== String(game.owner_id || ''))) {
      sendError(res, 403, 'This game build is not publicly published.');
      return true;
    }
  }

  const relFileParts = parts.slice(2);
  let relFile = relFileParts.length === 0 ? 'index.html' : relFileParts.join('/');
  try {
    relFile = decodeURIComponent(relFile);
  } catch {
    sendError(res, 400, 'Invalid encoded path.');
    return true;
  }
  if (relFile.includes('..') || relFile.includes('\0') || relFile.startsWith('/')) {
    sendError(res, 403, 'Path traversal blocked.');
    return true;
  }

  const filePath = storage.getObjectPath(`games/${slug}/${version}/${relFile}`);
  if (!filePath) {
    sendError(res, 404, 'Hosted asset not found.');
    return true;
  }
  const ext = path.extname(filePath).toLowerCase();
  applyHostedGameHeaders(res);
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
  return true;
}
