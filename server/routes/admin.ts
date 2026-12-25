import crypto from 'node:crypto';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { config } from '../config.js';
import { newId, nowIso } from '../db/database.js';
import { getAuthUser, getClientIp, type AuthUser } from '../security/auth.js';
import { checkRateLimit } from '../security/rateLimit.js';
import {
  cleanMultilineText,
  cleanText,
  isSafeHttpOrRelativeUrl,
  normalizeTags,
  parseJsonSafe,
  sanitizeFilename,
  sanitizeVersion,
  slugify,
} from '../security/sanitize.js';
import { UrlValidationError, validateUrlSyntax } from '../security/urlGuard.js';
import { storage } from '../storage/adapter.js';
import { fetchGameMetadata, probeFrameHeaders } from '../services/metadataFetcher.js';
import { extractGameZipToStorage, ZipValidationError } from '../services/zipService.js';
import { importGitHubRepo } from '../services/githubService.js';
import { writeAuditLog } from '../services/audit.js';
import { getGameBySlugOrId, queryGames } from '../services/recommendation.js';
import { HttpError, matchPath, readJsonBody, readMultipartForm, sendJson } from '../http.js';

function requireAdminOrDev(db: DatabaseSync, req: IncomingMessage): AuthUser {
  const user = getAuthUser(db, req);
  if (!user) throw new HttpError(401, 'Authentication required.');
  if (user.role !== 'ADMIN' && user.role !== 'DEVELOPER') {
    throw new HttpError(403, 'Administrator or Developer permissions required.');
  }
  return user;
}

function requireAdmin(db: DatabaseSync, req: IncomingMessage): AuthUser {
  const user = getAuthUser(db, req);
  if (!user) throw new HttpError(401, 'Authentication required.');
  if (user.role !== 'ADMIN') {
    throw new HttpError(403, 'Owner / Administrator permissions required.');
  }
  return user;
}

