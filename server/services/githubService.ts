import { config } from '../config.js';
import { safeFetch, UrlValidationError } from '../security/urlGuard.js';
import { sanitizeVersion } from '../security/sanitize.js';
import type { StorageAdapter } from '../storage/adapter.js';
import { extractGameZipToStorage, ZipValidationError } from './zipService.js';

export interface ParsedGitHubRepo {
  owner: string;
  repo: string;
  normalizedUrl: string;
}

export function parseGitHubRepoUrl(rawUrl: string): ParsedGitHubRepo {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new UrlValidationError('Invalid GitHub repository URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new UrlValidationError('Only https://github.com/<owner>/<repo> URLs are supported.');
  }
  if (parsed.hostname.toLowerCase() !== 'github.com') {
    throw new UrlValidationError('Repository host must be github.com.');
  }
  const parts = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/');
  if (parts.length < 2) {
    throw new UrlValidationError('URL must include both owner and repository name (e.g., https://github.com/owner/repo).');
  }
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');
  if (!/^[a-zA-Z0-9._-]+$/.test(owner) || !/^[a-zA-Z0-9._-]+$/.test(repo)) {
    throw new UrlValidationError('Invalid characters in GitHub owner or repository name.');
  }
  return {
    owner,
    repo,
    normalizedUrl: `https://github.com/${owner}/${repo}`,
  };
}

export interface GitHubImportResult {
  owner: string;
  repo: string;
  branch: string;
  status: 'IMPORTED_STATIC' | 'REQUIRES_ISOLATED_WORKER' | 'FAILED';
  buildLogs: string;
  errorMessage: string | null;
  detectedEntry: string | null;
  hostedVersion: string | null;
  hostedEntryUrl: string | null;
  storageKey: string | null;
  extractedBytes: number;
  entryCount: number;
}

