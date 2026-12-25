import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { getAuthUser, getClientIp, hashIp } from '../security/auth.js';
import { checkRateLimit } from '../security/rateLimit.js';
import { cleanMultilineText, cleanText, parseJsonSafe } from '../security/sanitize.js';
import { newId, nowIso } from '../db/database.js';
import { getGameBySlugOrId, getRelatedGames, queryGames, recomputeGameRating } from '../services/recommendation.js';
import { probeFrameHeaders } from '../services/metadataFetcher.js';
import { storage } from '../storage/adapter.js';
import { HttpError, matchPath, readJsonBody, sendJson } from '../http.js';

const reviewSchema = z.object({
  title: z.string().min(2).max(120),
  body: z.string().min(5).max(2000),
  rating: z.number().int().min(1).max(5),
});

const ratingSchema = z.object({
  score: z.number().int().min(1).max(5),
});

const reportSchema = z.object({
  reason: z.string().min(2).max(100),
  details: z.string().min(5).max(1500),
});

const playSchema = z.object({
  launchMode: z.enum(['EMBED', 'EXTERNAL', 'HOSTED']),
});

const contactSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email().max(160),
  subject: z.string().min(3).max(140),
  message: z.string().min(10).max(3000),
});

export async function handlePublicRoutes(
  db: DatabaseSync,
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  url: URL
): Promise<boolean> {
  const pathname = url.pathname;

  if (method === 'GET' && pathname === '/api/health') {
    const counts = db.prepare(`SELECT COUNT(*) AS games FROM games`).get();
    sendJson(res, 200, {
      status: 'ok',
      platform: 'GAMEVERSE',
      version: '2.0.0',
      database: 'sqlite (node:sqlite)',
      storageDriver: storage.driver,
      totalGames: Number(counts?.games || 0),
    });
    return true;
  }

  if (method === 'GET' && pathname === '/api/site-info') {
    const rows = db.prepare(`SELECT key, value FROM site_settings`).all();
    const settings: Record<string, unknown> = {};
    for (const r of rows) {
      settings[String(r.key)] = parseJsonSafe(r.value, String(r.value));
    }
    sendJson(res, 200, { settings });
    return true;
  }

  if (method === 'GET' && pathname === '/api/categories') {
    const rows = db
      .prepare(
        `SELECT c.id, c.slug, c.name, c.description, c.icon, c.accent_color, c.sort_order,
                COUNT(CASE WHEN g.publish_status = 'PUBLISHED' THEN 1 END) AS game_count
         FROM game_categories c
         LEFT JOIN games g ON g.category_id = c.id
         GROUP BY c.id
         ORDER BY c.sort_order ASC, c.name ASC`
      )
      .all();
    sendJson(res, 200, {
      categories: rows.map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        name: String(r.name),
        description: String(r.description),
        icon: r.icon ? String(r.icon) : null,
        accentColor: r.accent_color ? String(r.accent_color) : null,
        gameCount: Number(r.game_count || 0),
      })),
    });
    return true;
  }

  if (method === 'GET' && pathname === '/api/platforms') {
    const rows = db.prepare(`SELECT id, slug, name, icon FROM game_platforms ORDER BY name ASC`).all();
    sendJson(res, 200, {
      platforms: rows.map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        name: String(r.name),
        icon: r.icon ? String(r.icon) : null,
      })),
    });
    return true;
  }

  if (method === 'GET' && pathname === '/api/home') {
    const featured = queryGames(db, { featured: true, sort: 'popular', limit: 6 }).items;
    const trending = queryGames(db, { trending: true, sort: 'popular', limit: 8 }).items;
    const recent = queryGames(db, { sort: 'recent', limit: 8 }).items;
    const all = queryGames(db, { sort: 'newest', limit: 12 }).items;
    const recommended = queryGames(db, { sort: 'rating', limit: 4 }).items;
    const categories = db
      .prepare(
        `SELECT c.id, c.slug, c.name, c.description, c.icon, c.accent_color,
                COUNT(CASE WHEN g.publish_status = 'PUBLISHED' THEN 1 END) AS game_count
         FROM game_categories c
         LEFT JOIN games g ON g.category_id = c.id
         GROUP BY c.id
         ORDER BY game_count DESC, c.sort_order ASC
         LIMIT 8`
      )
      .all()
      .map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        name: String(r.name),
        description: String(r.description),
        icon: r.icon ? String(r.icon) : null,
        accentColor: r.accent_color ? String(r.accent_color) : null,
        gameCount: Number(r.game_count || 0),
      }));

    const stats = db
      .prepare(
        `SELECT COUNT(*) AS published_count,
                SUM(CASE WHEN g.availability_status = 'VERIFIED_LIVE' OR g.availability_status = 'FRAME_BLOCKED_EXTERNAL_ONLY' THEN 1 ELSE 0 END) AS live_count,
                SUM(CASE WHEN u.repo_url IS NOT NULL AND u.repo_url != '' THEN 1 ELSE 0 END) AS repo_count,
                SUM(g.play_count) AS total_plays
         FROM games g
         LEFT JOIN game_urls u ON u.game_id = g.id
         WHERE g.publish_status = 'PUBLISHED'`
      )
      .get();

    sendJson(res, 200, {
      featured,
      trending,
      recent,
      all,
      recommended,
      categories,
      stats: {
        publishedGames: Number(stats?.published_count || 0),
        liveGames: Number(stats?.live_count || 0),
        repoCount: Number(stats?.repo_count || 0),
        totalPlays: Number(stats?.total_plays || 0),
      },
    });
    return true;
  }

  if (method === 'GET' && pathname === '/api/games') {
    const result = queryGames(db, {
      search: url.searchParams.get('search') || undefined,
      category: url.searchParams.get('category') || undefined,
      platform: url.searchParams.get('platform') || undefined,
      sort: url.searchParams.get('sort') || 'recent',
      featured: url.searchParams.get('featured') === 'true',
      trending: url.searchParams.get('trending') === 'true',
      downloadable: url.searchParams.get('downloadable') === 'true',
      page: Number.parseInt(url.searchParams.get('page') || '1', 10) || 1,
      limit: Number.parseInt(url.searchParams.get('limit') || '12', 10) || 12,
    });
    sendJson(res, 200, result);
    return true;
  }

  const gameDetailMatch = matchPath('/api/games/:slug', pathname);
  if (method === 'GET' && gameDetailMatch) {
    const user = getAuthUser(db, req);
    const game = getGameBySlugOrId(db, gameDetailMatch.slug);
    if (!game) throw new HttpError(404, 'Game not found.');
    if (game.publishStatus !== 'PUBLISHED' && user?.role !== 'ADMIN') {
      throw new HttpError(404, 'Game not found.');
    }

    // Increment view count politely
    db.prepare(`UPDATE games SET view_count = view_count + 1 WHERE id = ?`).run(game.id);
    game.viewCount += 1;

    const versions = db
      .prepare(
        `SELECT id, version, changelog, entry_file, size_bytes, is_active, is_hosted, created_at
         FROM game_versions WHERE game_id = ? ORDER BY created_at DESC`
      )
      .all(game.id)
      .map((v) => ({
        id: String(v.id),
        version: String(v.version),
        changelog: v.changelog ? String(v.changelog) : null,
        entryFile: v.entry_file ? String(v.entry_file) : null,
        sizeBytes: Number(v.size_bytes || 0),
        isActive: Boolean(v.is_active),
        isHosted: Boolean(v.is_hosted),
        createdAt: String(v.created_at),
      }));

    const assets = db
      .prepare(
        `SELECT id, asset_type, url, alt_text, sort_order FROM game_assets WHERE game_id = ? ORDER BY sort_order ASC, created_at ASC`
      )
      .all(game.id)
      .map((a) => ({
        id: String(a.id),
        assetType: String(a.asset_type),
        url: String(a.url),
        altText: a.alt_text ? String(a.alt_text) : null,
      }));

    const reviews = db
      .prepare(
        `SELECT r.id, r.title, r.body, r.rating, r.created_at, u.id AS user_id, u.display_name, u.username, u.avatar_url
         FROM reviews r JOIN users u ON u.id = r.user_id
         WHERE r.game_id = ? AND r.is_hidden = 0
         ORDER BY r.created_at DESC LIMIT 30`
      )
      .all(game.id)
      .map((r) => ({
        id: String(r.id),
        title: String(r.title),
        body: String(r.body),
        rating: Number(r.rating),
        createdAt: String(r.created_at),
        author: {
          id: String(r.user_id),
          displayName: String(r.display_name),
          username: String(r.username),
          avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
        },
      }));

    let isFavorited = false;
    let myRating: number | null = null;
    if (user) {
      isFavorited = Boolean(
        db.prepare(`SELECT 1 FROM favorites WHERE user_id = ? AND game_id = ?`).get(user.id, game.id)
      );
      const rRow = db.prepare(`SELECT score FROM ratings WHERE user_id = ? AND game_id = ?`).get(user.id, game.id);
      if (rRow) myRating = Number(rRow.score);
    }

    const related = getRelatedGames(db, game.id, game.category.id, 4);
    sendJson(res, 200, { game, versions, assets, reviews, related, isFavorited, myRating });
    return true;
  }

  const playMatch = matchPath('/api/games/:slug/play', pathname);
  if (method === 'POST' && playMatch) {
    const game = getGameBySlugOrId(db, playMatch.slug);
    if (!game || game.publishStatus !== 'PUBLISHED') throw new HttpError(404, 'Game not found.');
    const body = playSchema.parse(await readJsonBody(req));
    const hasPlayableUrl = Boolean(game.urls.hostedEntryUrl || game.urls.embedUrl || game.urls.externalUrl || game.urls.originalUrl);
    if (!hasPlayableUrl || game.availabilityStatus === 'PENDING_URL') {
      throw new HttpError(409, 'This game URL has not been configured and verified by the owner yet.');
    }
    const user = getAuthUser(db, req);
    db.prepare(`INSERT INTO play_sessions (id, game_id, user_id, launch_mode, ip_hash, started_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
      newId('play'),
      game.id,
      user?.id ?? null,
      body.launchMode,
      hashIp(getClientIp(req)),
      nowIso()
    );
    db.prepare(`UPDATE games SET play_count = play_count + 1 WHERE id = ?`).run(game.id);
    sendJson(res, 201, { ok: true, playCount: game.playCount + 1 });
    return true;
  }

  const checkFrameMatch = matchPath('/api/games/:slug/check-frame', pathname);
  if (method === 'POST' && checkFrameMatch) {
    const game = getGameBySlugOrId(db, checkFrameMatch.slug);
    if (!game) throw new HttpError(404, 'Game not found.');
    const targetUrl = game.urls.embedUrl || game.urls.originalUrl || game.urls.externalUrl;
    if (!targetUrl) {
      throw new HttpError(400, 'No external game URL is configured for this listing.');
    }
    const ip = getClientIp(req);
    const rl = checkRateLimit(`frame:${ip}`, 20, 60 * 1000);
    if (!rl.allowed) throw new HttpError(429, 'Rate limit exceeded. Try again shortly.');

    const result = await probeFrameHeaders(targetUrl);
    const ts = nowIso();
    db.prepare(
      `UPDATE game_urls
       SET iframe_permitted = ?, x_frame_options = ?, csp_frame_ancestors = ?,
           last_http_status = ?, last_check_error = NULL, last_checked_at = ?, updated_at = ?
       WHERE game_id = ?`
    ).run(
      result.iframePermitted ? 1 : 0,
      result.xFrameOptions,
      result.cspFrameAncestors,
      result.httpStatus,
      ts,
      ts,
      game.id
    );
    const nextStatus = result.httpStatus >= 400
      ? 'UNREACHABLE'
      : result.iframePermitted
        ? 'VERIFIED_LIVE'
        : 'FRAME_BLOCKED_EXTERNAL_ONLY';
    db.prepare(`UPDATE games SET availability_status = ?, last_verified_at = ?, updated_at = ? WHERE id = ?`).run(
      nextStatus,
      ts,
      ts,
      game.id
    );
    sendJson(res, 200, { ...result, availabilityStatus: nextStatus });
    return true;
  }

  const dlMatch = matchPath('/api/games/:slug/download', pathname);
  if (method === 'GET' && dlMatch) {
    const game = getGameBySlugOrId(db, dlMatch.slug);
    if (!game || game.publishStatus !== 'PUBLISHED') throw new HttpError(404, 'Game not found.');
    const ver = db
      .prepare(
        `SELECT version, storage_key FROM game_versions WHERE game_id = ? AND is_hosted = 1 AND is_active = 1 ORDER BY created_at DESC LIMIT 1`
      )
      .get(game.id);
    if (!ver || !ver.storage_key) {
      throw new HttpError(404, 'No downloadable package is available for this game.');
    }
    const zipPath = storage.getObjectPath(`${String(ver.storage_key)}/package.zip`);
    if (!zipPath) {
      throw new HttpError(404, 'Download archive is not stored for this build (hosted web files only).');
    }
    const user = getAuthUser(db, req);
    db.prepare(`INSERT INTO downloads (id, game_id, user_id, version, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
      newId('dl'),
      game.id,
      user?.id ?? null,
      String(ver.version),
      hashIp(getClientIp(req)),
      nowIso()
    );
    db.prepare(`UPDATE games SET download_count = download_count + 1 WHERE id = ?`).run(game.id);
    const stat = fs.statSync(zipPath);
    const safeName = `${game.slug}-${String(ver.version)}.zip`.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'Content-Length': stat.size,
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(zipPath).pipe(res);
    return true;
  }

  const favMatch = matchPath('/api/games/:slug/favorite', pathname);
  if (method === 'POST' && favMatch) {
    const user = getAuthUser(db, req);
    if (!user) throw new HttpError(401, 'Sign in to favorite games.');
    const game = getGameBySlugOrId(db, favMatch.slug);
    if (!game) throw new HttpError(404, 'Game not found.');
    const existing = db
      .prepare(`SELECT 1 FROM favorites WHERE user_id = ? AND game_id = ?`)
      .get(user.id, game.id);
    if (existing) {
      db.prepare(`DELETE FROM favorites WHERE user_id = ? AND game_id = ?`).run(user.id, game.id);
      sendJson(res, 200, { favorited: false });
    } else {
      db.prepare(`INSERT INTO favorites (user_id, game_id, created_at) VALUES (?, ?, ?)`).run(user.id, game.id, nowIso());
      sendJson(res, 200, { favorited: true });
    }
    return true;
  }

  const ratingMatch = matchPath('/api/games/:slug/rating', pathname);
  if (method === 'POST' && ratingMatch) {
    const user = getAuthUser(db, req);
    if (!user) throw new HttpError(401, 'Sign in to rate games.');
    const game = getGameBySlugOrId(db, ratingMatch.slug);
    if (!game) throw new HttpError(404, 'Game not found.');
    const body = ratingSchema.parse(await readJsonBody(req));
    const ts = nowIso();
    db.prepare(
      `INSERT INTO ratings (id, game_id, user_id, score, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(game_id, user_id) DO UPDATE SET score = excluded.score, updated_at = excluded.updated_at`
    ).run(newId('rate'), game.id, user.id, body.score, ts);
    recomputeGameRating(db, game.id);
    const updated = getGameBySlugOrId(db, game.id)!;
    sendJson(res, 200, {
      score: body.score,
      averageRating: updated.averageRating,
      ratingCount: updated.ratingCount,
    });
    return true;
  }

  const reviewMatch = matchPath('/api/games/:slug/reviews', pathname);
  if (method === 'POST' && reviewMatch) {
    const user = getAuthUser(db, req);
    if (!user) throw new HttpError(401, 'Sign in to write a review.');
    const rl = checkRateLimit(`review:${user.id}`, 10, 10 * 60 * 1000);
    if (!rl.allowed) throw new HttpError(429, 'Slow down — too many reviews submitted recently.');
    const game = getGameBySlugOrId(db, reviewMatch.slug);
    if (!game) throw new HttpError(404, 'Game not found.');
    const body = reviewSchema.parse(await readJsonBody(req));
    const ts = nowIso();
    const id = newId('rev');
    db.prepare(
      `INSERT INTO reviews (id, game_id, user_id, title, body, rating, is_hidden, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(id, game.id, user.id, cleanText(body.title, 120), cleanMultilineText(body.body, 2000), body.rating, ts, ts);

    db.prepare(
      `INSERT INTO ratings (id, game_id, user_id, score, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(game_id, user_id) DO UPDATE SET score = excluded.score, updated_at = excluded.updated_at`
    ).run(newId('rate'), game.id, user.id, body.rating, ts);
    recomputeGameRating(db, game.id);
    sendJson(res, 201, {
      review: {
        id,
        title: cleanText(body.title, 120),
        body: cleanMultilineText(body.body, 2000),
        rating: body.rating,
        createdAt: ts,
        author: {
          id: user.id,
          displayName: user.displayName,
          username: user.username,
          avatarUrl: user.avatarUrl,
        },
      },
    });
    return true;
  }

  const reportMatch = matchPath('/api/games/:slug/report', pathname);
  if (method === 'POST' && reportMatch) {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`report:${ip}`, 8, 15 * 60 * 1000);
    if (!rl.allowed) throw new HttpError(429, 'Too many reports submitted recently.');
    const game = getGameBySlugOrId(db, reportMatch.slug);
    if (!game) throw new HttpError(404, 'Game not found.');
    const user = getAuthUser(db, req);
    const body = reportSchema.parse(await readJsonBody(req));
    const ts = nowIso();
    const id = newId('rep');
    db.prepare(
      `INSERT INTO reports (id, game_id, reporter_id, reason, details, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?)`
    ).run(id, game.id, user?.id ?? null, cleanText(body.reason, 100), cleanMultilineText(body.details, 1500), ts, ts);
    sendJson(res, 201, { id, status: 'OPEN', message: 'Report submitted for owner review.' });
    return true;
  }

  if (method === 'POST' && pathname === '/api/contact') {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`contact:${ip}`, 5, 15 * 60 * 1000);
    if (!rl.allowed) throw new HttpError(429, 'Too many messages sent. Please wait before sending another.');
    const body = contactSchema.parse(await readJsonBody(req));
    const id = newId('msg');
    db.prepare(
      `INSERT INTO contact_messages (id, name, email, subject, message, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      cleanText(body.name, 80),
      body.email.trim().toLowerCase(),
      cleanText(body.subject, 140),
      cleanMultilineText(body.message, 3000),
      nowIso()
    );
    sendJson(res, 201, { id, message: 'Message received and stored for the GAMEVERSE team.' });
    return true;
  }

  // Silence unused import warning for path in future extensions
  void path;
  return false;
}
