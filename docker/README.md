# Isolated Build Worker Architecture

GAMEVERSE v2.0 strictly separates untrusted build execution from the primary API/web server:

1. **Static HTML/JS GitHub Repositories (Active in Single-Host Mode)**
   - The main server downloads the public repository zipball over HTTPS from `api.github.com`.
   - It extracts files through the same hardened `zipService` engine (path traversal blocking, ZIP bomb ratio/size limits, symlink rejection, extension allowlist).
   - If `index.html` is detected in the repository root or configured `outputDirectory`, the game is hosted directly under `/hosted/:slug/:version/` with a sandboxed CSP header.

2. **Bundled Repositories Requiring `npm install` / Build Commands**
   - When a repository requires a build step (e.g., Vite, Webpack, Phaser, Godot Web, Unity), the server **refuses** to run `npm install` or `buildCommand` on the main application host.
   - Instead, the import record is persisted with status `REQUIRES_ISOLATED_WORKER` and full diagnostic logs.
   - In production, configure `BUILD_WORKER_URL` and `BUILD_WORKER_TOKEN` pointing to a separate ephemeral runner (Docker/Firecracker/Cloud Run Job) built from `Dockerfile.build-worker` with:
     - `--read-only` root filesystem
     - `--memory="1g" --cpus="1.0" --pids-limit="128"`
     - `--ignore-scripts` during install (unless explicitly allowlisted)
     - zero access to database credentials, `SESSION_SECRET`, or cloud storage write keys
     - post-build upload of only the sanitized `outputDirectory` static bundle
