import { config } from '../config.js';
import { decodeHtmlEntities, cleanText } from '../security/sanitize.js';
import { safeFetch, assertSafePublicUrl, UrlValidationError } from '../security/urlGuard.js';

export interface FetchedGameMetadata {
  requestedUrl: string;
  finalUrl: string;
  websiteDomain: string;
  httpStatus: number;
  title: string | null;
  ogTitle: string | null;
  description: string | null;
  imageUrl: string | null;
  faviconUrl: string | null;
  siteName: string | null;
  robotsAllowed: boolean;
  robotsNote: string;
  iframePermitted: boolean | null;
  xFrameOptions: string | null;
  cspFrameAncestors: string | null;
  frameVerdict: string;
  warnings: string[];
  suggestedLaunchMode: 'BOTH' | 'EXTERNAL_ONLY' | 'AUTO_FALLBACK';
  httpsUsed: boolean;
  redirectChain: string[];
}

function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(tag)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    attrs[key] = decodeHtmlEntities(val.trim());
  }
  return attrs;
}

function resolveAbsoluteUrl(candidate: string | null | undefined, baseUrl: string): string | null {
  if (!candidate) return null;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:')) return null;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

export function extractHtmlMetadata(html: string, baseUrl: string) {
  const headMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  const scope = headMatch ? headMatch[1] : html.slice(0, 65536);

  const titleMatch = scope.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const htmlTitle = titleMatch ? cleanText(decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '')), 180) : null;

  const metaTags = scope.match(/<meta\b[^>]*>/gi) || [];
  const metaByKey = new Map<string, string>();
  for (const tag of metaTags) {
    const attrs = parseAttributes(tag);
    const key = (attrs.property || attrs.name || attrs['http-equiv'] || '').toLowerCase();
    const content = attrs.content || '';
    if (key && content && !metaByKey.has(key)) {
      metaByKey.set(key, cleanText(content, 500));
    }
  }

  let faviconRaw: string | null = null;
  const linkTags = scope.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    const attrs = parseAttributes(tag);
    const rel = (attrs.rel || '').toLowerCase();
    if (rel.includes('icon') && attrs.href) {
      faviconRaw = attrs.href;
      if (rel.includes('apple-touch-icon') || rel === 'icon') break;
    }
  }

  const ogTitle = metaByKey.get('og:title') || metaByKey.get('twitter:title') || null;
  const description =
    metaByKey.get('og:description') ||
    metaByKey.get('twitter:description') ||
    metaByKey.get('description') ||
    null;
  const imageRaw =
    metaByKey.get('og:image:secure_url') ||
    metaByKey.get('og:image') ||
    metaByKey.get('twitter:image:src') ||
    metaByKey.get('twitter:image') ||
    null;
  const siteName = metaByKey.get('og:site_name') || metaByKey.get('application-name') || null;

  const origin = new URL(baseUrl).origin;
  return {
    title: ogTitle || htmlTitle || null,
    htmlTitle,
    ogTitle,
    description,
    imageUrl: resolveAbsoluteUrl(imageRaw, baseUrl),
    faviconUrl: resolveAbsoluteUrl(faviconRaw, baseUrl) || `${origin}/favicon.ico`,
    siteName,
  };
}

