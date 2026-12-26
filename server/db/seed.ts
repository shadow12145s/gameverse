import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { hashPassword } from '../security/auth.js';
import { nowIso } from './database.js';

const ROLES = [
  {
    id: 'role_user',
    name: 'USER',
    description: 'Player account with favorites, library, reviews, ratings, and reporting.',
    permissions: ['games:read', 'reviews:write', 'favorites:write', 'reports:write'],
  },
  {
    id: 'role_developer',
    name: 'DEVELOPER',
    description: 'Can submit and manage own game builds and drafts.',
    permissions: ['games:read', 'games:submit', 'reviews:write', 'favorites:write', 'reports:write'],
  },
  {
    id: 'role_admin',
    name: 'ADMIN',
    description: 'Platform owner with full control over publishing, moderation, users, and security.',
    permissions: ['*'],
  },
];

const CATEGORIES = [
  { slug: 'action', name: 'Action', description: 'Fast-paced reflex, combat, and adrenaline experiences.', icon: 'Zap', accent: '#f43f5e', order: 1 },
  { slug: 'adventure', name: 'Adventure', description: 'Explore handcrafted worlds, quests, and atmospheric journeys.', icon: 'Compass', accent: '#38bdf8', order: 2 },
  { slug: 'battle-royale', name: 'Battle Royale', description: 'Last-survivor arenas with shrinking zones and tactical drops.', icon: 'Crosshair', accent: '#f59e0b', order: 3 },
  { slug: 'fighting', name: 'Fighting', description: 'Head-to-head combat, combos, and competitive multiplayer bouts.', icon: 'Swords', accent: '#ef4444', order: 4 },
  { slug: 'racing', name: 'Racing', description: 'High-speed circuits, drift arenas, and precision lap trials.', icon: 'Gauge', accent: '#22d3ee', order: 5 },
  { slug: 'shooting', name: 'Shooting', description: 'Precision aim, tactical shooters, and arena firefights.', icon: 'Target', accent: '#fb923c', order: 6 },
  { slug: 'horror', name: 'Horror', description: 'Suspenseful survival horror and psychological mysteries.', icon: 'Ghost', accent: '#a855f7', order: 7 },
  { slug: 'simulation', name: 'Simulation', description: 'Sandbox builders, physics toys, and realistic systems.', icon: 'Cpu', accent: '#14b8a6', order: 8 },
  { slug: 'strategy', name: 'Strategy', description: 'Tactical command, resource control, and turn-based depth.', icon: 'Crown', accent: '#eab308', order: 9 },
  { slug: 'puzzle', name: 'Puzzle', description: 'Logic challenges, spatial enigmas, and clever brainteasers.', icon: 'Puzzle', accent: '#8b5cf6', order: 10 },
  { slug: 'arcade', name: 'Arcade', description: 'Instant score-chasing classics reimagined for the web.', icon: 'Joystick', accent: '#ec4899', order: 11 },
  { slug: 'sports', name: 'Sports', description: 'Competitive athletics, stadiums, and arcade sports action.', icon: 'Trophy', accent: '#10b981', order: 12 },
  { slug: 'multiplayer', name: 'Multiplayer', description: 'Real-time online lobbies, co-op sessions, and party rivals.', icon: 'Users', accent: '#6366f1', order: 13 },
  { slug: 'casual', name: 'Casual', description: 'Quick pick-up-and-play sessions for every screen.', icon: 'Sparkles', accent: '#34d399', order: 14 },
];

const PLATFORMS = [
  { id: 'plat_desktop', slug: 'desktop', name: 'Desktop Browser', icon: 'Monitor' },
  { id: 'plat_android', slug: 'android', name: 'Android', icon: 'Smartphone' },
  { id: 'plat_ios', slug: 'ios', name: 'iOS', icon: 'Smartphone' },
  { id: 'plat_tablet', slug: 'tablet', name: 'Tablet', icon: 'Tablet' },
];

