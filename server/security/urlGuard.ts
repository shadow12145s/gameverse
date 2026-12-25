import dns from 'node:dns/promises';
import net from 'node:net';
import { config } from '../config.js';

export class UrlValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'UrlValidationError';
    this.statusCode = statusCode;
  }
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa', '.localdomain'];

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number.parseInt(p, 10);
    if (n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

function inCidr4(ipInt: number, base: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(base);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

function hexPairToIpv4(highHex: string, lowHex: string): string | null {
  if (!/^[0-9a-f]{1,4}$/i.test(highHex) || !/^[0-9a-f]{1,4}$/i.test(lowHex)) return null;
  const hi = Number.parseInt(highHex, 16);
  const lo = Number.parseInt(lowHex, 16);
  return `${(hi >>> 8) & 255}.${hi & 255}.${(lo >>> 8) & 255}.${lo & 255}`;
}

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  const family = net.isIP(ip);
  if (family === 4) {
    const n = ipv4ToInt(ip);
    if (n === null) return true;
    return (
      inCidr4(n, '0.0.0.0', 8) ||
      inCidr4(n, '10.0.0.0', 8) ||
      inCidr4(n, '100.64.0.0', 10) ||
      inCidr4(n, '127.0.0.0', 8) ||
      inCidr4(n, '169.254.0.0', 16) ||
      inCidr4(n, '172.16.0.0', 12) ||
      inCidr4(n, '192.0.0.0', 24) ||
      inCidr4(n, '192.0.2.0', 24) ||
      inCidr4(n, '192.168.0.0', 16) ||
      inCidr4(n, '198.18.0.0', 15) ||
      inCidr4(n, '198.51.100.0', 24) ||
      inCidr4(n, '203.0.113.0', 24) ||
      inCidr4(n, '224.0.0.0', 4) ||
      inCidr4(n, '240.0.0.0', 4)
    );
  }
  if (family === 6) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:d818:3912
    const v4MappedDotted = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (v4MappedDotted) {
      return isBlockedIp(v4MappedDotted[1]);
    }
    const v4MappedHex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (v4MappedHex) {
      const embedded = hexPairToIpv4(v4MappedHex[1], v4MappedHex[2]);
      return embedded ? isBlockedIp(embedded) : true;
    }
    if (ip.startsWith('::ffff:')) return true;
    // NAT64 well-known prefix 64:ff9b::/96 (used by DNS64 mobile/carrier networks):
    // validate the embedded IPv4 address instead of blindly rejecting public IPv4 hosts.
    const nat64Dotted = ip.match(/^64:ff9b::(\d+\.\d+\.\d+\.\d+)$/i);
    if (nat64Dotted) {
      return isBlockedIp(nat64Dotted[1]);
    }
    const nat64Hex = ip.match(/^64:ff9b::([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (nat64Hex) {
      const embedded = hexPairToIpv4(nat64Hex[1], nat64Hex[2]);
      return embedded ? isBlockedIp(embedded) : true;
    }
    // fc00::/7 (unique local)
    if (/^f[cd]/i.test(ip)) return true;
    // fe80::/10 (link-local)
    if (/^fe[89ab]/i.test(ip)) return true;
    // ff00::/8 (multicast)
    if (/^ff/i.test(ip)) return true;
    // Documentation / Teredo / 6to4 / non-extractable NAT64
    if (ip.startsWith('2001:db8:') || ip.startsWith('64:ff9b:') || ip.startsWith('2001:0:') || ip.startsWith('2002:')) {
      return true;
    }
    return false;
  }
  return true;
}

export function validateUrlSyntax(rawUrl: string): URL {
  if (typeof rawUrl !== 'string') {
    throw new UrlValidationError('URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new UrlValidationError('URL is empty or exceeds maximum length (2048 chars).');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UrlValidationError('Invalid URL format. Include https:// or http://.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new UrlValidationError(`Unsupported URL scheme "${parsed.protocol}". Only HTTPS and HTTP URLs are allowed.`);
  }
  if (parsed.username || parsed.password) {
    throw new UrlValidationError('URLs with embedded credentials are not allowed.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    throw new UrlValidationError('URL is missing a hostname.');
  }
  if (BLOCKED_HOSTNAMES.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new UrlValidationError('Local, internal, and loopback hostnames are blocked for security.');
  }
  if (net.isIP(host) && isBlockedIp(host)) {
    throw new UrlValidationError('Private, loopback, link-local, and reserved IP addresses are blocked.');
  }
  // Reject non-standard ports only? Keep common web ports open but warn?
  // Allow standard ports 80/443 or explicit non-dangerous ports (block common internal service ports)
  if (parsed.port) {
    const p = Number.parseInt(parsed.port, 10);
    const blockedPorts = new Set([22, 23, 25, 53, 110, 143, 389, 445, 3306, 5432, 6379, 9200, 11211, 27017]);
    if (!Number.isFinite(p) || p < 1 || p > 65535 || blockedPorts.has(p)) {
      throw new UrlValidationError(`Port ${parsed.port} is blocked for outbound requests.`);
    }
  }
  parsed.hash = '';
  return parsed;
}

export async function assertSafePublicUrl(
  rawUrl: string,
  resolver?: (hostname: string) => Promise<{ address: string }[]>
): Promise<URL> {
  const parsed = validateUrlSyntax(rawUrl);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isBlockedIp(host)) {
      throw new UrlValidationError('Target IP address is private or reserved.');
    }
    return parsed;
  }

  let records: { address: string }[];
  try {
    records = resolver
      ? await resolver(host)
      : await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new UrlValidationError(`Unable to resolve hostname "${host}".`, 502);
  }
  if (!records || records.length === 0) {
    throw new UrlValidationError(`Hostname "${host}" returned no DNS records.`, 502);
  }
  for (const r of records) {
    if (isBlockedIp(r.address)) {
      throw new UrlValidationError(
        `Hostname "${host}" resolves to a blocked private/reserved address.`,
        403
      );
    }
  }
  return parsed;
}

export interface SafeFetchResult {
  finalUrl: string;
  status: number;
  headers: Headers;
  body: Buffer;
  truncated: boolean;
  redirectChain: string[];
}

export async function readBodyWithLimit(response: Response, maxBytes: number): Promise<{ buffer: Buffer; truncated: boolean }> {
  const contentLen = response.headers.get('content-length');
  if (contentLen) {
    const declared = Number.parseInt(contentLen, 10);
    if (Number.isFinite(declared) && declared > maxBytes * 2) {
      // Allow aborting oversized streams early
      await response.body?.cancel().catch(() => {});
      throw new UrlValidationError(`Remote response exceeds maximum allowed size (${maxBytes} bytes).`, 413);
    }
  }
  if (!response.body) {
    return { buffer: Buffer.alloc(0), truncated: false };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        const remaining = maxBytes - total;
        if (remaining > 0) {
          chunks.push(value.subarray(0, remaining));
          total += remaining;
        }
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return { buffer: Buffer.concat(chunks), truncated };
}

export async function safeFetch(
  rawUrl: string,
  opts?: {
    method?: 'GET' | 'HEAD';
    accept?: string;
    maxBytes?: number;
    timeoutMs?: number;
    maxRedirects?: number;
    headers?: Record<string, string>;
    resolver?: (hostname: string) => Promise<{ address: string }[]>;
    allowPartialBody?: boolean;
  }
): Promise<SafeFetchResult> {
  const maxRedirects = opts?.maxRedirects ?? config.limits.maxRedirects;
  const maxBytes = opts?.maxBytes ?? config.limits.fetchMaxBytes;
  const timeoutMs = opts?.timeoutMs ?? config.limits.fetchTimeoutMs;
  const method = opts?.method ?? 'GET';
  const redirectChain: string[] = [];

  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validated = await assertSafePublicUrl(currentUrl, opts?.resolver);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(validated.toString(), {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'GAMEVERSE-Bot/2.0 (+metadata-fetcher; respects-robots)',
          Accept: opts?.accept || 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          ...(opts?.headers || {}),
        },
      });
    } catch (err) {
      clearTimeout(timer);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      throw new UrlValidationError(
        isTimeout
          ? `Request timed out after ${timeoutMs}ms while contacting ${validated.hostname}.`
          : `Failed to connect to ${validated.hostname}: ${err instanceof Error ? err.message : 'network error'}`,
        isTimeout ? 504 : 502
      );
    }

    if (response.status >= 300 && response.status < 400) {
      clearTimeout(timer);
      const loc = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!loc) {
        throw new UrlValidationError('Received redirect without a Location header.', 502);
      }
      if (hop === maxRedirects) {
        throw new UrlValidationError(`Too many redirects (exceeded ${maxRedirects}).`, 502);
      }
      redirectChain.push(validated.toString());
      currentUrl = new URL(loc, validated).toString();
      continue;
    }

    try {
      if (method === 'HEAD') {
        clearTimeout(timer);
        return {
          finalUrl: validated.toString(),
          status: response.status,
          headers: response.headers,
          body: Buffer.alloc(0),
          truncated: false,
          redirectChain,
        };
      }
      const { buffer, truncated } = await readBodyWithLimit(response, maxBytes);
      clearTimeout(timer);
      if (truncated && !opts?.allowPartialBody) {
        throw new UrlValidationError(`Remote response exceeded maximum allowed size (${maxBytes} bytes).`, 413);
      }
      return {
        finalUrl: validated.toString(),
        status: response.status,
        headers: response.headers,
        body: buffer,
        truncated,
        redirectChain,
      };
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  throw new UrlValidationError('Redirect validation aborted.', 502);
}
