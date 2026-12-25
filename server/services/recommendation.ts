import type { DatabaseSync } from 'node:sqlite';
import { parseJsonSafe } from '../security/sanitize.js';

export interface GameDTO {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  gameType: string | null;
  developerName: string;
  category: { id: string; slug: string; name: string; accentColor: string | null };
  sourceType: 'URL' | 'ZIP' | 'GITHUB' | 'MANUAL';
  publishStatus: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
  availabilityStatus:
    | 'PENDING_URL'
    | 'PENDING_VERIFICATION'
    | 'VERIFIED_LIVE'
    | 'FRAME_BLOCKED_EXTERNAL_ONLY'
    | 'UNREACHABLE';
  launchMode: 'EMBED_ONLY' | 'EXTERNAL_ONLY' | 'BOTH' | 'AUTO_FALLBACK';
  isFeatured: boolean;
  isTrending: boolean;
  thumbnailUrl: string | null;
  bannerUrl: string | null;
  faviconUrl: string | null;
  controls: string | null;
  tags: string[];
  currentVersion: string;
  viewCount: number;
  playCount: number;
  downloadCount: number;
  averageRating: number;
  ratingCount: number;
  urls: {
    originalUrl: string | null;
    embedUrl: string | null;
    externalUrl: string | null;
    hostedEntryUrl: string | null;
    repoUrl: string | null;
    websiteDomain: string | null;
    iframePermitted: boolean | null;
    xFrameOptions: string | null;
    cspFrameAncestors: string | null;
    lastHttpStatus: number | null;
    lastCheckError: string | null;
    lastCheckedAt: string | null;
    robotsNote: string | null;
  };
  platforms: { id: string; slug: string; name: string; icon: string | null }[];
  hasDownloadablePackage: boolean;
  lastVerifiedAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const BASE_SELECT = `
  SELECT g.*,
         c.id AS cat_id, c.slug AS cat_slug, c.name AS cat_name, c.accent_color AS cat_accent,
         u.original_url, u.embed_url, u.external_url, u.hosted_entry_url, u.repo_url, u.website_domain,
         u.iframe_permitted, u.x_frame_options, u.csp_frame_ancestors, u.last_http_status,
         u.last_check_error, u.last_checked_at, u.robots_note,
         EXISTS(SELECT 1 FROM game_versions gv WHERE gv.game_id = g.id AND gv.is_hosted = 1) AS has_hosted
  FROM games g
  JOIN game_categories c ON c.id = g.category_id
  LEFT JOIN game_urls u ON u.game_id = g.id
`;

export function mapGameRows(db: DatabaseSync, rows: Record<string, unknown>[]): GameDTO[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  const placeholders = ids.map(() => '?').join(',');
  const platRows = db
    .prepare(
      `SELECT l.game_id, p.id, p.slug, p.name, p.icon
       FROM game_platform_links l
       JOIN game_platforms p ON p.id = l.platform_id
       WHERE l.game_id IN (${placeholders})`
    )
    .all(...ids);

  const platMap = new Map<string, { id: string; slug: string; name: string; icon: string | null }[]>();
  for (const pr of platRows) {
    const gid = String(pr.game_id);
    const list = platMap.get(gid) || [];
    list.push({
      id: String(pr.id),
      slug: String(pr.slug),
      name: String(pr.name),
      icon: pr.icon ? String(pr.icon) : null,
    });
    platMap.set(gid, list);
  }

  return rows.map((r) => ({
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    shortDescription: String(r.short_description),
    description: String(r.description),
    gameType: r.game_type ? String(r.game_type) : null,
    developerName: String(r.developer_name),
    category: {
      id: String(r.cat_id),
      slug: String(r.cat_slug),
      name: String(r.cat_name),
      accentColor: r.cat_accent ? String(r.cat_accent) : null,
    },
    sourceType: String(r.source_type) as GameDTO['sourceType'],
    publishStatus: String(r.publish_status) as GameDTO['publishStatus'],
    availabilityStatus: String(r.availability_status) as GameDTO['availabilityStatus'],
    launchMode: String(r.launch_mode) as GameDTO['launchMode'],
    isFeatured: Boolean(r.is_featured),
    isTrending: Boolean(r.is_trending),
    thumbnailUrl: r.thumbnail_url ? String(r.thumbnail_url) : null,
    bannerUrl: r.banner_url ? String(r.banner_url) : null,
    faviconUrl: r.favicon_url ? String(r.favicon_url) : null,
    controls: r.controls ? String(r.controls) : null,
    tags: parseJsonSafe<string[]>(r.tags, []),
    currentVersion: String(r.current_version),
    viewCount: Number(r.view_count || 0),
    playCount: Number(r.play_count || 0),
    downloadCount: Number(r.download_count || 0),
    averageRating: Number(r.average_rating || 0),
    ratingCount: Number(r.rating_count || 0),
    urls: {
      originalUrl: r.original_url ? String(r.original_url) : null,
      embedUrl: r.embed_url ? String(r.embed_url) : null,
      externalUrl: r.external_url ? String(r.external_url) : null,
      hostedEntryUrl: r.hosted_entry_url ? String(r.hosted_entry_url) : null,
      repoUrl: r.repo_url ? String(r.repo_url) : null,
      websiteDomain: r.website_domain ? String(r.website_domain) : null,
      iframePermitted:
        r.iframe_permitted === null || r.iframe_permitted === undefined ? null : Boolean(r.iframe_permitted),
      xFrameOptions: r.x_frame_options ? String(r.x_frame_options) : null,
      cspFrameAncestors: r.csp_frame_ancestors ? String(r.csp_frame_ancestors) : null,
      lastHttpStatus: r.last_http_status === null || r.last_http_status === undefined ? null : Number(r.last_http_status),
      lastCheckError: r.last_check_error ? String(r.last_check_error) : null,
      lastCheckedAt: r.last_checked_at ? String(r.last_checked_at) : null,
      robotsNote: r.robots_note ? String(r.robots_note) : null,
    },
    platforms: platMap.get(String(r.id)) || [],
    hasDownloadablePackage: Boolean(r.has_hosted),
    lastVerifiedAt: r.last_verified_at ? String(r.last_verified_at) : null,
    publishedAt: r.published_at ? String(r.published_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export function getGameBySlugOrId(db: DatabaseSync, slugOrId: string): GameDTO | null {
  const row = db.prepare(`${BASE_SELECT} WHERE g.slug = ? OR g.id = ? LIMIT 1`).get(slugOrId, slugOrId);
  if (!row) return null;
  return mapGameRows(db, [row])[0];
}

export function queryGames(
  db: DatabaseSync,
  params: {
    search?: string;
    category?: string;
    platform?: string;
    sort?: string;
    status?: string;
    featured?: boolean;
    trending?: boolean;
    downloadable?: boolean;
    includeUnpublished?: boolean;
    page?: number;
    limit?: number;
  }
): { items: GameDTO[]; total: number; page: number; limit: number; totalPages: number } {
  const where: string[] = [];
  const args: unknown[] = [];

  if (!params.includeUnpublished) {
    where.push(`g.publish_status = 'PUBLISHED'`);
  } else if (params.status && params.status !== 'ALL') {
    where.push(`g.publish_status = ?`);
    args.push(params.status);
  }

  if (params.search && params.search.trim()) {
    const like = `%${params.search.trim().toLowerCase()}%`;
    where.push(
      `(lower(g.title) LIKE ? OR lower(g.short_description) LIKE ? OR lower(g.developer_name) LIKE ? OR lower(g.tags) LIKE ? OR lower(c.name) LIKE ?)`
    );
    args.push(like, like, like, like, like);
  }

  if (params.category && params.category !== 'all') {
    where.push(`(c.slug = ? OR c.id = ?)`);
    args.push(params.category, params.category);
  }

  if (params.platform && params.platform !== 'all') {
    where.push(
      `EXISTS (SELECT 1 FROM game_platform_links l JOIN game_platforms p ON p.id = l.platform_id WHERE l.game_id = g.id AND (p.slug = ? OR p.id = ?))`
    );
    args.push(params.platform, params.platform);
  }

  if (params.featured) where.push(`g.is_featured = 1`);
  if (params.trending) where.push(`g.is_trending = 1`);
  if (params.downloadable) {
    where.push(`EXISTS (SELECT 1 FROM game_versions gv WHERE gv.game_id = g.id AND gv.is_hosted = 1)`);
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  let orderBy = 'g.created_at DESC';
  switch (params.sort) {
    case 'popular':
    case 'plays':
      orderBy = 'g.play_count DESC, g.view_count DESC, g.created_at DESC';
      break;
    case 'rating':
      orderBy = 'g.average_rating DESC, g.rating_count DESC, g.created_at DESC';
      break;
    case 'title':
      orderBy = 'g.title ASC';
      break;
    case 'updated':
      orderBy = 'g.updated_at DESC';
      break;
    case 'recent':
    case 'newest':
    default:
      orderBy = `CASE g.availability_status WHEN 'VERIFIED_LIVE' THEN 0 WHEN 'FRAME_BLOCKED_EXTERNAL_ONLY' THEN 1 WHEN 'PENDING_VERIFICATION' THEN 2 WHEN 'PENDING_URL' THEN 3 ELSE 4 END, COALESCE(g.published_at, g.created_at) DESC, g.title ASC`;
      break;
  }

  const page = Math.max(1, params.page || 1);
  const limit = Math.min(48, Math.max(1, params.limit || 12));
  const offset = (page - 1) * limit;

  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM games g JOIN game_categories c ON c.id = g.category_id ${whereClause}`)
    .get(...args);
  const total = Number(countRow?.cnt || 0);

  const rows = db
    .prepare(`${BASE_SELECT} ${whereClause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...args, limit, offset);

  return {
    items: mapGameRows(db, rows),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export function getRelatedGames(db: DatabaseSync, gameId: string, categoryId: string, limit = 4): GameDTO[] {
  const rows = db
    .prepare(
      `${BASE_SELECT}
       WHERE g.publish_status = 'PUBLISHED' AND g.id != ?
       ORDER BY (CASE WHEN g.category_id = ? THEN 0 ELSE 1 END), g.play_count DESC, g.created_at DESC
       LIMIT ?`
    )
    .all(gameId, categoryId, limit);
  return mapGameRows(db, rows);
}

export function recomputeGameRating(db: DatabaseSync, gameId: string) {
  const stats = db
    .prepare(
      `SELECT AVG(score) AS avg_score, COUNT(*) AS cnt
       FROM ratings WHERE game_id = ?`
    )
    .get(gameId);
  const avg = stats?.avg_score ? Math.round(Number(stats.avg_score) * 100) / 100 : 0;
  const cnt = Number(stats?.cnt || 0);
  db.prepare(`UPDATE games SET average_rating = ?, rating_count = ? WHERE id = ?`).run(avg, cnt, gameId);
}
