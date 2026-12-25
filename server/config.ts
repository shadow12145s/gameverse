import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

function intEnv(key: string, fallback: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const isProd = process.env.NODE_ENV === 'production';

const sessionSecretRaw = process.env.SESSION_SECRET;
const generatedEphemeralSecret =
  !sessionSecretRaw || sessionSecretRaw === 'change-me-in-production-use-64-hex-chars';

const runtimeSecret = generatedEphemeralSecret
  ? crypto.randomBytes(32).toString('hex')
  : sessionSecretRaw;

if (isProd && generatedEphemeralSecret) {
  console.warn(
    '[SECURITY] SESSION_SECRET is missing or using placeholder in production. Using ephemeral random secret; sessions will reset on restart.'
  );
}

const renderExternalUrl = (process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
const railwayPublicDomain = (process.env.RAILWAY_PUBLIC_DOMAIN || '')
  .trim()
  .replace(/^https?:\/\//, '')
  .replace(/\/+$/, '');
const railwayExternalUrl = railwayPublicDomain ? `https://${railwayPublicDomain}` : '';
const defaultAppOrigin = (
  process.env.APP_ORIGIN ||
  renderExternalUrl ||
  railwayExternalUrl ||
  'http://localhost:5173'
).replace(/\/+$/, '');
const rawHost = (
  process.env.HOST ||
  (process.env.RENDER === 'true' || Boolean(process.env.RAILWAY_ENVIRONMENT) || isProd
    ? '0.0.0.0'
    : '127.0.0.1')
).trim();
// Railway injects HOST=[::] for IPv6 dual-stack binding, which Node's net.listen rejects unless brackets are stripped.
const defaultHost =
  rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  port: intEnv('PORT', 4000),
  host: defaultHost,
  appOrigin: defaultAppOrigin,
  allowedOrigins: new Set(
    [
      defaultAppOrigin,
      renderExternalUrl,
      railwayExternalUrl,
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      `http://localhost:${intEnv('PORT', 4000)}`,
      `http://127.0.0.1:${intEnv('PORT', 4000)}`,
    ]
      .filter(Boolean)
      .map((o) => o.replace(/\/+$/, ''))
  ),
  sessionSecret: runtimeSecret,
  cookieSecure:
    process.env.COOKIE_SECURE === 'true' ||
    (isProd && defaultAppOrigin.startsWith('https://')),
  sessionTtlMs: 1000 * 60 * 60 * 24 * 7, // 7 days
  sqliteDbPath: path.resolve(process.cwd(), process.env.SQLITE_DB_PATH || './data/gameverse.sqlite'),
  storageDriver: (process.env.STORAGE_DRIVER || 'local').toLowerCase() === 's3' ? 's3' : 'local',
  storageRoot: path.resolve(process.cwd(), process.env.STORAGE_ROOT || './storage'),
  distDir: path.resolve(process.cwd(), './dist'),
  adminEmail: (process.env.ADMIN_EMAIL || 'owner@gameverse.local').toLowerCase().trim(),
  adminDisplayName: process.env.ADMIN_DISPLAY_NAME || 'GameVerse Owner',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  githubToken: process.env.GITHUB_TOKEN || '',
  buildWorkerUrl: process.env.BUILD_WORKER_URL || '',
  buildWorkerToken: process.env.BUILD_WORKER_TOKEN || '',
  s3: {
    endpoint: process.env.S3_ENDPOINT || '',
    region: process.env.S3_REGION || 'auto',
    bucket: process.env.S3_BUCKET || '',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    publicCdnUrl: process.env.S3_PUBLIC_CDN_URL || '',
  },
  limits: {
    maxZipUploadBytes: intEnv('MAX_ZIP_UPLOAD_MB', 50) * 1024 * 1024,
    maxZipExtractedBytes: intEnv('MAX_ZIP_EXTRACTED_MB', 120) * 1024 * 1024,
    maxZipEntries: intEnv('MAX_ZIP_ENTRIES', 1500),
    maxZipCompressionRatio: 100,
    maxImageUploadBytes: intEnv('MAX_IMAGE_UPLOAD_MB', 8) * 1024 * 1024,
    maxJsonBodyBytes: 1024 * 1024, // 1 MB
    fetchTimeoutMs: intEnv('FETCH_TIMEOUT_MS', 8000),
    fetchMaxBytes: intEnv('FETCH_MAX_BYTES', 1024 * 1024),
    maxRedirects: 5,
  },
} as const;
