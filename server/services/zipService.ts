import zlib from 'node:zlib';
import path from 'node:path';
import { config } from '../config.js';
import type { StorageAdapter } from '../storage/adapter.js';

export class ZipValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'ZipValidationError';
    this.statusCode = statusCode;
  }
}

export interface ZipEntryInfo {
  path: string;
  compressedSize: number;
  uncompressedSize: number;
  method: number;
  localHeaderOffset: number;
}

export interface ExtractedGameBundle {
  detectedEntry: string | null;
  entryCount: number;
  extractedBytes: number;
  skippedFiles: string[];
  hasPackageJson: boolean;
  hasBuildScript: boolean;
  files: string[];
}

const ALLOWED_EXTENSIONS = new Set([
  '.html', '.htm', '.css', '.js', '.mjs', '.cjs', '.json', '.wasm', '.map',
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.ico', '.avif', '.bmp',
  '.mp3', '.ogg', '.wav', '.m4a', '.aac', '.flac', '.webm', '.mp4',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.txt', '.md', '.xml', '.csv', '.glsl', '.vert', '.frag', '.shader',
  '.glb', '.gltf', '.obj', '.mtl', '.fbx', '.dae', '.bin', '.data', '.mem',
  '.pck', '.unityweb', '.symbols', '.br', '.atlas', '.fnt', '.tmx', '.tsx', '.plist',
  '.webmanifest',
]);

const BLOCKED_FILENAMES = new Set([
  '.env', '.env.local', '.htaccess', '.htpasswd', 'web.config', '.DS_Store',
]);

function normalizeEntryPath(rawName: string): string {
  const unified = rawName.replace(/\\/g, '/');
  if (!unified || unified.includes('\0')) {
    throw new ZipValidationError('Archive contains an invalid filename with null bytes.');
  }
  if (unified.startsWith('/') || /^[a-zA-Z]:/.test(unified)) {
    throw new ZipValidationError(`Archive contains an unsafe absolute path: "${unified}".`);
  }
  const parts = unified.split('/');
  for (const part of parts) {
    if (part === '..') {
      throw new ZipValidationError(`Archive contains a path traversal entry: "${unified}".`);
    }
  }
  const normalized = path.posix.normalize(unified).replace(/^\.\//, '');
  if (normalized.startsWith('..') || normalized.startsWith('/')) {
    throw new ZipValidationError(`Archive entry escapes target directory: "${unified}".`);
  }
  return normalized;
}

function findEocdOffset(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      return i;
    }
  }
  throw new ZipValidationError('Invalid ZIP archive: End of Central Directory record not found.');
}

export function inspectZipEntries(
  buf: Buffer,
  opts?: { maxEntries?: number; maxExtractedBytes?: number; maxCompressionRatio?: number }
): ZipEntryInfo[] {
  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new ZipValidationError('Uploaded file is empty or not a valid ZIP archive.');
  }
  const maxEntries = opts?.maxEntries ?? config.limits.maxZipEntries;
  const maxExtractedBytes = opts?.maxExtractedBytes ?? config.limits.maxZipExtractedBytes;
  const maxRatio = opts?.maxCompressionRatio ?? config.limits.maxZipCompressionRatio;

  const eocdOffset = findEocdOffset(buf);
  const diskNum = buf.readUInt16LE(eocdOffset + 4);
  const cdDisk = buf.readUInt16LE(eocdOffset + 6);
  if (diskNum !== 0 || cdDisk !== 0) {
    throw new ZipValidationError('Multi-disk ZIP archives are not supported.');
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    throw new ZipValidationError('ZIP64 archives are not supported for browser package uploads.');
  }
  if (totalEntries > maxEntries) {
    throw new ZipValidationError(`Archive contains too many entries (${totalEntries} > limit ${maxEntries}).`, 413);
  }
  if (cdOffset + cdSize > buf.length) {
    throw new ZipValidationError('Corrupted ZIP archive: Central Directory exceeds file bounds.');
  }

  const entries: ZipEntryInfo[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new ZipValidationError('Corrupted ZIP archive: Invalid Central Directory entry signature.');
    }
    const flags = buf.readUInt16LE(cursor + 8);
    const method = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const externalAttr = buf.readUInt32LE(cursor + 38);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const recordEnd = cursor + 46 + nameLen + extraLen + commentLen;
    if (recordEnd > buf.length) {
      throw new ZipValidationError('Corrupted ZIP archive: Entry metadata truncated.');
    }

    if ((flags & 0x01) !== 0) {
      throw new ZipValidationError('Encrypted ZIP archives are not allowed.');
    }

    const rawName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor = recordEnd;

    // Reject symlinks (Unix S_IFLNK = 0o120000)
    const unixMode = (externalAttr >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      throw new ZipValidationError(`Archive contains a forbidden symbolic link: "${rawName}".`);
    }

    // Skip directories
    if (rawName.endsWith('/') || rawName.endsWith('\\')) continue;

    const cleanPath = normalizeEntryPath(rawName);
    if (!cleanPath || cleanPath === '.' || cleanPath.startsWith('__MACOSX/')) continue;

    if (method !== 0 && method !== 8) {
      throw new ZipValidationError(`Unsupported ZIP compression method (${method}) for "${cleanPath}".`);
    }

    if (uncompressedSize > 64 * 1024) {
      const ratio = uncompressedSize / Math.max(1, compressedSize);
      if (ratio > maxRatio) {
        throw new ZipValidationError(
          `Suspicious compression ratio (${Math.round(ratio)}:1) detected in "${cleanPath}". Rejected as potential ZIP bomb.`,
          413
        );
      }
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > maxExtractedBytes) {
      throw new ZipValidationError(
        `Extracted archive exceeds maximum allowed size (${Math.round(maxExtractedBytes / 1024 / 1024)} MB).`,
        413
      );
    }

    entries.push({
      path: cleanPath,
      compressedSize,
      uncompressedSize,
      method,
      localHeaderOffset,
    });
  }

  return entries;
}