function detectImageExtension(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: '.png', mime: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  // GIF: GIF87a / GIF89a
  if (buf.subarray(0, 4).toString('ascii') === 'GIF8') {
    return { ext: '.gif', mime: 'image/gif' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  return null;
}

const fetchMetaSchema = z.object({
  url: z.string().min(4).max(2048),
});

const gamePayloadSchema = z.object({
  title: z.string().min(1).max(120),
  shortDescription: z.string().max(320).optional(),
  description: z.string().max(8000).optional(),
  gameType: z.string().max(80).nullable().optional(),
  developerName: z.string().max(100).optional(),
  categoryId: z.string().min(1).max(80),
  sourceType: z.enum(['URL', 'ZIP', 'GITHUB', 'MANUAL']).optional(),
  publishStatus: z.enum(['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED']).optional(),
  launchMode: z.enum(['EMBED_ONLY', 'EXTERNAL_ONLY', 'BOTH', 'AUTO_FALLBACK']).optional(),
  isFeatured: z.boolean().optional(),
  isTrending: z.boolean().optional(),
  thumbnailUrl: z.string().max(2048).nullable().optional(),
  bannerUrl: z.string().max(2048).nullable().optional(),
  faviconUrl: z.string().max(2048).nullable().optional(),
  controls: z.string().max(1500).nullable().optional(),
  tags: z.union([z.array(z.string()), z.string()]).optional(),
  version: z.string().max(32).optional(),
  platformIds: z.array(z.string()).optional(),
  originalUrl: z.string().max(2048).nullable().optional(),
  embedUrl: z.string().max(2048).nullable().optional(),
  externalUrl: z.string().max(2048).nullable().optional(),
  repoUrl: z.string().max(2048).nullable().optional(),
  iframePermitted: z.boolean().nullable().optional(),
  xFrameOptions: z.string().max(200).nullable().optional(),
  cspFrameAncestors: z.string().max(500).nullable().optional(),
  robotsNote: z.string().max(300).nullable().optional(),
  metadataSource: z.record(z.unknown()).nullable().optional(),
});

const categorySchema = z.object({
  name: z.string().min(2).max(50),
  description: z.string().min(4).max(300),
  accentColor: z.string().max(20).optional(),
  icon: z.string().max(40).optional(),
});

const githubImportSchema = z.object({
  repoUrl: z.string().url().max(400),
  branch: z.string().max(80).optional().default('main'),
  buildDirectory: z.string().max(120).optional().default('.'),
  buildCommand: z.string().max(200).optional().default(''),
  outputDirectory: z.string().max(120).optional().default('.'),
  version: z.string().max(32).optional().default('1.0.0'),
});

function uniqueSlug(db: DatabaseSync, title: string, excludeId?: string): string {
  const base = slugify(title, 54);
  let candidate = base;
  let counter = 1;
  while (true) {
    const existing = excludeId
      ? db.prepare(`SELECT id FROM games WHERE slug = ? AND id != ?`).get(candidate, excludeId)
      : db.prepare(`SELECT id FROM games WHERE slug = ?`).get(candidate);
    if (!existing) return candidate;
    counter += 1;
    candidate = `${base}-${counter}`;
  }
}

export async function handleAdminRoutes(
  db: DatabaseSync,
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  url: URL
): Promise<boolean> {
  const pathname = url.pathname;
  if (!pathname.startsWith('/api/admin/')) return false;

  // --- Metadata Fetching (Main Feature: ADD GAME BY LINK) ---
  if (method === 'POST' && pathname === '/api/admin/fetch-metadata') {
    const actor = requireAdminOrDev(db, req);
    const rl = checkRateLimit(`meta:${actor.id}`, 30, 10 * 60 * 1000);
    if (!rl.allowed) throw new HttpError(429, 'Metadata fetch rate limit exceeded. Wait before retrying.');
    const body = fetchMetaSchema.parse(await readJsonBody(req));
    try {
      const metadata = await fetchGameMetadata(body.url, config.appOrigin);
      writeAuditLog(db, {
        actorId: actor.id,
        action: 'METADATA_FETCHED',
        targetType: 'URL',
        details: { url: body.url, httpStatus: metadata.httpStatus, iframePermitted: metadata.iframePermitted },
        ipAddress: getClientIp(req),
      });
      sendJson(res, 200, { metadata });
      return true;
    } catch (err) {
      if (err instanceof UrlValidationError) {
        writeAuditLog(db, {
          actorId: actor.id,
          action: 'METADATA_FETCH_BLOCKED',
          targetType: 'URL',
          severity: 'SECURITY',
          details: { url: body.url, reason: err.message },
          ipAddress: getClientIp(req),
        });
        throw new HttpError(err.statusCode, err.message);
      }
      throw err;
    }
  }

  // --- Image Upload (thumbnails / banners) ---
  if (method === 'POST' && pathname === '/api/admin/upload-image') {
    const actor = requireAdminOrDev(db, req);
    const form = await readMultipartForm(req, config.limits.maxImageUploadBytes + 64 * 1024);
    const file = form.files[0];
    if (!file) throw new HttpError(400, 'No image file provided.');
    if (file.data.byteLength > config.limits.maxImageUploadBytes) {
      throw new HttpError(413, 'Image exceeds maximum allowed upload size.');
    }
    const detected = detectImageExtension(file.data);
    if (!detected) {
      throw new HttpError(400, 'Invalid image format. Allowed: PNG, JPEG, GIF, WebP.');
    }
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${detected.ext}`;
    await storage.putObject(`images/${filename}`, file.data);
    writeAuditLog(db, {
      actorId: actor.id,
      action: 'IMAGE_UPLOADED',
      targetType: 'ASSET',
      details: { filename, sizeBytes: file.data.byteLength, mime: detected.mime },
      ipAddress: getClientIp(req),
    });
    sendJson(res, 201, { url: `/uploads/images/${filename}`, mimeType: detected.mime, sizeBytes: file.data.byteLength });
    return true;
  }

  // --- Overview & Analytics ---
  if (method === 'GET' && pathname === '/api/admin/overview') {
    requireAdmin(db, req);
    const totals = db
      .prepare(
        `SELECT COUNT(*) AS total_games,
                SUM(CASE WHEN publish_status = 'PUBLISHED' THEN 1 ELSE 0 END) AS published_games,
                SUM(CASE WHEN publish_status = 'DRAFT' THEN 1 ELSE 0 END) AS draft_games,
                SUM(CASE WHEN availability_status = 'PENDING_URL' THEN 1 ELSE 0 END) AS pending_url_games,
                SUM(view_count) AS total_views,
                SUM(play_count) AS total_plays,
                SUM(download_count) AS total_downloads
         FROM games`
      )
      .get();
    const userCount = Number(db.prepare(`SELECT COUNT(*) AS c FROM users`).get()?.c || 0);
    const openReports = Number(db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE status = 'OPEN'`).get()?.c || 0);
    const reviewCount = Number(db.prepare(`SELECT COUNT(*) AS c FROM reviews`).get()?.c || 0);
    const recentLogs = db
      .prepare(
        `SELECT l.id, l.action, l.target_type, l.target_id, l.severity, l.details, l.created_at, u.email AS actor_email
         FROM admin_logs l LEFT JOIN users u ON u.id = l.actor_id
         ORDER BY l.created_at DESC LIMIT 8`
      )
      .all()
      .map((l) => ({
        id: String(l.id),
        action: String(l.action),
        targetType: String(l.target_type),
        targetId: l.target_id ? String(l.target_id) : null,
        severity: String(l.severity),
        details: parseJsonSafe(l.details, null),
        actorEmail: l.actor_email ? String(l.actor_email) : null,
        createdAt: String(l.created_at),
      }));

    sendJson(res, 200, {
      metrics: {
        totalGames: Number(totals?.total_games || 0),
        publishedGames: Number(totals?.published_games || 0),
        draftGames: Number(totals?.draft_games || 0),
        pendingUrlGames: Number(totals?.pending_url_games || 0),
        totalUsers: userCount,
        totalViews: Number(totals?.total_views || 0),
        totalPlays: Number(totals?.total_plays || 0),
        totalDownloads: Number(totals?.total_downloads || 0),
        openReports,
        totalReviews: reviewCount,
      },
      recentLogs,
    });
    return true;
  }

  if (method === 'GET' && pathname === '/api/admin/analytics') {
    requireAdmin(db, req);
    const topGames = db
      .prepare(
        `SELECT g.id, g.slug, g.title, g.view_count, g.play_count, g.download_count, g.average_rating, c.name AS category_name
         FROM games g JOIN game_categories c ON c.id = g.category_id
         ORDER BY g.play_count DESC, g.view_count DESC LIMIT 10`
      )
      .all()
      .map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        title: String(r.title),
        categoryName: String(r.category_name),
        views: Number(r.view_count || 0),
        plays: Number(r.play_count || 0),
        downloads: Number(r.download_count || 0),
        rating: Number(r.average_rating || 0),
      }));
    const bySource = db
      .prepare(`SELECT source_type, COUNT(*) AS count FROM games GROUP BY source_type`)
      .all()
      .map((r) => ({ sourceType: String(r.source_type), count: Number(r.count || 0) }));
    const byCategory = db
      .prepare(
        `SELECT c.name, COUNT(g.id) AS count, COALESCE(SUM(g.play_count), 0) AS plays
         FROM game_categories c LEFT JOIN games g ON g.category_id = c.id
         GROUP BY c.id ORDER BY count DESC, c.name ASC`
      )
      .all()
      .map((r) => ({ name: String(r.name), count: Number(r.count || 0), plays: Number(r.plays || 0) }));
    sendJson(res, 200, { topGames, bySource, byCategory });
    return true;
  }

  // --- Games CRUD ---
  if (method === 'GET' && pathname === '/api/admin/games') {
    requireAdmin(db, req);
    const result = queryGames(db, {
      includeUnpublished: true,
      search: url.searchParams.get('search') || undefined,
      category: url.searchParams.get('category') || undefined,
      status: url.searchParams.get('status') || 'ALL',
      sort: url.searchParams.get('sort') || 'updated',
      page: Number.parseInt(url.searchParams.get('page') || '1', 10) || 1,
      limit: Number.parseInt(url.searchParams.get('limit') || '50', 10) || 50,
    });
    sendJson(res, 200, result);
    return true;
  }

  if (method === 'POST' && pathname === '/api/admin/games') {
    const actor = requireAdminOrDev(db, req);
    const body = gamePayloadSchema.parse(await readJsonBody(req));

    // Validate category exists
    const cat = db.prepare(`SELECT id FROM game_categories WHERE id = ? OR slug = ?`).get(body.categoryId, body.categoryId);
    if (!cat) throw new HttpError(400, 'Selected category does not exist.');

    // Validate URLs strictly
    const cleanOrig = body.originalUrl?.trim() ? validateUrlSyntax(body.originalUrl.trim()).toString() : null;
    const cleanEmbed = body.embedUrl?.trim() ? validateUrlSyntax(body.embedUrl.trim()).toString() : cleanOrig;
    const cleanExt = body.externalUrl?.trim() ? validateUrlSyntax(body.externalUrl.trim()).toString() : cleanOrig;
    const cleanRepo = body.repoUrl?.trim() ? validateUrlSyntax(body.repoUrl.trim()).toString() : null;

    if (body.thumbnailUrl && !isSafeHttpOrRelativeUrl(body.thumbnailUrl)) {
      throw new HttpError(400, 'Thumbnail URL must use HTTP(S) or a local path.');
    }
    if (body.bannerUrl && !isSafeHttpOrRelativeUrl(body.bannerUrl)) {
      throw new HttpError(400, 'Banner URL must use HTTP(S) or a local path.');
    }
    if (body.faviconUrl && !isSafeHttpOrRelativeUrl(body.faviconUrl)) {
      throw new HttpError(400, 'Favicon URL must use HTTP(S) or a local path.');
    }

    const gameId = newId('game');
    const slug = uniqueSlug(db, body.title);
    const ts = nowIso();
    const publishStatus = actor.role === 'ADMIN' ? (body.publishStatus || 'DRAFT') : 'DRAFT';
    const hasUrl = Boolean(cleanOrig || cleanEmbed || cleanExt);
    const availabilityStatus = !hasUrl
      ? 'PENDING_URL'
      : body.iframePermitted === false
        ? 'FRAME_BLOCKED_EXTERNAL_ONLY'
        : body.iframePermitted === true
          ? 'VERIFIED_LIVE'
          : 'PENDING_VERIFICATION';
    const websiteDomain = cleanOrig ? new URL(cleanOrig).hostname : cleanExt ? new URL(cleanExt).hostname : null;
    const title = cleanText(body.title, 120);
    const shortDesc = cleanText(body.shortDescription || body.description || `${title} game listing.`, 300);
    const fullDesc = cleanMultilineText(body.description || shortDesc, 8000);
    const version = sanitizeVersion(body.version || '1.0.0');

    db.prepare(
      `INSERT INTO games (
        id, slug, title, short_description, description, game_type, developer_name, owner_id, category_id,
        source_type, publish_status, availability_status, launch_mode, is_featured, is_trending,
        thumbnail_url, banner_url, favicon_url, controls, tags, current_version, metadata_source,
        last_verified_at, published_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      gameId,
      slug,
      title,
      shortDesc,
      fullDesc,
      body.gameType ? cleanText(body.gameType, 80) : null,
      cleanText(body.developerName || actor.displayName || 'Unknown', 100),
      actor.id,
      String(cat.id),
      body.sourceType || (hasUrl ? 'URL' : 'MANUAL'),
      publishStatus,
      availabilityStatus,
      body.launchMode || 'AUTO_FALLBACK',
      actor.role === 'ADMIN' && body.isFeatured ? 1 : 0,
      actor.role === 'ADMIN' && body.isTrending ? 1 : 0,
      body.thumbnailUrl || null,
      body.bannerUrl || body.thumbnailUrl || null,
      body.faviconUrl || null,
      body.controls ? cleanMultilineText(body.controls, 1500) : null,
      JSON.stringify(normalizeTags(body.tags)),
      version,
      body.metadataSource ? JSON.stringify(body.metadataSource) : null,
      body.iframePermitted !== undefined && body.iframePermitted !== null ? ts : null,
      publishStatus === 'PUBLISHED' ? ts : null,
      ts,
      ts
    );

    db.prepare(
      `INSERT INTO game_urls (
        id, game_id, original_url, embed_url, external_url, repo_url, website_domain,
        iframe_permitted, x_frame_options, csp_frame_ancestors, robots_note, last_checked_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId('url'),
      gameId,
      cleanOrig,
      cleanEmbed,
      cleanExt,
      cleanRepo,
      websiteDomain,
      body.iframePermitted === null || body.iframePermitted === undefined ? null : body.iframePermitted ? 1 : 0,
      body.xFrameOptions ?? null,
      body.cspFrameAncestors ?? null,
      body.robotsNote ?? null,
      body.iframePermitted !== null && body.iframePermitted !== undefined ? ts : null,
      ts
    );

    db.prepare(
      `INSERT INTO game_versions (id, game_id, version, changelog, is_active, is_hosted, created_at)
       VALUES (?, ?, ?, 'Initial release entry.', 1, 0, ?)`
    ).run(newId('ver'), gameId, version, ts);

    const platIds = body.platformIds?.length ? body.platformIds : ['plat_desktop'];
    const insertPlat = db.prepare(`INSERT OR IGNORE INTO game_platform_links (game_id, platform_id) VALUES (?, ?)`);
    for (const pid of platIds) {
      insertPlat.run(gameId, pid);
    }

    writeAuditLog(db, {
      actorId: actor.id,
      action: 'GAME_CREATED',
      targetType: 'GAME',
      targetId: gameId,
      details: { title, publishStatus, sourceType: body.sourceType || 'URL', hasUrl },
      ipAddress: getClientIp(req),
    });

    sendJson(res, 201, { game: getGameBySlugOrId(db, gameId) });
    return true;
  }

  const gameItemMatch = matchPath('/api/admin/games/:id', pathname);
  if (gameItemMatch && (method === 'PATCH' || method === 'PUT')) {
    const actor = requireAdminOrDev(db, req);
    const existingRow = db.prepare(`SELECT * FROM games WHERE id = ? OR slug = ?`).get(gameItemMatch.id, gameItemMatch.id);
    if (!existingRow) throw new HttpError(404, 'Game not found.');
    const gameId = String(existingRow.id);
    if (actor.role !== 'ADMIN' && String(existingRow.owner_id || '') !== actor.id) {
      throw new HttpError(403, 'You can only edit your own games.');
    }

    const partialSchema = gamePayloadSchema.partial();
    const body = partialSchema.parse(await readJsonBody(req));
    const ts = nowIso();

    let categoryId = String(existingRow.category_id);
    if (body.categoryId) {
      const cat = db.prepare(`SELECT id FROM game_categories WHERE id = ? OR slug = ?`).get(body.categoryId, body.categoryId);
      if (!cat) throw new HttpError(400, 'Selected category does not exist.');
      categoryId = String(cat.id);
    }

    const urlRow = db.prepare(`SELECT * FROM game_urls WHERE game_id = ?`).get(gameId);
    const origUrl =
      body.originalUrl !== undefined
        ? body.originalUrl?.trim()
          ? validateUrlSyntax(body.originalUrl.trim()).toString()
          : null
        : urlRow?.original_url
          ? String(urlRow.original_url)
          : null;
    const embedUrl =
      body.embedUrl !== undefined
        ? body.embedUrl?.trim()
          ? validateUrlSyntax(body.embedUrl.trim()).toString()
          : null
        : urlRow?.embed_url
          ? String(urlRow.embed_url)
          : origUrl;
    const extUrl =
      body.externalUrl !== undefined
        ? body.externalUrl?.trim()
          ? validateUrlSyntax(body.externalUrl.trim()).toString()
          : null
        : urlRow?.external_url
          ? String(urlRow.external_url)
          : origUrl;
    const repoUrl =
      body.repoUrl !== undefined
        ? body.repoUrl?.trim()
          ? validateUrlSyntax(body.repoUrl.trim()).toString()
          : null
        : urlRow?.repo_url
          ? String(urlRow.repo_url)
          : null;
    const hostedEntry = urlRow?.hosted_entry_url ? String(urlRow.hosted_entry_url) : null;

    if (body.thumbnailUrl && !isSafeHttpOrRelativeUrl(body.thumbnailUrl)) {
      throw new HttpError(400, 'Invalid thumbnail URL.');
    }
    if (body.bannerUrl && !isSafeHttpOrRelativeUrl(body.bannerUrl)) {
      throw new HttpError(400, 'Invalid banner URL.');
    }

    const nextPublishStatus =
      actor.role === 'ADMIN' && body.publishStatus ? body.publishStatus : String(existingRow.publish_status);
    const hasAnyUrl = Boolean(origUrl || embedUrl || extUrl || hostedEntry);
    const nextIframePermitted =
      body.iframePermitted !== undefined
        ? body.iframePermitted
        : urlRow?.iframe_permitted === null || urlRow?.iframe_permitted === undefined
          ? null
          : Boolean(urlRow.iframe_permitted);

    // If URL changed, re-evaluate availability honestly
    const urlChanged =
      body.originalUrl !== undefined && body.originalUrl !== (urlRow?.original_url ? String(urlRow.original_url) : null);
    let nextAvailability = String(existingRow.availability_status);
    if (!hasAnyUrl) {
      nextAvailability = 'PENDING_URL';
    } else if (hostedEntry) {
      nextAvailability = 'VERIFIED_LIVE';
    } else if (nextIframePermitted === false) {
      nextAvailability = 'FRAME_BLOCKED_EXTERNAL_ONLY';
    } else if (nextIframePermitted === true) {
      nextAvailability = 'VERIFIED_LIVE';
    } else if (urlChanged || nextAvailability === 'PENDING_URL') {
      nextAvailability = 'PENDING_VERIFICATION';
    }

    db.prepare(
      `UPDATE games SET
         title = ?, short_description = ?, description = ?, game_type = ?, developer_name = ?,
         category_id = ?, publish_status = ?, availability_status = ?, launch_mode = ?,
         is_featured = ?, is_trending = ?, thumbnail_url = ?, banner_url = ?, favicon_url = ?,
         controls = ?, tags = ?, current_version = ?,
         published_at = CASE WHEN ? = 'PUBLISHED' AND published_at IS NULL THEN ? ELSE published_at END,
         updated_at = ?
       WHERE id = ?`
    ).run(
      body.title ? cleanText(body.title, 120) : String(existingRow.title),
      body.shortDescription !== undefined ? cleanText(body.shortDescription, 300) : String(existingRow.short_description),
      body.description !== undefined ? cleanMultilineText(body.description, 8000) : String(existingRow.description),
      body.gameType !== undefined ? (body.gameType ? cleanText(body.gameType, 80) : null) : existingRow.game_type,
      body.developerName ? cleanText(body.developerName, 100) : String(existingRow.developer_name),
      categoryId,
      nextPublishStatus,
      nextAvailability,
      body.launchMode || String(existingRow.launch_mode),
      actor.role === 'ADMIN' && body.isFeatured !== undefined ? (body.isFeatured ? 1 : 0) : Number(existingRow.is_featured),
      actor.role === 'ADMIN' && body.isTrending !== undefined ? (body.isTrending ? 1 : 0) : Number(existingRow.is_trending),
      body.thumbnailUrl !== undefined ? body.thumbnailUrl : existingRow.thumbnail_url,
      body.bannerUrl !== undefined ? body.bannerUrl : existingRow.banner_url,
      body.faviconUrl !== undefined ? body.faviconUrl : existingRow.favicon_url,
      body.controls !== undefined ? (body.controls ? cleanMultilineText(body.controls, 1500) : null) : existingRow.controls,
      body.tags !== undefined ? JSON.stringify(normalizeTags(body.tags)) : String(existingRow.tags),
      body.version ? sanitizeVersion(body.version) : String(existingRow.current_version),
      nextPublishStatus,
      ts,
      ts,
      gameId
    );

    const domain = origUrl ? new URL(origUrl).hostname : extUrl ? new URL(extUrl).hostname : null;
    if (urlRow) {
      db.prepare(
        `UPDATE game_urls SET
           original_url = ?, embed_url = ?, external_url = ?, repo_url = ?, website_domain = ?,
           iframe_permitted = ?, x_frame_options = ?, csp_frame_ancestors = ?, updated_at = ?
         WHERE game_id = ?`
      ).run(
        origUrl,
        embedUrl,
        extUrl,
        repoUrl,
        domain,
        nextIframePermitted === null ? null : nextIframePermitted ? 1 : 0,
        body.xFrameOptions !== undefined ? body.xFrameOptions : urlRow.x_frame_options,
        body.cspFrameAncestors !== undefined ? body.cspFrameAncestors : urlRow.csp_frame_ancestors,
        ts,
        gameId
      );
    } else {
      db.prepare(
        `INSERT INTO game_urls (id, game_id, original_url, embed_url, external_url, repo_url, website_domain, iframe_permitted, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(newId('url'), gameId, origUrl, embedUrl, extUrl, repoUrl, domain, nextIframePermitted === null ? null : nextIframePermitted ? 1 : 0, ts);
    }

    if (body.platformIds) {
      db.prepare(`DELETE FROM game_platform_links WHERE game_id = ?`).run(gameId);
      const insertPlat = db.prepare(`INSERT OR IGNORE INTO game_platform_links (game_id, platform_id) VALUES (?, ?)`);
      for (const pid of body.platformIds) insertPlat.run(gameId, pid);
    }

    writeAuditLog(db, {
      actorId: actor.id,
      action: 'GAME_UPDATED',
      targetType: 'GAME',
      targetId: gameId,
      details: { publishStatus: nextPublishStatus, availabilityStatus: nextAvailability, urlChanged },
      ipAddress: getClientIp(req),
    });

    sendJson(res, 200, { game: getGameBySlugOrId(db, gameId) });
    return true;
  }

  if (gameItemMatch && method === 'DELETE') {
    const actor = requireAdmin(db, req);
    const existing = db.prepare(`SELECT id, slug, title FROM games WHERE id = ? OR slug = ?`).get(gameItemMatch.id, gameItemMatch.id);
    if (!existing) throw new HttpError(404, 'Game not found.');
    const gameId = String(existing.id);
    const slug = String(existing.slug);
    db.prepare(`DELETE FROM games WHERE id = ?`).run(gameId);
    await storage.deletePrefix(`games/${slug}`).catch(() => {});
    writeAuditLog(db, {
      actorId: actor.id,
      action: 'GAME_DELETED',
      targetType: 'GAME',
      targetId: gameId,
      severity: 'WARN',
      details: { title: String(existing.title), slug },
      ipAddress: getClientIp(req),
    });
    sendJson(res, 200, { ok: true, deletedId: gameId });
    return true;
  }

  // --- Frame Probe on Existing Game ---
  const adminFrameMatch = matchPath('/api/admin/games/:id/probe-frame', pathname);
  if (adminFrameMatch && method === 'POST') {
    const actor = requireAdminOrDev(db, req);
    const game = getGameBySlugOrId(db, adminFrameMatch.id);
    if (!game) throw new HttpError(404, 'Game not found.');
    const targetUrl = game.urls.embedUrl || game.urls.originalUrl || game.urls.externalUrl;
    if (!targetUrl) throw new HttpError(400, 'Configure a URL before probing iframe headers.');
    const probe = await probeFrameHeaders(targetUrl, config.appOrigin);
    const ts = nowIso();
    const nextStatus = probe.httpStatus >= 400
      ? 'UNREACHABLE'
      : probe.iframePermitted
        ? 'VERIFIED_LIVE'
        : 'FRAME_BLOCKED_EXTERNAL_ONLY';
    db.prepare(
      `UPDATE game_urls SET iframe_permitted = ?, x_frame_options = ?, csp_frame_ancestors = ?,
         last_http_status = ?, last_checked_at = ?, updated_at = ? WHERE game_id = ?`
    ).run(
      probe.iframePermitted ? 1 : 0,
      probe.xFrameOptions,
      probe.cspFrameAncestors,
      probe.httpStatus,
      ts,
      ts,
      game.id
    );
    db.prepare(`UPDATE games SET availability_status = ?, last_verified_at = ?, updated_at = ? WHERE id = ?`).run(
      nextStatus,
      ts,
      ts,
      game.id
    );
    writeAuditLog(db, {
      actorId: actor.id,
      action: 'FRAME_PROBED',
      targetType: 'GAME',
      targetId: game.id,
      details: probe,
      ipAddress: getClientIp(req),
    });
    sendJson(res, 200, { ...probe, availabilityStatus: nextStatus, game: getGameBySlugOrId(db, game.id) });
    return true;
  }

  // --- ZIP Game Upload & Safe Extraction ---
  const zipMatch = matchPath('/api/admin/games/:id/zip', pathname);
  if (zipMatch && method === 'POST') {
    const actor = requireAdminOrDev(db, req);
    const game = db.prepare(`SELECT * FROM games WHERE id = ? OR slug = ?`).get(zipMatch.id, zipMatch.id);
    if (!game) throw new HttpError(404, 'Game not found.');
    const gameId = String(game.id);
    const slug = String(game.slug);
    if (actor.role !== 'ADMIN' && String(game.owner_id || '') !== actor.id) {
      throw new HttpError(403, 'You can only upload builds to your own games.');
    }

    const form = await readMultipartForm(req, config.limits.maxZipUploadBytes + 128 * 1024);
    const file = form.files[0];
    if (!file) throw new HttpError(400, 'Please attach a .zip archive file.');
    const safeOrigName = sanitizeFilename(file.filename);
    if (!safeOrigName.toLowerCase().endsWith('.zip')) {
      throw new HttpError(400, 'Only .zip browser game packages are accepted.');
    }
    // Check ZIP magic bytes: PK\x03\x04 or PK\x05\x06
    if (file.data.length < 4 || file.data[0] !== 0x50 || file.data[1] !== 0x4b) {
      throw new HttpError(400, 'File failed ZIP signature verification.');
    }

    const version = sanitizeVersion(form.fields.version || String(game.current_version) || '1.0.0');
    const changelog = cleanText(form.fields.changelog || `Uploaded ${safeOrigName}`, 400);
    const storagePrefix = `games/${slug}/${version}`;
    const uploadId = newId('upl');
    const ts = nowIso();

    try {
      const extracted = await extractGameZipToStorage(file.data, storage, storagePrefix, {
        requireIndexHtml: true,
        stripTopFolder: true,
      });

      // Store downloadable copy inside isolated prefix
      await storage.putObject(`${storagePrefix}/package.zip`, file.data);

      const hostedEntryUrl = `/hosted/${slug}/${version}/${extracted.detectedEntry}`;
      db.prepare(
        `INSERT INTO uploads (id, game_id, uploaded_by_id, original_filename, storage_key, mime_type, size_bytes, extracted_bytes, entry_count, detected_entry, status, validation_report, created_at)
         VALUES (?, ?, ?, ?, ?, 'application/zip', ?, ?, ?, ?, 'EXTRACTED', ?, ?)`
      ).run(
        uploadId,
        gameId,
        actor.id,
        safeOrigName,
        storagePrefix,
        file.data.byteLength,
        extracted.extractedBytes,
        extracted.entryCount,
        extracted.detectedEntry,
        JSON.stringify({ skippedFiles: extracted.skippedFiles, filesPreview: extracted.files.slice(0, 30) }),
        ts
      );

      db.prepare(`UPDATE game_versions SET is_active = 0 WHERE game_id = ?`).run(gameId);
      db.prepare(
        `INSERT INTO game_versions (id, game_id, version, changelog, entry_file, storage_key, size_bytes, is_active, is_hosted, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
         ON CONFLICT(game_id, version) DO UPDATE SET
           changelog = excluded.changelog, entry_file = excluded.entry_file,
           storage_key = excluded.storage_key, size_bytes = excluded.size_bytes,
           is_active = 1, is_hosted = 1`
      ).run(newId('ver'), gameId, version, changelog, extracted.detectedEntry, storagePrefix, file.data.byteLength, ts);

      db.prepare(
        `UPDATE games SET source_type = 'ZIP', current_version = ?, availability_status = 'VERIFIED_LIVE',
           last_verified_at = ?, updated_at = ? WHERE id = ?`
      ).run(version, ts, ts, gameId);

      db.prepare(
        `UPDATE game_urls SET hosted_entry_url = ?, embed_url = ?, iframe_permitted = 1, last_checked_at = ?, updated_at = ?
         WHERE game_id = ?`
      ).run(hostedEntryUrl, hostedEntryUrl, ts, ts, gameId);

      writeAuditLog(db, {
        actorId: actor.id,
        action: 'ZIP_UPLOADED',
        targetType: 'GAME',
        targetId: gameId,
        details: { version, entryCount: extracted.entryCount, extractedBytes: extracted.extractedBytes, detectedEntry: extracted.detectedEntry },
        ipAddress: getClientIp(req),
      });

      sendJson(res, 201, {
        uploadId,
        version,
        hostedEntryUrl,
        detectedEntry: extracted.detectedEntry,
        entryCount: extracted.entryCount,
        extractedBytes: extracted.extractedBytes,
        skippedFiles: extracted.skippedFiles,
        game: getGameBySlugOrId(db, gameId),
      });
      return true;
    } catch (err) {
      await storage.deletePrefix(storagePrefix).catch(() => {});
      const msg = err instanceof ZipValidationError ? err.message : 'ZIP validation failed.';
      db.prepare(
        `INSERT INTO uploads (id, game_id, uploaded_by_id, original_filename, storage_key, mime_type, size_bytes, status, validation_report, created_at)
         VALUES (?, ?, ?, ?, ?, 'application/zip', ?, 'REJECTED', ?, ?)`
      ).run(uploadId, gameId, actor.id, safeOrigName, storagePrefix, file.data.byteLength, JSON.stringify({ error: msg }), ts);

      writeAuditLog(db, {
        actorId: actor.id,
        action: 'ZIP_REJECTED',
        targetType: 'GAME',
        targetId: gameId,
        severity: 'SECURITY',
        details: { filename: safeOrigName, reason: msg },
        ipAddress: getClientIp(req),
      });
      throw new HttpError(err instanceof ZipValidationError ? err.statusCode : 400, msg);
    }
  }

  // --- GitHub Repository Import ---
  const ghMatch = matchPath('/api/admin/games/:id/github', pathname);
  if (ghMatch && method === 'POST') {
    const actor = requireAdminOrDev(db, req);
    const game = db.prepare(`SELECT * FROM games WHERE id = ? OR slug = ?`).get(ghMatch.id, ghMatch.id);
    if (!game) throw new HttpError(404, 'Game not found.');
    const gameId = String(game.id);
    const slug = String(game.slug);
    if (actor.role !== 'ADMIN' && String(game.owner_id || '') !== actor.id) {
      throw new HttpError(403, 'You can only import builds for your own games.');
    }

    const body = githubImportSchema.parse(await readJsonBody(req));
    const ts = nowIso();
    const importId = newId('gh');

    const result = await importGitHubRepo({
      repoUrl: body.repoUrl,
      branch: body.branch,
      buildDirectory: body.buildDirectory,
      buildCommand: body.buildCommand,
      outputDirectory: body.outputDirectory,
      gameSlug: slug,
      version: body.version,
      storage,
    });

    db.prepare(
      `INSERT INTO github_imports (
        id, game_id, created_by_id, repo_url, owner, repo, branch,
        build_directory, build_command, output_directory, status,
        build_logs, error_message, detected_entry, hosted_version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      importId,
      gameId,
      actor.id,
      body.repoUrl,
      result.owner,
      result.repo,
      result.branch,
      body.buildDirectory || '.',
      body.buildCommand || null,
      body.outputDirectory || '.',
      result.status,
      result.buildLogs,
      result.errorMessage,
      result.detectedEntry,
      result.hostedVersion,
      ts,
      ts
    );

    if (result.status === 'IMPORTED_STATIC' && result.hostedEntryUrl && result.hostedVersion) {
      db.prepare(`UPDATE game_versions SET is_active = 0 WHERE game_id = ?`).run(gameId);
      db.prepare(
        `INSERT INTO game_versions (id, game_id, version, changelog, entry_file, storage_key, size_bytes, is_active, is_hosted, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
         ON CONFLICT(game_id, version) DO UPDATE SET
           entry_file = excluded.entry_file, storage_key = excluded.storage_key,
           size_bytes = excluded.size_bytes, is_active = 1, is_hosted = 1`
      ).run(
        newId('ver'),
        gameId,
        result.hostedVersion,
        `GitHub static import from ${result.owner}/${result.repo}@${result.branch}`,
        result.detectedEntry,
        result.storageKey,
        result.extractedBytes,
        ts
      );
      db.prepare(
        `UPDATE games SET source_type = 'GITHUB', current_version = ?, availability_status = 'VERIFIED_LIVE',
           last_verified_at = ?, updated_at = ? WHERE id = ?`
      ).run(result.hostedVersion, ts, ts, gameId);
      db.prepare(
        `UPDATE game_urls SET hosted_entry_url = ?, embed_url = ?, original_url = COALESCE(original_url, ?),
           iframe_permitted = 1, last_checked_at = ?, updated_at = ? WHERE game_id = ?`
      ).run(result.hostedEntryUrl, result.hostedEntryUrl, body.repoUrl, ts, ts, gameId);
    }

    writeAuditLog(db, {
      actorId: actor.id,
      action: 'GITHUB_IMPORT',
      targetType: 'GAME',
      targetId: gameId,
      severity: result.status === 'FAILED' ? 'WARN' : 'INFO',
      details: { repo: `${result.owner}/${result.repo}`, branch: result.branch, status: result.status },
      ipAddress: getClientIp(req),
    });

    sendJson(res, result.status === 'FAILED' ? 400 : 201, {
      importId,
      ...result,
      game: getGameBySlugOrId(db, gameId),
    });
    return true;
  }

  // --- Imports history ---
  if (method === 'GET' && pathname === '/api/admin/imports') {
    requireAdmin(db, req);
    const uploads = db
      .prepare(
        `SELECT u.*, g.title AS game_title, g.slug AS game_slug
         FROM uploads u LEFT JOIN games g ON g.id = u.game_id
         ORDER BY u.created_at DESC LIMIT 30`
      )
      .all();
    const github = db
      .prepare(
        `SELECT gi.*, g.title AS game_title, g.slug AS game_slug
         FROM github_imports gi LEFT JOIN games g ON g.id = gi.game_id
         ORDER BY gi.created_at DESC LIMIT 30`
      )
      .all();
    sendJson(res, 200, { uploads, githubImports: github });
    return true;
  }

  // --- Users Management ---
  if (method === 'GET' && pathname === '/api/admin/users') {
    requireAdmin(db, req);
    const rows = db
      .prepare(
        `SELECT u.id, u.email, u.username, u.display_name, u.is_active, u.created_at, r.name AS role_name,
                (SELECT COUNT(*) FROM reviews WHERE user_id = u.id) AS review_count,
                (SELECT COUNT(*) FROM favorites WHERE user_id = u.id) AS favorite_count
         FROM users u JOIN roles r ON r.id = u.role_id
         ORDER BY u.created_at DESC LIMIT 200`
      )
      .all()
      .map((r) => ({
        id: String(r.id),
        email: String(r.email),
        username: String(r.username),
        displayName: String(r.display_name),
        role: String(r.role_name),
        isActive: Boolean(r.is_active),
        reviewCount: Number(r.review_count || 0),
        favoriteCount: Number(r.favorite_count || 0),
        createdAt: String(r.created_at),
      }));
    sendJson(res, 200, { users: rows });
    return true;
  }

  const userPatchMatch = matchPath('/api/admin/users/:id', pathname);
  if (userPatchMatch && method === 'PATCH') {
    const actor = requireAdmin(db, req);
    const body = z
      .object({
        role: z.enum(['USER', 'DEVELOPER', 'ADMIN']).optional(),
        isActive: z.boolean().optional(),
      })
      .parse(await readJsonBody(req));

    const target = db.prepare(`SELECT id, email FROM users WHERE id = ?`).get(userPatchMatch.id);
    if (!target) throw new HttpError(404, 'User not found.');
    if (String(target.id) === actor.id && body.isActive === false) {
      throw new HttpError(400, 'You cannot deactivate your own owner account.');
    }
    if (body.role) {
      const roleRow = db.prepare(`SELECT id FROM roles WHERE name = ?`).get(body.role);
      if (roleRow) {
        db.prepare(`UPDATE users SET role_id = ?, updated_at = ? WHERE id = ?`).run(String(roleRow.id), nowIso(), String(target.id));
      }
    }
    if (body.isActive !== undefined) {
      db.prepare(`UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?`).run(body.isActive ? 1 : 0, nowIso(), String(target.id));
      if (!body.isActive) {
        db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(String(target.id));
      }
    }
    writeAuditLog(db, {
      actorId: actor.id,
      action: 'USER_UPDATED',
      targetType: 'USER',
      targetId: String(target.id),
      severity: 'WARN',
      details: body,
      ipAddress: getClientIp(req),
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  // --- Categories CRUD ---
  if (method === 'POST' && pathname === '/api/admin/categories') {
    const actor = requireAdmin(db, req);
    const body = categorySchema.parse(await readJsonBody(req));
    const slug = slugify(body.name, 40);
    const id = `cat_${slug.replace(/-/g, '_')}`;
    const existing = db.prepare(`SELECT id FROM game_categories WHERE slug = ? OR lower(name) = lower(?)`).get(slug, body.name);
    if (existing) throw new HttpError(409, 'Category already exists.');
    db.prepare(
      `INSERT INTO game_categories (id, slug, name, description, icon, accent_color, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 99, ?)`
    ).run(id, slug, cleanText(body.name, 50), cleanText(body.description, 300), body.icon || 'Gamepad2', body.accentColor || '#22d3ee', nowIso());
    writeAuditLog(db, {
      actorId: actor.id,
      action: 'CATEGORY_CREATED',
      targetType: 'CATEGORY',
      targetId: id,
      ipAddress: getClientIp(req),
    });
    sendJson(res, 201, { id, slug, name: body.name });
    return true;
  }

  const catDelMatch = matchPath('/api/admin/categories/:id', pathname);
  if (catDelMatch && method === 'DELETE') {
    const actor = requireAdmin(db, req);
    const count = Number(db.prepare(`SELECT COUNT(*) AS c FROM games WHERE category_id = ?`).get(catDelMatch.id)?.c || 0);
    if (count > 0) {
      throw new HttpError(409, `Cannot delete category while ${count} game(s) belong to it.`);
    }
    db.prepare(`DELETE FROM game_categories WHERE id = ?`).run(catDelMatch.id);
    writeAuditLog(db, {
      actorId: actor.id,
      action: 'CATEGORY_DELETED',
      targetType: 'CATEGORY',
      targetId: catDelMatch.id,
      ipAddress: getClientIp(req),
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  // --- Reviews Moderation ---
  if (method === 'GET' && pathname === '/api/admin/reviews') {
    requireAdmin(db, req);
    const rows = db
      .prepare(
        `SELECT r.id, r.title, r.body, r.rating, r.is_hidden, r.created_at,
                g.title AS game_title, g.slug AS game_slug, u.email AS user_email, u.display_name
         FROM reviews r
         JOIN games g ON g.id = r.game_id
         JOIN users u ON u.id = r.user_id
         ORDER BY r.created_at DESC LIMIT 100`
      )
      .all()
      .map((r) => ({
        id: String(r.id),
        title: String(r.title),
        body: String(r.body),
        rating: Number(r.rating),
        isHidden: Boolean(r.is_hidden),
        gameTitle: String(r.game_title),
        gameSlug: String(r.game_slug),
        authorEmail: String(r.user_email),
        authorName: String(r.display_name),
        createdAt: String(r.created_at),
      }));
    sendJson(res, 200, { reviews: rows });
    return true;
  }

  const revMatch = matchPath('/api/admin/reviews/:id', pathname);
  if (revMatch && method === 'PATCH') {
    const actor = requireAdmin(db, req);
    const body = z.object({ isHidden: z.boolean() }).parse(await readJsonBody(req));
    db.prepare(`UPDATE reviews SET is_hidden = ?, updated_at = ? WHERE id = ?`).run(body.isHidden ? 1 : 0, nowIso(), revMatch.id);
    writeAuditLog(db, {
      actorId: actor.id,
      action: body.isHidden ? 'REVIEW_HIDDEN' : 'REVIEW_RESTORED',
      targetType: 'REVIEW',
      targetId: revMatch.id,
      ipAddress: getClientIp(req),
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (revMatch && method === 'DELETE') {
    const actor = requireAdmin(db, req);
    db.prepare(`DELETE FROM reviews WHERE id = ?`).run(revMatch.id);
    writeAuditLog(db, {
      actorId: actor.id,
      action: 'REVIEW_DELETED',
      targetType: 'REVIEW',
      targetId: revMatch.id,
      severity: 'WARN',
      ipAddress: getClientIp(req),
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  // --- Reports Moderation ---
  if (method === 'GET' && pathname === '/api/admin/reports') {
    requireAdmin(db, req);
    const rows = db
      .prepare(
        `SELECT r.id, r.reason, r.details, r.status, r.resolution, r.created_at,
                g.title AS game_title, g.slug AS game_slug, u.email AS reporter_email
         FROM reports r
         JOIN games g ON g.id = r.game_id
         LEFT JOIN users u ON u.id = r.reporter_id
         ORDER BY CASE r.status WHEN 'OPEN' THEN 0 WHEN 'REVIEWING' THEN 1 ELSE 2 END, r.created_at DESC
         LIMIT 100`
      )
      .all()
      .map((r) => ({
        id: String(r.id),
        reason: String(r.reason),
        details: String(r.details),
        status: String(r.status),
        resolution: r.resolution ? String(r.resolution) : null,
        gameTitle: String(r.game_title),
        gameSlug: String(r.game_slug),
        reporterEmail: r.reporter_email ? String(r.reporter_email) : 'Guest',
        createdAt: String(r.created_at),
      }));
    sendJson(res, 200, { reports: rows });
    return true;
  }

  const repMatch = matchPath('/api/admin/reports/:id', pathname);
  if (repMatch && method === 'PATCH') {
    const actor = requireAdmin(db, req);
    const body = z
      .object({
        status: z.enum(['OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED']),
        resolution: z.string().max(1000).optional(),
      })
      .parse(await readJsonBody(req));
    db.prepare(
      `UPDATE reports SET status = ?, resolution = ?, resolver_id = ?, updated_at = ? WHERE id = ?`
    ).run(body.status, body.resolution ? cleanText(body.resolution, 1000) : null, actor.id, nowIso(), repMatch.id);
    writeAuditLog(db, {
      actorId: actor.id,
      action: 'REPORT_UPDATED',
      targetType: 'REPORT',
      targetId: repMatch.id,
      details: body,
      ipAddress: getClientIp(req),
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  // --- Website Settings ---
  if (method === 'GET' && pathname === '/api/admin/settings') {
    requireAdmin(db, req);
    const rows = db.prepare(`SELECT key, value FROM site_settings`).all();
    const settings: Record<string, unknown> = {};
    for (const r of rows) settings[String(r.key)] = parseJsonSafe(r.value, String(r.value));
    sendJson(res, 200, { settings });
    return true;
  }

  if (method === 'PUT' && pathname === '/api/admin/settings') {
    const actor = requireAdmin(db, req);
    const body = (await readJsonBody(req)) as Record<string, unknown>;
    const allowedKeys = new Set([
      'siteName',
      'tagline',
      'allowRegistration',
      'defaultLaunchMode',
      'allowExternalLinks',
      'maintenanceMode',
      'announcementBanner',
      'contactEmail',
    ]);
    const ts = nowIso();
    const stmt = db.prepare(
      `INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    );
    for (const [k, v] of Object.entries(body)) {
      if (!allowedKeys.has(k)) continue;
      stmt.run(k, JSON.stringify(v), ts);
    }
    writeAuditLog(db, {
      actorId: actor.id,
      action: 'SETTINGS_UPDATED',
      targetType: 'SETTINGS',
      details: { keys: Object.keys(body).filter((k) => allowedKeys.has(k)) },
      ipAddress: getClientIp(req),
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  // --- Security Audit Logs ---
  if (method === 'GET' && pathname === '/api/admin/logs') {
    requireAdmin(db, req);
    const severity = url.searchParams.get('severity');
    const rows = severity && severity !== 'ALL'
      ? db
          .prepare(
            `SELECT l.*, u.email AS actor_email FROM admin_logs l LEFT JOIN users u ON u.id = l.actor_id
             WHERE l.severity = ? ORDER BY l.created_at DESC LIMIT 150`
          )
          .all(severity)
      : db
          .prepare(
            `SELECT l.*, u.email AS actor_email FROM admin_logs l LEFT JOIN users u ON u.id = l.actor_id
             ORDER BY l.created_at DESC LIMIT 150`
          )
          .all();
    sendJson(res, 200, {
      logs: rows.map((l) => ({
        id: String(l.id),
        action: String(l.action),
        targetType: String(l.target_type),
        targetId: l.target_id ? String(l.target_id) : null,
        severity: String(l.severity),
        details: parseJsonSafe(l.details, null),
        ipAddress: l.ip_address ? String(l.ip_address) : null,
        actorEmail: l.actor_email ? String(l.actor_email) : null,
        createdAt: String(l.created_at),
      })),
    });
    return true;
  }

  // --- Contact Messages ---
  if (method === 'GET' && pathname === '/api/admin/messages') {
    requireAdmin(db, req);
    const rows = db.prepare(`SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 100`).all();
    sendJson(res, 200, { messages: rows });
    return true;
  }

  // Keep unused path import harmless
  void path;
  return false;
}