export async function importGitHubRepo(opts: {
  repoUrl: string;
  branch?: string;
  buildDirectory?: string;
  buildCommand?: string;
  outputDirectory?: string;
  gameSlug: string;
  version?: string;
  storage: StorageAdapter;
}): Promise<GitHubImportResult> {
  const logs: string[] = [];
  const log = (msg: string) => {
    logs.push(`[${new Date().toISOString()}] ${msg}`);
  };

  const { owner, repo } = parseGitHubRepoUrl(opts.repoUrl);
  const requestedBranch = (opts.branch || 'main').trim().replace(/[^a-zA-Z0-9._/-]/g, '') || 'main';
  const buildDir = (opts.buildDirectory || '.').trim();
  const outputDir = (opts.outputDirectory || '.').trim();
  const buildCommand = (opts.buildCommand || '').trim();
  const version = sanitizeVersion(opts.version || '1.0.0');

  log(`Validating repository https://github.com/${owner}/${repo} (branch: ${requestedBranch})`);

  // Fetch repo metadata from public GitHub API
  const apiHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (config.githubToken) {
    apiHeaders.Authorization = `Bearer ${config.githubToken}`;
  }

  let repoBranch = requestedBranch;
  try {
    const metaRes = await safeFetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: apiHeaders,
      timeoutMs: 10000,
      maxBytes: 256 * 1024,
    });
    if (metaRes.status === 404) {
      log('ERROR: Repository not found or is private.');
      return {
        owner,
        repo,
        branch: requestedBranch,
        status: 'FAILED',
        buildLogs: logs.join('\n'),
        errorMessage: 'Public GitHub repository not found (404). Private repositories are not imported without isolated credentials.',
        detectedEntry: null,
        hostedVersion: null,
        hostedEntryUrl: null,
        storageKey: null,
        extractedBytes: 0,
        entryCount: 0,
      };
    }
    if (metaRes.status === 403 || metaRes.status === 429) {
      log(`ERROR: GitHub API rate limit or access denied (HTTP ${metaRes.status}).`);
      return {
        owner,
        repo,
        branch: requestedBranch,
        status: 'FAILED',
        buildLogs: logs.join('\n'),
        errorMessage: `GitHub API returned HTTP ${metaRes.status}. Configure GITHUB_TOKEN on the server for higher rate limits.`,
        detectedEntry: null,
        hostedVersion: null,
        hostedEntryUrl: null,
        storageKey: null,
        extractedBytes: 0,
        entryCount: 0,
      };
    }
    if (metaRes.status >= 200 && metaRes.status < 300) {
      const info = JSON.parse(metaRes.body.toString('utf8')) as {
        private?: boolean;
        default_branch?: string;
        size?: number;
      };
      if (info.private) {
        log('ERROR: Repository is private.');
        return {
          owner,
          repo,
          branch: requestedBranch,
          status: 'FAILED',
          buildLogs: logs.join('\n'),
          errorMessage: 'Private repositories are not supported.',
          detectedEntry: null,
          hostedVersion: null,
          hostedEntryUrl: null,
          storageKey: null,
          extractedBytes: 0,
          entryCount: 0,
        };
      }
      if (!opts.branch && info.default_branch) {
        repoBranch = info.default_branch;
      }
      log(`Repository verified public (default branch: ${info.default_branch || 'unknown'}, size: ${info.size ?? '?'} KB).`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'GitHub metadata lookup failed.';
    log(`ERROR: ${msg}`);
    return {
      owner,
      repo,
      branch: requestedBranch,
      status: 'FAILED',
      buildLogs: logs.join('\n'),
      errorMessage: msg,
      detectedEntry: null,
      hostedVersion: null,
      hostedEntryUrl: null,
      storageKey: null,
      extractedBytes: 0,
      entryCount: 0,
    };
  }

  // If a build command is explicitly requested, DO NOT run untrusted scripts on the main server!
  if (buildCommand) {
    log(`Build command requested: "${buildCommand}" in "${buildDir}" (output: "${outputDir}").`);
    if (!config.buildWorkerUrl) {
      log('SECURITY: Refusing to execute untrusted build commands on the primary application host.');
      log('Configure BUILD_WORKER_URL + Docker worker (see docker/Dockerfile.build-worker) to build bundled repos.');
      return {
        owner,
        repo,
        branch: repoBranch,
        status: 'REQUIRES_ISOLATED_WORKER',
        buildLogs: logs.join('\n'),
        errorMessage:
          'This repository specifies a build command. For security, untrusted commands are never executed on the main server. Deploy the isolated Docker build worker (docker/Dockerfile.build-worker) and set BUILD_WORKER_URL.',
        detectedEntry: null,
        hostedVersion: null,
        hostedEntryUrl: null,
        storageKey: null,
        extractedBytes: 0,
        entryCount: 0,
      };
    }
  }

  // Fetch public zipball via safeFetch (GitHub redirects to codeload.github.com — re-validated by urlGuard!)
  const zipUrl = `https://api.github.com/repos/${owner}/${repo}/zipball/${encodeURIComponent(repoBranch)}`;
  log(`Downloading source zipball from GitHub (${repoBranch})...`);

  let zipBuffer: Buffer;
  try {
    const zipRes = await safeFetch(zipUrl, {
      headers: apiHeaders,
      accept: 'application/zip,application/octet-stream,*/*',
      maxBytes: config.limits.maxZipUploadBytes,
      timeoutMs: 25000,
    });
    if (zipRes.status >= 400) {
      log(`ERROR: Failed to download zipball (HTTP ${zipRes.status}).`);
      return {
        owner,
        repo,
        branch: repoBranch,
        status: 'FAILED',
        buildLogs: logs.join('\n'),
        errorMessage: `GitHub returned HTTP ${zipRes.status} when downloading branch "${repoBranch}".`,
        detectedEntry: null,
        hostedVersion: null,
        hostedEntryUrl: null,
        storageKey: null,
        extractedBytes: 0,
        entryCount: 0,
      };
    }
    zipBuffer = zipRes.body;
    log(`Downloaded ${zipBuffer.byteLength} bytes. Inspecting and extracting through hardened archive guard...`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Zipball download failed.';
    log(`ERROR: ${msg}`);
    return {
      owner,
      repo,
      branch: repoBranch,
      status: 'FAILED',
      buildLogs: logs.join('\n'),
      errorMessage: msg,
      detectedEntry: null,
      hostedVersion: null,
      hostedEntryUrl: null,
      storageKey: null,
      extractedBytes: 0,
      entryCount: 0,
    };
  }

  const storagePrefix = `games/${opts.gameSlug}/${version}`;
  try {
    const extracted = await extractGameZipToStorage(zipBuffer, opts.storage, storagePrefix, {
      stripTopFolder: true,
      subDirectory: outputDir,
      requireIndexHtml: false,
    });
    log(`Extracted ${extracted.entryCount} allowed static files (${extracted.extractedBytes} bytes).`);
    if (extracted.skippedFiles.length > 0) {
      log(`Skipped ${extracted.skippedFiles.length} non-static/disallowed files.`);
    }

    if (!extracted.detectedEntry) {
      if (extracted.hasPackageJson || extracted.hasBuildScript) {
        log('No index.html found in output directory, and package.json/build script detected.');
        log('SECURITY: Build step requires isolated Docker build worker (docker/Dockerfile.build-worker).');
        return {
          owner,
          repo,
          branch: repoBranch,
          status: 'REQUIRES_ISOLATED_WORKER',
          buildLogs: logs.join('\n'),
          errorMessage:
            'No pre-built index.html found. This JavaScript project requires an isolated build worker to install dependencies and compile safely.',
          detectedEntry: null,
          hostedVersion: null,
          hostedEntryUrl: null,
          storageKey: storagePrefix,
          extractedBytes: extracted.extractedBytes,
          entryCount: extracted.entryCount,
        };
      }
      await opts.storage.deletePrefix(storagePrefix);
      log('ERROR: No index.html found and no recognized build configuration.');
      return {
        owner,
        repo,
        branch: repoBranch,
        status: 'FAILED',
        buildLogs: logs.join('\n'),
        errorMessage: `No index.html entry file found in "${outputDir}". Verify output directory or provide a pre-built static branch.`,
        detectedEntry: null,
        hostedVersion: null,
        hostedEntryUrl: null,
        storageKey: null,
        extractedBytes: 0,
        entryCount: 0,
      };
    }

    const hostedEntryUrl = `/hosted/${opts.gameSlug}/${version}/${extracted.detectedEntry}`;
    log(`SUCCESS: Static HTML5 build ready at ${hostedEntryUrl}`);
    return {
      owner,
      repo,
      branch: repoBranch,
      status: 'IMPORTED_STATIC',
      buildLogs: logs.join('\n'),
      errorMessage: null,
      detectedEntry: extracted.detectedEntry,
      hostedVersion: version,
      hostedEntryUrl,
      storageKey: storagePrefix,
      extractedBytes: extracted.extractedBytes,
      entryCount: extracted.entryCount,
    };
  } catch (err) {
    await opts.storage.deletePrefix(storagePrefix).catch(() => {});
    const msg =
      err instanceof ZipValidationError || err instanceof UrlValidationError
        ? err.message
        : 'Archive validation failed.';
    log(`ERROR: ${msg}`);
    return {
      owner,
      repo,
      branch: repoBranch,
      status: 'FAILED',
      buildLogs: logs.join('\n'),
      errorMessage: msg,
      detectedEntry: null,
      hostedVersion: null,
      hostedEntryUrl: null,
      storageKey: null,
      extractedBytes: 0,
      entryCount: 0,
    };
  }
}