// Initial game listings — configured with the owner-provided live URLs & real GitHub repos from shadow12145s.
// Metadata & iframe header verdicts come strictly from live server-side checks:
// - All 5 games (including LAST ZONE on Cloudflare Pages) returned HTTP 200 with no frame-blocking headers.
// - Snow Bros GitHub repo is NOT present under shadow12145s, so repoUrl stays null (never invented).
const INITIAL_GAMES = [
  {
    id: 'game_pixel_kombat_3',
    slug: 'pixel-kombat-3',
    title: 'PIXEL KOMBAT 3',
    shortDescription: 'Original 2D pixel-art arcade fighting game — Mobile, PC & TV editions.',
    description:
      'PIXEL KOMBAT 3 — original 2D pixel-art arcade fighting game with a premium multi-platform arcade launcher for Mobile, PC, and TV. Verified HTTP 200 with no X-Frame-Options or CSP frame-ancestors restrictions detected.',
    gameType: 'Multiplayer / Fighting',
    categorySlug: 'fighting',
    developerName: 'GAMEVERSE Studio',
    isFeatured: 1,
    isTrending: 1,
    tags: ['Fighting', 'Multiplayer', 'Pixel Art', 'Arcade', '2D'],
    controls: 'Keyboard/gamepad on desktop & TV; touch controls on mobile.',
    platforms: ['plat_desktop', 'plat_android', 'plat_ios', 'plat_tablet'],
    url: 'https://shadow12145s.github.io/pixel-kombat-3/editions/',
    repoUrl: 'https://github.com/shadow12145s/pixel-kombat-3' as string | null,
    websiteDomain: 'shadow12145s.github.io',
    faviconUrl: 'https://shadow12145s.github.io/favicon.ico',
    thumbnailUrl: '/banners/pixel-kombat-3.jpg',
    bannerUrl: '/banners/pixel-kombat-3.jpg',
    availabilityStatus: 'VERIFIED_LIVE',
    launchMode: 'AUTO_FALLBACK',
    iframePermitted: true,
    lastHttpStatus: 200,
    robotsNote: 'robots.txt permits fetching this path.',
    verifiedAt: '2026-12-25T10:11:23.000Z',
  },
  {
    id: 'game_racing_game',
    slug: 'velocity-rush',
    title: 'VELOCITY RUSH',
    shortDescription: 'Futuristic 4-player browser car racing game (Three.js, Node, Socket.IO).',
    description:
      'VELOCITY RUSH 5.1 — Next-Gen futuristic 4-player browser racing game built with Three.js, Node.js, and Socket.IO. Verified HTTP 200 with no X-Frame-Options or CSP frame-ancestors restrictions detected.',
    gameType: 'Car Racing',
    categorySlug: 'racing',
    developerName: 'GAMEVERSE Studio',
    isFeatured: 1,
    isTrending: 1,
    tags: ['Car Racing', 'Three.js', 'Multiplayer', 'Socket.IO'],
    controls: 'Keyboard arrows/WASD on desktop; touch steering where supported.',
    platforms: ['plat_desktop', 'plat_android', 'plat_ios', 'plat_tablet'],
    url: 'https://velocity-rush-cg55.onrender.com/',
    repoUrl: 'https://github.com/shadow12145s/velocity-rush' as string | null,
    websiteDomain: 'velocity-rush-cg55.onrender.com',
    faviconUrl: 'https://velocity-rush-cg55.onrender.com/favicon.ico',
    thumbnailUrl: '/banners/velocity-rush.jpg',
    bannerUrl: '/banners/velocity-rush.jpg',
    availabilityStatus: 'VERIFIED_LIVE',
    launchMode: 'AUTO_FALLBACK',
    iframePermitted: true,
    lastHttpStatus: 200,
    robotsNote: 'robots.txt permits fetching this path.',
    verifiedAt: '2026-12-25T10:11:23.000Z',
  },
  {
    id: 'game_snow_man',
    slug: 'snow-bros',
    title: 'SNOW BROS',
    shortDescription: 'Classic 1990 snow-themed arcade & online co-op experience.',
    description:
      'Snow Bros — Classic 1990 Arcade & Online Co-op. Verified HTTP 200 with no X-Frame-Options or CSP frame-ancestors restrictions detected. Launch directly inside GAMEVERSE or open the original website. (GitHub repository URL can be added in Admin Dashboard.)',
    gameType: 'Snow-themed Arcade',
    categorySlug: 'adventure',
    developerName: 'GAMEVERSE Studio',
    isFeatured: 1,
    isTrending: 1,
    tags: ['Adventure', 'Snow', 'Classic Arcade', 'Co-op'],
    controls: 'Keyboard/gamepad on desktop; touch controls on mobile.',
    platforms: ['plat_desktop', 'plat_android', 'plat_ios', 'plat_tablet'],
    url: 'https://snow-bros-arcade-sg-y6ia.onrender.com/',
    repoUrl: null as string | null,
    websiteDomain: 'snow-bros-arcade-sg-y6ia.onrender.com',
    faviconUrl: 'https://snow-bros-arcade-sg-y6ia.onrender.com/favicon.ico',
    thumbnailUrl: '/banners/snow-bros.jpg',
    bannerUrl: '/banners/snow-bros.jpg',
    availabilityStatus: 'VERIFIED_LIVE',
    launchMode: 'AUTO_FALLBACK',
    iframePermitted: true,
    lastHttpStatus: 200,
    robotsNote: 'robots.txt permits fetching this path.',
    verifiedAt: '2026-12-25T10:11:23.000Z',
  },
  {
    id: 'game_last_zone',
    slug: 'last-zone',
    title: 'LAST ZONE',
    shortDescription: 'Playable 3D Battle Royale on Veyron Island (Three.js + Rapier 3D + Vite).',
    description:
      'LAST ZONE V1.0 — Playable 3D Battle Royale on Veyron Island built with Three.js, Rapier 3D, and Vite. Hosted on Cloudflare Pages with HTTP 200 and no X-Frame-Options or CSP frame-ancestors restrictions detected; online multiplayer connects to the Render backend automatically.',
    gameType: '3D Action',
    categorySlug: 'battle-royale',
    developerName: 'GAMEVERSE Studio',
    isFeatured: 1,
    isTrending: 1,
    tags: ['3D Action', 'Battle Royale', 'Three.js', 'Rapier 3D'],
    controls: 'Keyboard & mouse on desktop; touch controls where supported by the game.',
    platforms: ['plat_desktop', 'plat_android', 'plat_ios', 'plat_tablet'],
    url: 'https://last-zone.pages.dev/',
    repoUrl: 'https://github.com/shadow12145s/last-zone' as string | null,
    websiteDomain: 'last-zone.pages.dev',
    faviconUrl: null,
    thumbnailUrl: '/banners/last-zone.jpg',
    bannerUrl: '/banners/last-zone.jpg',
    availabilityStatus: 'VERIFIED_LIVE',
    launchMode: 'AUTO_FALLBACK',
    iframePermitted: true as boolean | null,
    lastHttpStatus: 200 as number | null,
    robotsNote: 'No robots.txt blocking; HTTP 200 with no X-Frame-Options or CSP frame-ancestors restrictions.',
    verifiedAt: '2026-12-25T21:49:06.000Z' as string | null,
  },
  {
    id: 'game_contra_classic',
    slug: 'contra-classic',
    title: 'CONTRA CLASSIC',
    shortDescription: 'Original-asset 8-stage 2D run-and-gun shooter with real-time online co-op.',
    description:
      'CONTRA CLASSIC — an original-asset, 8-stage 2D run-and-gun action game with real-time online co-op. Play solo or with a friend right in the browser. Verified HTTP 200 with no X-Frame-Options or CSP frame-ancestors restrictions detected.',
    gameType: '2D Run & Gun / Co-op',
    categorySlug: 'shooting',
    developerName: 'GAMEVERSE Studio',
    isFeatured: 1,
    isTrending: 1,
    tags: ['Run & Gun', '2D', 'Online Co-op', 'Retro Arcade', 'Shooter'],
    controls: 'Keyboard/gamepad on desktop; touch controls on mobile.',
    platforms: ['plat_desktop', 'plat_android', 'plat_ios', 'plat_tablet'],
    url: 'https://contra-classic-2d-run-and-gun-with.onrender.com/',
    repoUrl: null as string | null,
    websiteDomain: 'contra-classic-2d-run-and-gun-with.onrender.com',
    faviconUrl: '/banners/contra-classic.jpg',
    thumbnailUrl: '/banners/contra-classic.jpg',
    bannerUrl: '/banners/contra-classic.jpg',
    availabilityStatus: 'VERIFIED_LIVE',
    launchMode: 'AUTO_FALLBACK',
    iframePermitted: true,
    lastHttpStatus: 200,
    robotsNote: 'No disallowing robots.txt rule detected; live check returned HTTP 200.',
    verifiedAt: '2026-12-25T15:44:26.000Z',
  },
  {
    id: 'game_brawl_arena',
    slug: 'brawl-arena',
    title: 'BRAWL ARENA',
    shortDescription: 'Original 6-player Android arena brawler (Godot 4.3, 6 warriors, 5 modes, LAN & Online).',
    description:
      'BRAWL ARENA v1.2.0 — Original native Android arena-brawler built with Godot 4.3 & GDScript. Features 6 animated painted warriors (VANCE, BRIGG, KIRA, MIRA, SOLV, ROX), 5 playable modes (Gem Collection, Solo/Duo Survival, Team Battle, Practice), aggressive dodging AI bots, Collectible Warrior Crates, Wi-Fi/Hotspot ENet multiplayer, and an in-app GitHub Releases auto-updater. Direct signed ARM64 Release APK download (25.51 MB).',
    gameType: 'Android Arena Brawler (APK)',
    categorySlug: 'action',
    developerName: 'GAMEVERSE Studio',
    isFeatured: 1,
    isTrending: 1,
    tags: ['Android APK', 'Arena Brawler', 'Godot 4', 'Multiplayer', 'Offline AI', 'Action'],
    controls: 'Multi-touch dual virtual joysticks (Move + Aim/Fire), Special & Ultimate buttons on Android.',
    platforms: ['plat_android'],
    url: 'https://github.com/shadow12145s/brawl-arena-android/releases/download/v1.2.0/brawl_arena_release.apk',
    repoUrl: 'https://github.com/shadow12145s/brawl-arena-android' as string | null,
    websiteDomain: 'github.com',
    faviconUrl: '/banners/brawl-arena.jpg',
    thumbnailUrl: '/banners/brawl-arena.jpg',
    bannerUrl: '/banners/brawl-arena.jpg',
    availabilityStatus: 'VERIFIED_LIVE',
    launchMode: 'EXTERNAL_ONLY',
    iframePermitted: false,
    lastHttpStatus: 200,
    robotsNote: 'Native Android ARM64 Release APK (v1.2.0) hosted on GitHub Releases — tap to download & install.',
    verifiedAt: '2026-12-26T10:28:58.000Z',
  },
];

