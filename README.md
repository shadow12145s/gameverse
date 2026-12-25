# GAMEVERSE v2.0 — Game Publishing, Hosting & Distribution Platform

A complete, security-hardened full-stack browser game publishing platform where the owner can paste a game URL, automatically fetch public metadata, preview iframe compatibility, host static HTML5 ZIP builds, import static GitHub repositories, and manage players, reviews, reports, and audit logs from an owner-only Admin Dashboard.

---

## Architecture & Runtime

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, React Router (`src/`) — **all 18 pages** responsive for mobile, tablet, and desktop.
- **Backend**: Node.js HTTP REST API & isolated static game host (`server/`), compiled cleanly with strict TypeScript (`tsconfig.server.json`).
- **Database**:
  - **Local / Termux**: Node's built-in `node:sqlite` (`DatabaseSync` with WAL, foreign keys, indexes, all 18 relational tables + sessions/settings/contact).
  - **Production Cloud**: Full PostgreSQL schema ready at [`prisma/schema.prisma`](prisma/schema.prisma) matching every model and constraint.
- **Storage**: `StorageAdapter` interface with isolated local storage (`storage/`) for immediate use, plus `.env` hooks for Cloudflare R2 / S3-compatible object storage in cloud deployments.
- **GitHub Build Worker**: Static HTML5 repos import directly via GitHub zipballs through the hardened archive guard. Repos requiring `npm install` / build scripts **never execute on the main server** — see [`docker/Dockerfile.build-worker`](docker/Dockerfile.build-worker) and [`docker/README.md`](docker/README.md).

---

## Initial Game Library (Honest Unconfigured State)

Four initial listings are seeded idempotently with **no invented URLs** and status `PENDING_URL`:
1. **LAST ZONE** (`Battle Royale` / `3D Action`)
2. **PIXEL KOMBAT 3** (`Fighting` / `Multiplayer / Fighting`)
3. **RACING GAME** (`Racing` / `Car Racing`)
4. **SNOW MAN** (`Adventure` / `Snow-themed Game`)

They clearly display **"URL Pending"** until the owner edits them from **Admin Dashboard → Games** (or Add Game), attaches their real URL / ZIP / GitHub build, and verifies launch compatibility.

---

## Quick Start (Local / Termux)

```bash
# 1. Install dependencies
pnpm install

# 2. Optional: copy and configure environment variables
cp .env.example .env

# 3. Build frontend + backend server
pnpm run build

# 4. Run full automated QA & security test suite
pnpm test

# 5. Start production server (serves API, hosted games, and built SPA on http://127.0.0.1:4000)
pnpm start
```

For hot-reloading development (Vite on `:5173` proxying `/api`, `/hosted`, `/uploads` to `:4000`):
```bash
pnpm run dev
```

### Owner Admin Login Credentials
- If `ADMIN_PASSWORD` is set in `.env`, the seeded owner account uses that password with `ADMIN_EMAIL` (default: `owner@gameverse.local`).
- If omitted on first startup, a random strong password is generated once and written securely (`0600`) to `data/ADMIN_BOOTSTRAP.txt`. **Delete that file after signing in and rotating the password.**

---

## Security Controls Implemented

- **Authentication & RBAC**: Salted `scrypt` password hashing (`timingSafeEqual`), DB-backed hashed session tokens, `HttpOnly` + `SameSite=Lax` cookies, strict `USER` / `DEVELOPER` / `ADMIN` access checks.
- **CSRF Protection**: Origin check + double-submit `gv_csrf` cookie / `X-CSRF-Token` header required on all mutating `/api/*` requests.
- **SSRF Protection (`server/security/urlGuard.ts`)**: Scheme allowlist (`http`/`https`), embedded credential blocking, hostname blocklist, IPv4/IPv6 private/loopback/link-local/CGNAT/metadata blocking, DNS resolution re-validation, manual redirect hop validation (max 5), strict timeouts, response byte caps, and `robots.txt` respect.
- **Iframe Launch Honesty**: Probes `X-Frame-Options` and CSP `frame-ancestors`. Sandboxes embedded iframes and provides an explicit external launch fallback ("You are leaving GAMEVERSE").
- **Hardened ZIP Guard (`server/services/zipService.ts`)**: Magic-byte validation, pure-Node Central Directory inspection, symlink rejection, path traversal blocking, extension allowlist (skips `.php`, `.sh`, `.exe`, `.env`, etc.), compression-ratio bomb caps, and `zlib.inflateRawSync` `maxOutputLength` enforcement.
- **Isolated Game Hosting (`/hosted/:slug/:version/*`)**: Serves uploaded games with a sandboxed Content-Security-Policy (`frame-ancestors 'self'`, `sandbox allow-scripts allow-pointer-lock allow-downloads`).
- **Rate Limiting & Audit Logging**: Sliding-window per-IP/user rate limits and persistent `admin_logs` tracking logins, edits, blocked SSRF attempts, and rejected archives.

---

## Production Cloud Deployment

1. **PostgreSQL**: Provision managed PostgreSQL (Neon, Supabase, RDS, or Render Postgres). Set `DATABASE_URL` and run `pnpm dlx prisma migrate deploy`.
2. **Object Storage / CDN**: Provision Cloudflare R2 or S3 bucket; configure `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_CDN_URL`, and wire `@aws-sdk/client-s3` inside `server/storage/adapter.ts`.
3. **Secrets**: Set a strong random 64-hex `SESSION_SECRET`, `COOKIE_SECURE=true`, `NODE_ENV=production`, `APP_ORIGIN=https://your-domain.com`, and `ADMIN_PASSWORD`.
4. **Build Worker (optional for non-static GitHub repos)**: Build and deploy `docker/Dockerfile.build-worker` on an isolated runner with `--network=none` during builds, then set `BUILD_WORKER_URL` and `BUILD_WORKER_TOKEN`.
5. **Hosting**:
   - **Single-service deployment (Render / Fly.io / Railway / VPS)**: Build with `pnpm run build` and start with `pnpm start` behind HTTPS reverse proxy (`TRUST_PROXY=true`).
   - **Split CDN deployment**: Host `dist/` on Vercel/Cloudflare Pages and `dist-server/` on Render/Railway, configuring `APP_ORIGIN` and API proxy rewrites.

---

## External Service Dependencies Reported Honestly

The following optional integrations require external credentials/infrastructure not present in this local environment:
- **Managed PostgreSQL** (`DATABASE_URL`) — local runtime uses real persistent `node:sqlite`.
- **Cloudflare R2 / S3 CDN** (`S3_*`) — local runtime uses isolated `storage/` filesystem storage.
- **Isolated Docker Build Worker** (`BUILD_WORKER_URL`) — static GitHub repos work natively; repos requiring `npm install`/build commands are cleanly queued as `REQUIRES_ISOLATED_WORKER` instead of executing untrusted scripts on the main host.
- **GitHub API Token** (`GITHUB_TOKEN`) — optional for higher unauthenticated rate limits on public repos.
