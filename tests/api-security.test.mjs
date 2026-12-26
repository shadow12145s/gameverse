import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

// Set isolated temp env BEFORE importing server modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gameverse-test-'));
process.env.SQLITE_DB_PATH = path.join(tmpDir, 'test.sqlite');
process.env.STORAGE_ROOT = path.join(tmpDir, 'storage');
process.env.ADMIN_EMAIL = 'admin@test.gameverse';
process.env.ADMIN_PASSWORD = 'TestOwnerPassword!123';
process.env.NODE_ENV = 'test';

const { getDb, closeDb } = await import('../dist-server/db/database.js');
const { seedDatabase } = await import('../dist-server/db/seed.js');
const { createGameverseServer } = await import('../dist-server/index.js');
const { assertSafePublicUrl, validateUrlSyntax, isBlockedIp } = await import('../dist-server/security/urlGuard.js');
const { extractHtmlMetadata, evaluateFramePermission, isAllowedByRobotsTxt } = await import('../dist-server/services/metadataFetcher.js');
const { extractGameZipToStorage, ZipValidationError } = await import('../dist-server/services/zipService.js');
const { parseGitHubRepoUrl } = await import('../dist-server/services/githubService.js');
const { LocalStorageAdapter } = await import('../dist-server/storage/adapter.js');

// Pure-Node minimal ZIP builder for deterministic tests
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const dataBuf = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, 'utf8');
    const useDeflate = e.deflate !== false;
    const comp = useDeflate ? zlib.deflateRawSync(dataBuf) : dataBuf;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(dataBuf);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, comp);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(dataBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    centrals.push(cd, nameBuf);

    offset += local.length + nameBuf.length + comp.length;
  }
  const cdBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, eocd]);
}