const DEFAULT_SETTINGS: Record<string, unknown> = {
  siteName: 'GAMEVERSE',
  tagline: 'Publish. Host. Play.',
  allowRegistration: true,
  requireEmailVerification: false,
  defaultLaunchMode: 'AUTO_FALLBACK',
  allowExternalLinks: true,
  maintenanceMode: false,
  announcementBanner: '',
  contactEmail: 'support@gameverse.local',
};

export interface SeedResult {
  adminCreated: boolean;
  adminEmail: string;
  generatedAdminPassword?: string;
}

export function seedDatabase(db: DatabaseSync, options?: { adminPasswordOverride?: string }): SeedResult {
  const ts = nowIso();

  const insertRole = db.prepare(
    `INSERT OR IGNORE INTO roles (id, name, description, permissions, created_at) VALUES (?, ?, ?, ?, ?)`
  );
  for (const role of ROLES) {
    insertRole.run(role.id, role.name, role.description, JSON.stringify(role.permissions), ts);
  }

  const insertCat = db.prepare(
    `INSERT OR IGNORE INTO game_categories (id, slug, name, description, icon, accent_color, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const cat of CATEGORIES) {
    insertCat.run(`cat_${cat.slug.replace(/-/g, '_')}`, cat.slug, cat.name, cat.description, cat.icon, cat.accent, cat.order, ts);
  }

  const insertPlatform = db.prepare(
    `INSERT OR IGNORE INTO game_platforms (id, slug, name, icon) VALUES (?, ?, ?, ?)`
  );
  for (const p of PLATFORMS) {
    insertPlatform.run(p.id, p.slug, p.name, p.icon);
  }

  const insertSetting = db.prepare(
    `INSERT OR IGNORE INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)`
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(k, JSON.stringify(v), ts);
  }

  // Seed admin user idempotently
  let adminCreated = false;
  let generatedAdminPassword: string | undefined;
  let adminRow = db.prepare(`SELECT id FROM users WHERE lower(email) = ?`).get(config.adminEmail) as
    | { id: string }
    | undefined;

  if (!adminRow) {
    const pw = options?.adminPasswordOverride || config.adminPassword || crypto.randomBytes(12).toString('base64url');
    if (!options?.adminPasswordOverride && !config.adminPassword) {
      generatedAdminPassword = pw;
      const credHintPath = path.resolve(path.dirname(config.sqliteDbPath), 'ADMIN_BOOTSTRAP.txt');
      try {
        fs.mkdirSync(path.dirname(credHintPath), { recursive: true });
        fs.writeFileSync(
          credHintPath,
          `GAMEVERSE v2.0 Owner Bootstrap Credentials\nGenerated: ${ts}\nEmail: ${config.adminEmail}\nPassword: ${pw}\n\nDelete this file after logging in and changing the password or setting ADMIN_PASSWORD in .env.\n`,
          { mode: 0o600 }
        );
      } catch {
        // Non-fatal if disk write fails
      }
    }

    const adminId = 'user_owner_admin';
    db.prepare(
      `INSERT INTO users (id, email, username, display_name, password_hash, bio, is_active, role_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 'role_admin', ?, ?)`
    ).run(
      adminId,
      config.adminEmail,
      'owner',
      config.adminDisplayName,
      hashPassword(pw),
      'Platform Owner & Administrator',
      ts,
      ts
    );

    db.prepare(
      `INSERT OR IGNORE INTO developer_profiles (id, user_id, studio_name, bio, verified, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`
    ).run('dev_gameverse_studio', adminId, 'GAMEVERSE Studio', 'Official platform publishing studio.', ts, ts);

    adminRow = { id: adminId };
    adminCreated = true;
  }

  // Seed initial 4 games idempotently and backfill owner-provided URLs only if still unconfigured (PENDING_URL)
  const insertGame = db.prepare(
    `INSERT OR IGNORE INTO games (
      id, slug, title, short_description, description, game_type, developer_name, owner_id, category_id,
      source_type, publish_status, availability_status, launch_mode, is_featured, is_trending,
      thumbnail_url, banner_url, favicon_url, controls, tags, current_version, last_verified_at, published_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'URL', 'PUBLISHED', ?, ?, ?, ?, ?, ?, ?, ?, ?, '1.0.0', ?, ?, ?, ?)`
  );
  const insertUrl = db.prepare(
    `INSERT OR IGNORE INTO game_urls (
      id, game_id, original_url, embed_url, external_url, hosted_entry_url, repo_url, website_domain,
      iframe_permitted, last_http_status, robots_note, last_checked_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertVersion = db.prepare(
    `INSERT OR IGNORE INTO game_versions (id, game_id, version, changelog, is_active, is_hosted, created_at)
     VALUES (?, ?, '1.0.0', 'Configured with owner-provided live URL.', 1, 0, ?)`
  );
  const insertPlatformLink = db.prepare(
    `INSERT OR IGNORE INTO game_platform_links (game_id, platform_id) VALUES (?, ?)`
  );

  for (const g of INITIAL_GAMES) {
    const cat = db.prepare(`SELECT id FROM game_categories WHERE slug = ?`).get(g.categorySlug) as
      | { id: string }
      | undefined;
    if (!cat) continue;
    insertGame.run(
      g.id,
      g.slug,
      g.title,
      g.shortDescription,
      g.description,
      g.gameType,
      g.developerName,
      adminRow.id,
      cat.id,
      g.availabilityStatus,
      g.launchMode,
      g.isFeatured,
      g.isTrending,
      g.thumbnailUrl,
      g.bannerUrl,
      g.faviconUrl,
      g.controls,
      JSON.stringify(g.tags),
      g.verifiedAt,
      ts,
      ts,
      ts
    );
    insertUrl.run(
      `url_${g.id.replace(/^game_/, '')}`,
      g.id,
      g.url,
      g.url,
      g.url,
      g.repoUrl,
      g.websiteDomain,
      g.iframePermitted === null ? null : g.iframePermitted ? 1 : 0,
      g.lastHttpStatus,
      g.robotsNote,
      g.verifiedAt,
      ts
    );

    // Upgrade previously seeded rows without overwriting custom owner edits
    const existing = db
      .prepare(`SELECT g.availability_status, g.thumbnail_url, g.banner_url, u.original_url, u.repo_url FROM games g LEFT JOIN game_urls u ON u.game_id = g.id WHERE g.id = ?`)
      .get(g.id) as {
        availability_status?: string;
        thumbnail_url?: string | null;
        banner_url?: string | null;
        original_url?: string | null;
        repo_url?: string | null;
      } | undefined;
    if (existing && (!existing.thumbnail_url || !existing.banner_url)) {
      db.prepare(
        `UPDATE games SET thumbnail_url = COALESCE(thumbnail_url, ?), banner_url = COALESCE(banner_url, ?), updated_at = ? WHERE id = ?`
      ).run(g.thumbnailUrl, g.bannerUrl, ts, g.id);
    }
    if (existing && existing.availability_status === 'PENDING_URL' && !existing.original_url) {
      db.prepare(
        `UPDATE games SET slug = ?, title = ?, short_description = ?, description = ?, game_type = ?,
           source_type = 'URL', availability_status = ?, launch_mode = ?, is_featured = ?, is_trending = ?,
           favicon_url = ?, controls = ?, tags = ?, last_verified_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        g.slug,
        g.title,
        g.shortDescription,
        g.description,
        g.gameType,
        g.availabilityStatus,
        g.launchMode,
        g.isFeatured,
        g.isTrending,
        g.faviconUrl,
        g.controls,
        JSON.stringify(g.tags),
        g.verifiedAt,
        ts,
        g.id
      );
      db.prepare(
        `UPDATE game_urls SET original_url = ?, embed_url = ?, external_url = ?, repo_url = ?, website_domain = ?,
           iframe_permitted = ?, last_http_status = ?, robots_note = ?, last_checked_at = ?, updated_at = ?
         WHERE game_id = ?`
      ).run(
        g.url,
        g.url,
        g.url,
        g.repoUrl,
        g.websiteDomain,
        g.iframePermitted === null ? null : g.iframePermitted ? 1 : 0,
        g.lastHttpStatus,
        g.robotsNote,
        g.verifiedAt,
        ts,
        g.id
      );
    } else if (existing && !existing.repo_url && g.repoUrl) {
      db.prepare(
        `UPDATE game_urls SET repo_url = ?, updated_at = ? WHERE game_id = ? AND repo_url IS NULL`
      ).run(g.repoUrl, ts, g.id);
      db.prepare(
        `UPDATE games SET short_description = ?, description = ?, tags = ?, updated_at = ? WHERE id = ?`
      ).run(g.shortDescription, g.description, JSON.stringify(g.tags), ts, g.id);
    }

    // Migrate default LAST ZONE Render URL to the Cloudflare Pages deployment
    if (
      existing &&
      g.id === 'game_last_zone' &&
      existing.original_url === 'https://last-zone-online-8pxc.onrender.com/'
    ) {
      db.prepare(
        `UPDATE games SET description = ?, availability_status = ?, last_verified_at = ?, updated_at = ? WHERE id = ?`
      ).run(g.description, g.availabilityStatus, g.verifiedAt, ts, g.id);
      db.prepare(
        `UPDATE game_urls SET original_url = ?, embed_url = ?, external_url = ?, website_domain = ?,
           iframe_permitted = ?, last_http_status = ?, robots_note = ?, last_checked_at = ?, updated_at = ?
         WHERE game_id = ?`
      ).run(
        g.url,
        g.url,
        g.url,
        g.websiteDomain,
        g.iframePermitted === null ? null : g.iframePermitted ? 1 : 0,
        g.lastHttpStatus,
        g.robotsNote,
        g.verifiedAt,
        ts,
        g.id
      );
    }

    insertVersion.run(`ver_${g.id.replace(/^game_/, '')}_1_0_0`, g.id, ts);
    for (const pid of g.platforms) {
      insertPlatformLink.run(g.id, pid);
    }
  }

  return { adminCreated, adminEmail: config.adminEmail, generatedAdminPassword };
}
