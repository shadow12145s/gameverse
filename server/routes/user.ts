import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { getAuthUser } from '../security/auth.js';
import { mapGameRows } from '../services/recommendation.js';
import { HttpError, sendJson } from '../http.js';

export async function handleUserRoutes(
  db: DatabaseSync,
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string
): Promise<boolean> {
  if (!pathname.startsWith('/api/user/')) return false;
  const user = getAuthUser(db, req);
  if (!user) throw new HttpError(401, 'Authentication required.');

  if (method === 'GET' && pathname === '/api/user/library') {
    const favRows = db
      .prepare(
        `SELECT g.*, c.id AS cat_id, c.slug AS cat_slug, c.name AS cat_name, c.accent_color AS cat_accent,
                u.original_url, u.embed_url, u.external_url, u.hosted_entry_url, u.repo_url, u.website_domain,
                u.iframe_permitted, u.x_frame_options, u.csp_frame_ancestors, u.last_http_status,
                u.last_check_error, u.last_checked_at, u.robots_note,
                EXISTS(SELECT 1 FROM game_versions gv WHERE gv.game_id = g.id AND gv.is_hosted = 1) AS has_hosted
         FROM favorites f
         JOIN games g ON g.id = f.game_id
         JOIN game_categories c ON c.id = g.category_id
         LEFT JOIN game_urls u ON u.game_id = g.id
         WHERE f.user_id = ?
         ORDER BY f.created_at DESC`
      )
      .all(user.id);

    const recentRows = db
      .prepare(
        `SELECT g.*, c.id AS cat_id, c.slug AS cat_slug, c.name AS cat_name, c.accent_color AS cat_accent,
                u.original_url, u.embed_url, u.external_url, u.hosted_entry_url, u.repo_url, u.website_domain,
                u.iframe_permitted, u.x_frame_options, u.csp_frame_ancestors, u.last_http_status,
                u.last_check_error, u.last_checked_at, u.robots_note,
                EXISTS(SELECT 1 FROM game_versions gv WHERE gv.game_id = g.id AND gv.is_hosted = 1) AS has_hosted,
                MAX(ps.started_at) AS last_played_at
         FROM play_sessions ps
         JOIN games g ON g.id = ps.game_id
         JOIN game_categories c ON c.id = g.category_id
         LEFT JOIN game_urls u ON u.game_id = g.id
         WHERE ps.user_id = ?
         GROUP BY g.id
         ORDER BY last_played_at DESC
         LIMIT 20`
      )
      .all(user.id);

    const downloads = db
      .prepare(
        `SELECT d.id, d.version, d.created_at, g.id AS game_id, g.slug, g.title, c.name AS category_name
         FROM downloads d
         JOIN games g ON g.id = d.game_id
         JOIN game_categories c ON c.id = g.category_id
         WHERE d.user_id = ?
         ORDER BY d.created_at DESC
         LIMIT 30`
      )
      .all(user.id)
      .map((r) => ({
        id: String(r.id),
        version: String(r.version),
        createdAt: String(r.created_at),
        game: {
          id: String(r.game_id),
          slug: String(r.slug),
          title: String(r.title),
          categoryName: String(r.category_name),
        },
      }));

    const reviews = db
      .prepare(
        `SELECT r.id, r.title, r.body, r.rating, r.created_at, g.slug, g.title AS game_title
         FROM reviews r JOIN games g ON g.id = r.game_id
         WHERE r.user_id = ?
         ORDER BY r.created_at DESC LIMIT 30`
      )
      .all(user.id)
      .map((r) => ({
        id: String(r.id),
        title: String(r.title),
        body: String(r.body),
        rating: Number(r.rating),
        createdAt: String(r.created_at),
        gameSlug: String(r.slug),
        gameTitle: String(r.game_title),
      }));

    sendJson(res, 200, {
      favorites: mapGameRows(db, favRows),
      recentlyPlayed: mapGameRows(db, recentRows),
      downloads,
      reviews,
    });
    return true;
  }

  if (method === 'GET' && pathname === '/api/user/developer-games') {
    if (user.role !== 'DEVELOPER' && user.role !== 'ADMIN') {
      throw new HttpError(403, 'Developer or Admin role required.');
    }
    const rows = db
      .prepare(
        `SELECT g.*, c.id AS cat_id, c.slug AS cat_slug, c.name AS cat_name, c.accent_color AS cat_accent,
                u.original_url, u.embed_url, u.external_url, u.hosted_entry_url, u.repo_url, u.website_domain,
                u.iframe_permitted, u.x_frame_options, u.csp_frame_ancestors, u.last_http_status,
                u.last_check_error, u.last_checked_at, u.robots_note,
                EXISTS(SELECT 1 FROM game_versions gv WHERE gv.game_id = g.id AND gv.is_hosted = 1) AS has_hosted
         FROM games g
         JOIN game_categories c ON c.id = g.category_id
         LEFT JOIN game_urls u ON u.game_id = g.id
         WHERE g.owner_id = ?
         ORDER BY g.updated_at DESC`
      )
      .all(user.id);
    sendJson(res, 200, { games: mapGameRows(db, rows) });
    return true;
  }

  return false;
}