export function evaluateFramePermission(headers: Headers, appOrigin: string): {
  iframePermitted: boolean;
  xFrameOptions: string | null;
  cspFrameAncestors: string | null;
  verdict: string;
} {
  const xfo = headers.get('x-frame-options')?.trim() || null;
  const csp = headers.get('content-security-policy')?.trim() || '';

  let frameAncestors: string | null = null;
  if (csp) {
    const directives = csp.split(';').map((d) => d.trim());
    for (const d of directives) {
      if (d.toLowerCase().startsWith('frame-ancestors')) {
        frameAncestors = d.slice('frame-ancestors'.length).trim() || "'none'";
        break;
      }
    }
  }

  // CSP frame-ancestors supersedes X-Frame-Options in modern browsers
  if (frameAncestors !== null) {
    const tokens = frameAncestors
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.includes('*')) {
      return {
        iframePermitted: true,
        xFrameOptions: xfo,
        cspFrameAncestors: frameAncestors,
        verdict: 'Allowed by CSP frame-ancestors *',
      };
    }
    if (tokens.includes("'none'") || (tokens.length === 1 && tokens[0] === "'self'")) {
      return {
        iframePermitted: false,
        xFrameOptions: xfo,
        cspFrameAncestors: frameAncestors,
        verdict: `Blocked by CSP frame-ancestors (${frameAncestors}). Use External Launch.`,
      };
    }
    const appOriginLower = appOrigin.toLowerCase().replace(/\/+$/, '');
    const appHost = (() => {
      try {
        return new URL(appOriginLower).host;
      } catch {
        return '';
      }
    })();
    const allowed = tokens.some((tok) => {
      const t = tok.replace(/\/+$/, '');
      if (t === appOriginLower || t === 'https:' || t === 'http:') return true;
      if (appHost && t.includes('*') && appHost.endsWith(t.replace(/^https?:\/\/\*/, ''))) return true;
      return false;
    });
    return {
      iframePermitted: allowed,
      xFrameOptions: xfo,
      cspFrameAncestors: frameAncestors,
      verdict: allowed
        ? `Permitted by CSP frame-ancestors (${frameAncestors}).`
        : `Restricted by CSP frame-ancestors (${frameAncestors}). Use External Launch.`,
    };
  }

  if (xfo) {
    const upper = xfo.toUpperCase();
    if (upper.includes('DENY') || upper.includes('SAMEORIGIN')) {
      return {
        iframePermitted: false,
        xFrameOptions: xfo,
        cspFrameAncestors: null,
        verdict: `Blocked by X-Frame-Options: ${xfo}. Use External Launch.`,
      };
    }
  }

  return {
    iframePermitted: true,
    xFrameOptions: xfo,
    cspFrameAncestors: null,
    verdict: 'No X-Frame-Options or frame-ancestors restriction detected (verify visually in player preview).',
  };
}

export function isAllowedByRobotsTxt(robotsBody: string, targetPath: string): boolean {
  const lines = robotsBody.split(/\r?\n/);
  let inMatchingAgent = false;
  let matchedSpecific = false;
  const rules: { allow: boolean; pattern: string }[] = [];

  for (const raw of lines) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;
    const sep = line.indexOf(':');
    if (sep <= 0) continue;
    const key = line.slice(0, sep).trim().toLowerCase();
    const val = line.slice(sep + 1).trim();

    if (key === 'user-agent') {
      const agent = val.toLowerCase();
      if (agent === 'gameverse-bot') {
        if (!matchedSpecific) rules.length = 0;
        matchedSpecific = true;
        inMatchingAgent = true;
      } else if (agent === '*' && !matchedSpecific) {
        inMatchingAgent = true;
      } else {
        inMatchingAgent = false;
      }
      continue;
    }

    if (inMatchingAgent && (key === 'disallow' || key === 'allow')) {
      if (val) {
        rules.push({ allow: key === 'allow', pattern: val });
      }
    }
  }

  let bestLen = -1;
  let decision = true;
  for (const r of rules) {
    if (targetPath.startsWith(r.pattern) && r.pattern.length >= bestLen) {
      bestLen = r.pattern.length;
      decision = r.allow;
    }
  }
  return decision;
}