function extractEntryBytes(buf: Buffer, entry: ZipEntryInfo, maxRemainingBytes: number): Buffer {
  const lh = entry.localHeaderOffset;
  if (lh + 30 > buf.length || buf.readUInt32LE(lh) !== 0x04034b50) {
    throw new ZipValidationError(`Corrupted ZIP archive: Invalid local header for "${entry.path}".`);
  }
  const nameLen = buf.readUInt16LE(lh + 26);
  const extraLen = buf.readUInt16LE(lh + 28);
  const dataStart = lh + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buf.length) {
    throw new ZipValidationError(`Corrupted ZIP archive: Data truncated for "${entry.path}".`);
  }
  const compSlice = buf.subarray(dataStart, dataEnd);
  const cap = Math.min(maxRemainingBytes, Math.max(entry.uncompressedSize + 1024, 1024));

  if (entry.method === 0) {
    if (compSlice.length > maxRemainingBytes) {
      throw new ZipValidationError('Extracted size exceeded safety limit during extraction.', 413);
    }
    return Buffer.from(compSlice);
  }

  try {
    return zlib.inflateRawSync(compSlice, { maxOutputLength: cap });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('buffer length') || msg.includes('maxOutputLength')) {
      throw new ZipValidationError(`Decompression bomb protection triggered on "${entry.path}".`, 413);
    }
    throw new ZipValidationError(`Failed to decompress "${entry.path}". Archive may be corrupted.`);
  }
}

export async function extractGameZipToStorage(
  zipBuffer: Buffer,
  storage: StorageAdapter,
  storagePrefix: string,
  opts?: {
    stripTopFolder?: boolean;
    subDirectory?: string;
    requireIndexHtml?: boolean;
    maxEntries?: number;
    maxExtractedBytes?: number;
  }
): Promise<ExtractedGameBundle> {
  const maxExtracted = opts?.maxExtractedBytes ?? config.limits.maxZipExtractedBytes;
  const entries = inspectZipEntries(zipBuffer, {
    maxEntries: opts?.maxEntries,
    maxExtractedBytes: maxExtracted,
  });

  if (entries.length === 0) {
    throw new ZipValidationError('Archive contains no extractable files.');
  }

  // Optional single wrapper folder stripping (used for GitHub zipballs)
  let commonPrefix = '';
  if (opts?.stripTopFolder) {
    const topFolders = new Set(entries.map((e) => e.path.split('/')[0]));
    if (topFolders.size === 1) {
      const only = [...topFolders][0];
      if (entries.every((e) => e.path.startsWith(`${only}/`))) {
        commonPrefix = `${only}/`;
      }
    }
  }

  const subDir = (opts?.subDirectory || '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/^\.$/, '');
  if (subDir.includes('..')) {
    throw new ZipValidationError('Invalid output directory.');
  }

  let extractedBytes = 0;
  let hasPackageJson = false;
  let hasBuildScript = false;
  const savedFiles: string[] = [];
  const skippedFiles: string[] = [];

  for (const entry of entries) {
    let relPath = commonPrefix && entry.path.startsWith(commonPrefix)
      ? entry.path.slice(commonPrefix.length)
      : entry.path;
    if (!relPath) continue;

    // Inspect root package.json for GitHub build detection even if we don't serve it
    if (relPath === 'package.json' || (subDir && relPath === `${subDir}/package.json`)) {
      hasPackageJson = true;
      try {
        const pkgBuf = extractEntryBytes(zipBuffer, entry, Math.min(256 * 1024, maxExtracted - extractedBytes));
        const pkg = JSON.parse(pkgBuf.toString('utf8')) as { scripts?: Record<string, string> };
        if (pkg?.scripts && (pkg.scripts.build || pkg.scripts.compile || pkg.scripts['build:web'])) {
          hasBuildScript = true;
        }
      } catch {
        // Ignore malformed package.json
      }
    }

    if (subDir) {
      if (!relPath.startsWith(`${subDir}/`)) continue;
      relPath = relPath.slice(subDir.length + 1);
      if (!relPath) continue;
    }

    const baseName = path.posix.basename(relPath);
    if (BLOCKED_FILENAMES.has(baseName) || baseName.startsWith('.env.')) {
      skippedFiles.push(relPath);
      continue;
    }
    const ext = path.posix.extname(baseName).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      skippedFiles.push(relPath);
      continue;
    }

    const remaining = maxExtracted - extractedBytes;
    if (remaining <= 0) {
      throw new ZipValidationError('Extracted archive exceeded total storage quota.', 413);
    }
    const fileData = extractEntryBytes(zipBuffer, entry, remaining);
    extractedBytes += fileData.byteLength;

    await storage.putObject(`${storagePrefix}/${relPath}`, fileData);
    savedFiles.push(relPath);
  }

  // Detect entry HTML (prefer root index.html, then shallowest index.html)
  const htmlCandidates = savedFiles
    .filter((f) => {
      const b = path.posix.basename(f).toLowerCase();
      return b === 'index.html' || b === 'index.htm';
    })
    .sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length);

  const detectedEntry = htmlCandidates[0] || null;
  if (opts?.requireIndexHtml && !detectedEntry) {
    throw new ZipValidationError(
      'No index.html entry file found in the archive. Ensure your static HTML5 game build includes index.html.'
    );
  }

  return {
    detectedEntry,
    entryCount: savedFiles.length,
    extractedBytes,
    skippedFiles: skippedFiles.slice(0, 50),
    hasPackageJson,
    hasBuildScript,
    files: savedFiles.slice(0, 200),
  };
}
