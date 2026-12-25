import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

export interface StorageAdapter {
  readonly driver: 'local' | 's3';
  putObject(storageKey: string, data: Buffer): Promise<void>;
  getObjectPath(storageKey: string): string | null;
  readObject(storageKey: string): Promise<Buffer | null>;
  deletePrefix(prefix: string): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
}

function normalizeKey(rawKey: string): string {
  const cleaned = rawKey.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0')) {
    throw new Error('Invalid storage key.');
  }
  const parts = cleaned.split('/');
  for (const p of parts) {
    if (!p || p === '.' || p === '..') {
      throw new Error('Path traversal rejected in storage key.');
    }
  }
  return parts.join('/');
}

export class LocalStorageAdapter implements StorageAdapter {
  readonly driver = 'local' as const;
  private readonly root: string;

  constructor(rootDir: string) {
    this.root = path.resolve(rootDir);
    fs.mkdirSync(this.root, { recursive: true });
  }

  private resolveSafe(storageKey: string): string {
    const safeKey = normalizeKey(storageKey);
    const full = path.resolve(this.root, safeKey);
    const rel = path.relative(this.root, full);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error('Resolved storage path escapes storage root.');
    }
    return full;
  }

  async putObject(storageKey: string, data: Buffer): Promise<void> {
    const full = this.resolveSafe(storageKey);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, data);
  }

  getObjectPath(storageKey: string): string | null {
    try {
      const full = this.resolveSafe(storageKey);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        return full;
      }
      return null;
    } catch {
      return null;
    }
  }

  async readObject(storageKey: string): Promise<Buffer | null> {
    const p = this.getObjectPath(storageKey);
    if (!p) return null;
    return fs.readFileSync(p);
  }

  async deletePrefix(prefix: string): Promise<void> {
    const full = this.resolveSafe(prefix);
    if (fs.existsSync(full)) {
      fs.rmSync(full, { recursive: true, force: true });
    }
  }

  async exists(storageKey: string): Promise<boolean> {
    return this.getObjectPath(storageKey) !== null;
  }
}

export function createStorageAdapter(): StorageAdapter {
  if (config.storageDriver === 's3') {
    if (!config.s3.endpoint || !config.s3.bucket || !config.s3.accessKeyId || !config.s3.secretAccessKey) {
      console.warn(
        '[STORAGE] STORAGE_DRIVER=s3 configured without complete S3/R2 credentials; falling back to isolated local storage.'
      );
      return new LocalStorageAdapter(config.storageRoot);
    }
    console.warn(
      '[STORAGE] S3/R2 adapter requires @aws-sdk/client-s3 in cloud deployments; using isolated local storage on this host.'
    );
  }
  return new LocalStorageAdapter(config.storageRoot);
}

export const storage: StorageAdapter = createStorageAdapter();