function makeCookieClient(baseUrl) {
  const jar = new Map();
  function saveCookies(res) {
    const rawList = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of rawList) {
      const [pair] = c.split(';');
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const k = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      if (v === '') jar.delete(k);
      else jar.set(k, v);
    }
  }
  async function request(method, urlPath, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (method !== 'GET' && method !== 'HEAD' && opts.skipCsrf !== true) {
      if (!jar.has('gv_csrf')) {
        const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`, { headers });
        saveCookies(csrfRes);
      }
      if (jar.has('gv_csrf')) {
        headers['X-CSRF-Token'] = decodeURIComponent(jar.get('gv_csrf'));
      }
    }
    if (jar.size > 0) {
      headers.Cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    }
    if (opts.json !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body,
    });
    saveCookies(res);
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, headers: res.headers, data };
  }
  return { request, jar };
}

describe('GAMEVERSE v2.0 Security & Unit Checks', () => {
  test('URL guard blocks SSRF targets, private IPs, and dangerous schemes', async () => {
    const blocked = [
      'javascript:alert(1)',
      'file:///etc/passwd',
      'ftp://example.com/game',
      'http://localhost/game',
      'http://127.0.0.1:4000/api/health',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.5/internal',
      'http://192.168.1.1/router',
      'http://172.16.0.1/',
      'http://[::1]/',
      'http://[::ffff:127.0.0.1]/',
      'https://user:pass@example.com/game',
      'https://example.com:22/',
    ];
    for (const u of blocked) {
      assert.throws(() => validateUrlSyntax(u), `Expected "${u}" to be blocked`);
    }
    assert.equal(isBlockedIp('8.8.8.8'), false);
    assert.equal(isBlockedIp('100.64.0.1'), true);
    // NAT64 (DNS64 on Android/IPv6-only networks): public IPv4 allowed, private/loopback blocked
    assert.equal(isBlockedIp('64:ff9b::d818:3912'), false); // 216.24.57.18
    assert.equal(isBlockedIp('64:ff9b::7f00:1'), true); // 127.0.0.1
    assert.equal(isBlockedIp('64:ff9b::a9fe:a9fe'), true); // 169.254.169.254
    assert.equal(isBlockedIp('::ffff:d818:3912'), false);
    assert.equal(isBlockedIp('::ffff:7f00:1'), true);
    // DNS rebinding simulation via mock resolver
    await assert.rejects(
      assertSafePublicUrl('https://evil.example.com/play', async () => [{ address: '127.0.0.1' }])
    );
    const ok = await assertSafePublicUrl('https://good.example.com/play', async () => [{ address: '93.184.216.34' }]);
    assert.equal(ok.hostname, 'good.example.com');
  });

  test('Metadata parser handles Open Graph, Twitter fallback, relative image & entities', () => {
    const html = `
      <html><head>
        <title>Fallback Title &amp; More</title>
        <meta property="og:title" content="Neon Orbit" />
        <meta name="description" content="Fast space arcade." />
        <meta property="og:image" content="/assets/cover.png" />
        <link rel="icon" href="/favicon.svg" />
      </head><body></body></html>`;
    const meta = extractHtmlMetadata(html, 'https://games.example.com/neon/index.html');
    assert.equal(meta.title, 'Neon Orbit');
    assert.equal(meta.description, 'Fast space arcade.');
    assert.equal(meta.imageUrl, 'https://games.example.com/assets/cover.png');
    assert.equal(meta.faviconUrl, 'https://games.example.com/favicon.svg');
  });

  test('Frame permission evaluator respects X-Frame-Options and CSP frame-ancestors', () => {
    const deny = evaluateFramePermission(new Headers({ 'x-frame-options': 'DENY' }), 'https://gv.example');
    assert.equal(deny.iframePermitted, false);

    const same = evaluateFramePermission(new Headers({ 'x-frame-options': 'SAMEORIGIN' }), 'https://gv.example');
    assert.equal(same.iframePermitted, false);

    const cspAllowAll = evaluateFramePermission(
      new Headers({ 'content-security-policy': "frame-ancestors *" }),
      'https://gv.example'
    );
    assert.equal(cspAllowAll.iframePermitted, true);

    const cspAllowSelf = evaluateFramePermission(
      new Headers({ 'content-security-policy': "frame-ancestors 'self' https://gv.example" }),
      'https://gv.example'
    );
    assert.equal(cspAllowSelf.iframePermitted, true);

    const cspDeny = evaluateFramePermission(
      new Headers({ 'content-security-policy': "frame-ancestors 'none'" }),
      'https://gv.example'
    );
    assert.equal(cspDeny.iframePermitted, false);
  });

  test('robots.txt parser respects disallow and allow rules', () => {
    const robots = `User-agent: *\nDisallow: /private/\nAllow: /private/public-game\n`;
    assert.equal(isAllowedByRobotsTxt(robots, '/games/demo'), true);
    assert.equal(isAllowedByRobotsTxt(robots, '/private/secret'), false);
    assert.equal(isAllowedByRobotsTxt(robots, '/private/public-game'), true);
  });

  test('ZIP engine extracts safe HTML5 games and rejects traversal, bombs & missing index', async () => {
    const store = new LocalStorageAdapter(path.join(tmpDir, 'unit-storage'));

    const goodZip = buildZip([
      { name: 'mygame/index.html', data: '<!doctype html><h1>OK</h1>' },
      { name: 'mygame/app.js', data: 'console.log("hi");' },
      { name: 'mygame/shell.php', data: '<?php echo 1; ?>' }, // must be skipped!
    ]);
    const res = await extractGameZipToStorage(goodZip, store, 'games/unit/1.0.0', {
      stripTopFolder: true,
      requireIndexHtml: true,
    });
    assert.equal(res.detectedEntry, 'index.html');
    assert.equal(res.entryCount, 2);
    assert.ok(res.skippedFiles.includes('shell.php'));

    // Path traversal blocked
    const evilZip = buildZip([{ name: '../escape.html', data: 'boom' }]);
    await assert.rejects(
      extractGameZipToStorage(evilZip, store, 'games/evil/1.0.0', { requireIndexHtml: false }),
      ZipValidationError
    );

    // Missing index.html rejected when required
    const noIndexZip = buildZip([{ name: 'readme.txt', data: 'hello' }]);
    await assert.rejects(
      extractGameZipToStorage(noIndexZip, store, 'games/noindex/1.0.0', { requireIndexHtml: true }),
      ZipValidationError
    );

    // ZIP bomb compression ratio rejected (>100:1 on >64KB)
    const bombPayload = Buffer.alloc(1024 * 1024, 0x41); // 1 MB of 'A' compresses to ~1 KB!
    const bombZip = buildZip([{ name: 'index.html', data: bombPayload, deflate: true }]);
    await assert.rejects(
      extractGameZipToStorage(bombZip, store, 'games/bomb/1.0.0', { requireIndexHtml: true }),
      /bomb|ratio/i
    );
  });

  test('GitHub URL validator allows public github.com repos and blocks invalid inputs', () => {
    const parsed = parseGitHubRepoUrl('https://github.com/octocat/hello-world.git');
    assert.equal(parsed.owner, 'octocat');
    assert.equal(parsed.repo, 'hello-world');
    assert.throws(() => parseGitHubRepoUrl('http://github.com/octocat/hello-world'));
    assert.throws(() => parseGitHubRepoUrl('https://evil.com/octocat/hello-world'));
    assert.throws(() => parseGitHubRepoUrl('https://github.com/onlyowner'));
  });
});

describe('GAMEVERSE v2.0 Full HTTP API & Database Persistence E2E', () => {
  let server;
  let baseUrl;
  let db;

  before(async () => {
    db = getDb(process.env.SQLITE_DB_PATH);
    seedDatabase(db, { adminPasswordOverride: process.env.ADMIN_PASSWORD });
    server = createGameverseServer(db);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('Seeded homepage exposes 4 owner-configured games & security headers', async () => {
    const client = makeCookieClient(baseUrl);
    const res = await client.request('GET', '/api/home');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.ok(res.headers.get('content-security-policy'));

    const expected = [
      ['LAST ZONE', 'https://last-zone.pages.dev/', 'https://github.com/shadow12145s/last-zone', 'VERIFIED_LIVE'],
      ['PIXEL KOMBAT 3', 'https://shadow12145s.github.io/pixel-kombat-3/editions/', 'https://github.com/shadow12145s/pixel-kombat-3', 'VERIFIED_LIVE'],
      ['VELOCITY RUSH', 'https://velocity-rush-cg55.onrender.com/', 'https://github.com/shadow12145s/velocity-rush', 'VERIFIED_LIVE'],
      ['SNOW BROS', 'https://snow-bros-arcade-sg-y6ia.onrender.com/', null, 'VERIFIED_LIVE'],
      ['BRAWL ARENA', 'https://github.com/shadow12145s/brawl-arena-android/releases/download/v1.2.0/brawl_arena_release.apk', 'https://github.com/shadow12145s/brawl-arena-android', 'VERIFIED_LIVE'],
    ];
    for (const [title, url, repoUrl, status] of expected) {
      const g = res.data.all.find((x) => x.title === title);
      assert.ok(g, `Missing seeded game: ${title}`);
      assert.equal(g.urls.originalUrl, url);
      assert.equal(g.urls.repoUrl, repoUrl);
      assert.equal(g.availabilityStatus, status);
    }
    assert.equal(res.data.stats.repoCount, 4);

    // Play session works for verified live game
    const playLive = await client.request('POST', '/api/games/pixel-kombat-3/play', {
      json: { launchMode: 'EMBED' },
    });
    assert.equal(playLive.status, 201);
  });

  test('CSRF blocks mutating requests without token, Auth & RBAC enforced strictly', async () => {
    const anon = makeCookieClient(baseUrl);
    const noCsrf = await anon.request('POST', '/api/auth/login', {
      skipCsrf: true,
      json: { email: 'admin@test.gameverse', password: 'TestOwnerPassword!123' },
    });
    assert.equal(noCsrf.status, 403);

    // Register normal player
    const player = makeCookieClient(baseUrl);
    const reg = await player.request('POST', '/api/auth/register', {
      json: {
        email: 'player1@example.com',
        username: 'player_one',
        displayName: 'Player One',
        password: 'StrongPassword99!',
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'USER');

    // Normal player blocked from admin API
    const forbidden = await player.request('GET', '/api/admin/overview');
    assert.equal(forbidden.status, 403);

    // Duplicate registration rejected
    const dup = await player.request('POST', '/api/auth/register', {
      json: {
        email: 'player1@example.com',
        username: 'player_one2',
        displayName: 'Dup',
        password: 'StrongPassword99!',
      },
    });
    assert.equal(dup.status, 409);
  });

  test('Admin full flow: login, SSRF block logged, create game, upload ZIP, serve sandboxed, download, search, delete', async () => {
    const admin = makeCookieClient(baseUrl);
    const login = await admin.request('POST', '/api/auth/login', {
      json: { email: 'admin@test.gameverse', password: 'TestOwnerPassword!123' },
    });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.role, 'ADMIN');

    // SSRF attempt blocked & logged
    const ssrf = await admin.request('POST', '/api/admin/fetch-metadata', {
      json: { url: 'http://127.0.0.1:4000/api/health' },
    });
    assert.ok(ssrf.status === 400 || ssrf.status === 403);

    // Unconfigured manual game honestly returns 409 on play attempt
    const pendingGame = await admin.request('POST', '/api/admin/games', {
      json: {
        title: 'Pending Url Check',
        categoryId: 'cat_arcade',
        publishStatus: 'PUBLISHED',
        sourceType: 'MANUAL',
      },
    });
    assert.equal(pendingGame.status, 201);
    assert.equal(pendingGame.data.game.availabilityStatus, 'PENDING_URL');
    assert.equal(
      (await admin.request('POST', `/api/games/${pendingGame.data.game.slug}/play`, { json: { launchMode: 'EMBED' } })).status,
      409
    );
    await admin.request('DELETE', `/api/admin/games/${pendingGame.data.game.id}`);

    // Create game
    const created = await admin.request('POST', '/api/admin/games', {
      json: {
        title: 'Quantum Test Arcade',
        shortDescription: 'Automated QA test game package.',
        categoryId: 'cat_arcade',
        publishStatus: 'PUBLISHED',
        sourceType: 'ZIP',
        launchMode: 'BOTH',
      },
    });
    assert.equal(created.status, 201);
    const game = created.data.game;

    // Upload valid HTML5 ZIP via multipart form
    const zipBuf = buildZip([
      { name: 'index.html', data: '<!doctype html><title>Quantum Test</title><h1>Playable!</h1>' },
      { name: 'game.js', data: 'window.ready = true;' },
    ]);
    const fd = new FormData();
    fd.append('version', '1.0.0');
    fd.append('changelog', 'QA build');
    fd.append('package', new Blob([zipBuf], { type: 'application/zip' }), 'quantum.zip');

    const up = await admin.request('POST', `/api/admin/games/${game.id}/zip`, { body: fd });
    assert.equal(up.status, 201);
    assert.equal(up.data.detectedEntry, 'index.html');
    assert.equal(up.data.hostedEntryUrl, `/hosted/${game.slug}/1.0.0/index.html`);

    // Verify hosted static game serves with sandboxed CSP header
    const hostedRes = await admin.request('GET', up.data.hostedEntryUrl);
    assert.equal(hostedRes.status, 200);
    assert.ok(hostedRes.headers.get('content-security-policy')?.includes('sandbox'));
    assert.ok(hostedRes.data.includes('Playable!'));

    // Verify path traversal blocked on /hosted/
    const trav = await fetch(`${baseUrl}/hosted/${game.slug}/1.0.0/..%2f..%2ftest.sqlite`);
    assert.ok(trav.status === 400 || trav.status === 403 || trav.status === 404);

    // Verify play session increments counter
    const play = await admin.request('POST', `/api/games/${game.slug}/play`, { json: { launchMode: 'HOSTED' } });
    assert.equal(play.status, 201);
    assert.equal(play.data.playCount, 1);

    // Verify search & downloadable filter
    const search = await admin.request('GET', '/api/games?search=quantum&downloadable=true');
    assert.equal(search.status, 200);
    assert.equal(search.data.total, 1);

    // Verify favorite, rating, review, report
    assert.equal((await admin.request('POST', `/api/games/${game.slug}/favorite`)).data.favorited, true);
    assert.equal((await admin.request('POST', `/api/games/${game.slug}/rating`, { json: { score: 5 } })).data.averageRating, 5);
    assert.equal(
      (await admin.request('POST', `/api/games/${game.slug}/reviews`, {
        json: { title: 'Crisp build', body: 'Hosted package works cleanly!', rating: 5 },
      })).status,
      201
    );
    assert.equal(
      (await admin.request('POST', `/api/games/${game.slug}/report`, {
        json: { reason: 'Incorrect Metadata', details: 'QA automated test report entry.' },
      })).status,
      201
    );

    // Verify ZIP download endpoint
    const dlRes = await fetch(`${baseUrl}/api/games/${game.slug}/download`);
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get('content-type'), 'application/zip');

    // Verify audit logs captured SECURITY event from SSRF block
    const logs = await admin.request('GET', '/api/admin/logs?severity=SECURITY');
    assert.ok(logs.data.logs.some((l) => l.action === 'METADATA_FETCH_BLOCKED'));

    // Cleanup via delete endpoint
    const del = await admin.request('DELETE', `/api/admin/games/${game.id}`);
    assert.equal(del.status, 200);
    const afterDel = await admin.request('GET', `/api/games/${game.slug}`);
    assert.equal(afterDel.status, 404);
  });
});