export async function fetchGameMetadata(
  rawUrl: string,
  appOrigin = config.appOrigin
): Promise<FetchedGameMetadata> {
  const validated = await assertSafePublicUrl(rawUrl);
  const warnings: string[] = [];
  if (validated.protocol !== 'https:') {
    warnings.push('Target URL uses HTTP instead of HTTPS. HTTPS is strongly recommended for embedding and player security.');
  }

  // Respect robots.txt (best effort with short timeout)
  let robotsAllowed = true;
  let robotsNote = 'No blocking robots.txt rule found.';
  try {
    const robotsUrl = new URL('/robots.txt', validated.origin).toString();
    const robotsRes = await safeFetch(robotsUrl, {
      method: 'GET',
      accept: 'text/plain,*/*',
      maxBytes: 64 * 1024,
      timeoutMs: 3500,
      allowPartialBody: true,
    });
    if (robotsRes.status >= 200 && robotsRes.status < 300) {
      const txt = robotsRes.body.toString('utf8');
      robotsAllowed = isAllowedByRobotsTxt(txt, validated.pathname || '/');
      robotsNote = robotsAllowed
        ? 'robots.txt permits fetching this path.'
        : 'robots.txt disallows automated metadata fetching for this path; enter details manually.';
    } else {
      robotsNote = `robots.txt returned HTTP ${robotsRes.status}; proceeding politely.`;
    }
  } catch {
    robotsNote = 'robots.txt unreachable; proceeding politely.';
  }

  if (!robotsAllowed) {
    warnings.push(robotsNote);
    return {
      requestedUrl: rawUrl,
      finalUrl: validated.toString(),
      websiteDomain: validated.hostname,
      httpStatus: 0,
      title: null,
      ogTitle: null,
      description: null,
      imageUrl: null,
      faviconUrl: null,
      siteName: null,
      robotsAllowed: false,
      robotsNote,
      iframePermitted: null,
      xFrameOptions: null,
      cspFrameAncestors: null,
      frameVerdict: 'Skipped due to robots.txt disallow rule. Test framing manually or choose External Only.',
      warnings,
      suggestedLaunchMode: 'EXTERNAL_ONLY',
      httpsUsed: validated.protocol === 'https:',
      redirectChain: [],
    };
  }

  const res = await safeFetch(validated.toString(), {
    method: 'GET',
    maxBytes: config.limits.fetchMaxBytes,
    timeoutMs: config.limits.fetchTimeoutMs,
    allowPartialBody: true,
  });

  const finalParsed = new URL(res.finalUrl);
  const frameEval = evaluateFramePermission(res.headers, appOrigin);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  if (res.status >= 400) {
    warnings.push(`Remote server responded with HTTP ${res.status}. Metadata may be unavailable.`);
  }
  if (res.truncated) {
    warnings.push('Remote HTML exceeded 1 MB cap; parsed only the leading portion.');
  }

  let parsed = {
    title: null as string | null,
    ogTitle: null as string | null,
    description: null as string | null,
    imageUrl: null as string | null,
    faviconUrl: null as string | null,
    siteName: null as string | null,
  };

  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
    const html = res.body.toString('utf8');
    parsed = extractHtmlMetadata(html, res.finalUrl);
    if (!parsed.title) warnings.push('No HTML title or Open Graph title found. Enter the Game Name manually.');
    if (!parsed.imageUrl) warnings.push('No Open Graph / Twitter thumbnail found. Upload or paste a thumbnail manually.');
  } else {
    warnings.push(`Response Content-Type is "${contentType || 'unknown'}", not HTML. Enter metadata manually.`);
  }

  if (!frameEval.iframePermitted) {
    warnings.push(frameEval.verdict);
  }

  return {
    requestedUrl: rawUrl,
    finalUrl: res.finalUrl,
    websiteDomain: finalParsed.hostname,
    httpStatus: res.status,
    title: parsed.title,
    ogTitle: parsed.ogTitle,
    description: parsed.description,
    imageUrl: parsed.imageUrl,
    faviconUrl: parsed.faviconUrl,
    siteName: parsed.siteName,
    robotsAllowed: true,
    robotsNote,
    iframePermitted: frameEval.iframePermitted,
    xFrameOptions: frameEval.xFrameOptions,
    cspFrameAncestors: frameEval.cspFrameAncestors,
    frameVerdict: frameEval.verdict,
    warnings,
    suggestedLaunchMode: frameEval.iframePermitted ? 'AUTO_FALLBACK' : 'EXTERNAL_ONLY',
    httpsUsed: finalParsed.protocol === 'https:',
    redirectChain: res.redirectChain,
  };
}

export async function probeFrameHeaders(rawUrl: string, appOrigin = config.appOrigin) {
  let res;
  try {
    res = await safeFetch(rawUrl, {
      method: 'HEAD',
      timeoutMs: config.limits.fetchTimeoutMs,
    });
    if (res.status === 405 || res.status === 403 || res.status === 501) {
      res = await safeFetch(rawUrl, {
        method: 'GET',
        maxBytes: 32 * 1024,
        allowPartialBody: true,
        timeoutMs: config.limits.fetchTimeoutMs,
      });
    }
  } catch (err) {
    if (err instanceof UrlValidationError) throw err;
    throw new UrlValidationError('Unable to reach target URL for frame verification.', 502);
  }
  const frameEval = evaluateFramePermission(res.headers, appOrigin);
  return {
    finalUrl: res.finalUrl,
    httpStatus: res.status,
    ...frameEval,
  };
}
