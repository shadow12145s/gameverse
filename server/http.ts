import type { IncomingMessage, ServerResponse } from 'node:http';
import { config } from './config.js';

export class HttpError extends Error {
  statusCode: number;
  details?: unknown;
  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function sendJson(res: ServerResponse, statusCode: number, data: unknown) {
  const payload = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

export function sendError(res: ServerResponse, statusCode: number, message: string, details?: unknown) {
  sendJson(res, statusCode, {
    error: message,
    ...(details !== undefined ? { details } : {}),
  });
}

export async function readRawBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const contentLen = req.headers['content-length'];
  if (contentLen) {
    const declared = Number.parseInt(String(contentLen), 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpError(413, `Request body exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024 * 10) / 10} MB).`);
    }
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > maxBytes) {
      throw new HttpError(413, `Request body exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024 * 10) / 10} MB).`);
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

export async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const buf = await readRawBody(req, config.limits.maxJsonBodyBytes);
  if (buf.length === 0) return {} as T;
  try {
    return JSON.parse(buf.toString('utf8')) as T;
  } catch {
    throw new HttpError(400, 'Invalid JSON request body.');
  }
}

export interface MultipartFile {
  fieldName: string;
  filename: string;
  contentType: string;
  data: Buffer;
}

export interface MultipartForm {
  fields: Record<string, string>;
  files: MultipartFile[];
}

export async function readMultipartForm(req: IncomingMessage, maxBytes: number): Promise<MultipartForm> {
  const contentType = req.headers['content-type'] || '';
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!match) {
    throw new HttpError(400, 'Expected multipart/form-data upload with boundary.');
  }
  const boundaryStr = `--${match[1] || match[2]}`;
  const raw = await readRawBody(req, maxBytes);
  const boundaryBuf = Buffer.from(boundaryStr, 'utf8');
  const fields: Record<string, string> = {};
  const files: MultipartFile[] = [];

  let start = raw.indexOf(boundaryBuf);
  while (start !== -1) {
    start += boundaryBuf.length;
    // End boundary "--"
    if (raw[start] === 0x2d && raw[start + 1] === 0x2d) break;
    // Skip CRLF after boundary
    if (raw[start] === 0x0d && raw[start + 1] === 0x0a) start += 2;
    else if (raw[start] === 0x0a) start += 1;

    const next = raw.indexOf(boundaryBuf, start);
    if (next === -1) break;

    // Trim trailing CRLF before next boundary
    let partEnd = next;
    if (raw[partEnd - 2] === 0x0d && raw[partEnd - 1] === 0x0a) partEnd -= 2;
    else if (raw[partEnd - 1] === 0x0a) partEnd -= 1;

    const part = raw.subarray(start, partEnd);
    const headerSepIdx = part.indexOf(Buffer.from('\r\n\r\n'));
    const sepLen = headerSepIdx !== -1 ? 4 : 2;
    const actualSep = headerSepIdx !== -1 ? headerSepIdx : part.indexOf(Buffer.from('\n\n'));
    if (actualSep === -1) {
      start = next;
      continue;
    }

    const headerText = part.subarray(0, actualSep).toString('utf8');
    const body = part.subarray(actualSep + sepLen);
    const dispMatch = headerText.match(/content-disposition:\s*form-data;\s*([^\r\n]+)/i);
    if (dispMatch) {
      const disp = dispMatch[1];
      const nameMatch = disp.match(/name="([^"]+)"/i);
      const fileMatch = disp.match(/filename="([^"]*)"/i);
      const typeMatch = headerText.match(/content-type:\s*([^\r\n;]+)/i);
      const fieldName = nameMatch ? nameMatch[1] : '';
      if (fileMatch && fileMatch[1]) {
        files.push({
          fieldName,
          filename: fileMatch[1],
          contentType: (typeMatch ? typeMatch[1] : 'application/octet-stream').trim().toLowerCase(),
          data: Buffer.from(body),
        });
      } else if (fieldName) {
        fields[fieldName] = body.toString('utf8');
      }
    }
    start = next;
  }

  return { fields, files };
}

export function matchPath(pattern: string, pathname: string): Record<string, string> | null {
  const pParts = pattern.split('/').filter(Boolean);
  const uParts = pathname.split('/').filter(Boolean);
  if (pParts.length !== uParts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pParts.length; i++) {
    if (pParts[i].startsWith(':')) {
      try {
        params[pParts[i].slice(1)] = decodeURIComponent(uParts[i]);
      } catch {
        return null;
      }
    } else if (pParts[i] !== uParts[i]) {
      return null;
    }
  }
  return params;
}
