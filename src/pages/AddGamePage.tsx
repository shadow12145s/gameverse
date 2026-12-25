import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Link2,
  Upload,
  GitBranch,
  FilePlus2,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Globe,
  ShieldCheck,
  ImagePlus,
  Rocket,
  Loader2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatBytes } from '../lib/format';
import type { FetchedMetadata, Game, GameCategory, GamePlatform, LaunchMode } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { GameArt } from '../components/ui/GameArt';

type Tab = 'url' | 'zip' | 'github' | 'manual';

export function AddGamePage() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'ADMIN';

  const [tab, setTab] = useState<Tab>('url');
  const [categories, setCategories] = useState<GameCategory[]>([]);
  const [platforms, setPlatforms] = useState<GamePlatform[]>([]);

  // URL Fetch state
  const [fetchUrlInput, setFetchUrlInput] = useState('');
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [metaResult, setMetaResult] = useState<FetchedMetadata | null>(null);
  const [fetchError, setFetchError] = useState('');

  // Shared editable game fields
  const [title, setTitle] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [developerName, setDeveloperName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [gameType, setGameType] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [faviconUrl, setFaviconUrl] = useState('');
  const [gameUrl, setGameUrl] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [launchMode, setLaunchMode] = useState<LaunchMode>('AUTO_FALLBACK');
  const [controls, setControls] = useState('');
  const [tags, setTags] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['plat_desktop', 'plat_android', 'plat_ios', 'plat_tablet']);
  const [publishNow, setPublishNow] = useState(isAdmin);
  const [isFeatured, setIsFeatured] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingGame, setSavingGame] = useState(false);

  // ZIP Upload state
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [zipChangelog, setZipChangelog] = useState('Initial HTML5 ZIP upload.');
  const [zipResult, setZipResult] = useState<{
    hostedEntryUrl: string;
    detectedEntry: string;
    entryCount: number;
    extractedBytes: number;
    skippedFiles: string[];
    slug: string;
  } | null>(null);

  // GitHub Import state
  const [ghUrl, setGhUrl] = useState('');
  const [ghBranch, setGhBranch] = useState('main');
  const [ghBuildDir, setGhBuildDir] = useState('.');
  const [ghBuildCmd, setGhBuildCmd] = useState('');
  const [ghOutputDir, setGhOutputDir] = useState('.');
  const [ghResult, setGhResult] = useState<{
    status: string;
    buildLogs: string;
    errorMessage: string | null;
    hostedEntryUrl: string | null;
    slug: string;
  } | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ categories: GameCategory[] }>('/api/categories'),
      apiFetch<{ platforms: GamePlatform[] }>('/api/platforms'),
    ])
      .then(([c, p]) => {
        setCategories(c.categories);
        setPlatforms(p.platforms);
        if (c.categories.length > 0 && !categoryId) {
          setCategoryId(c.categories[0].id);
        }
      })
      .catch(() => {});
  }, [categoryId]);

  const handleFetchMetadata = async () => {
    if (!fetchUrlInput.trim()) return;
    setFetchingMeta(true);
    setFetchError('');
    setMetaResult(null);
    try {
      const data = await apiFetch<{ metadata: FetchedMetadata }>('/api/admin/fetch-metadata', {
        method: 'POST',
        json: { url: fetchUrlInput.trim() },
      });
      const m = data.metadata;
      setMetaResult(m);
      setGameUrl(m.finalUrl);
      if (m.title) setTitle(m.title);
      if (m.description) {
        setShortDescription(m.description.slice(0, 260));
        setDescription(m.description);
      }
      if (m.imageUrl) setThumbnailUrl(m.imageUrl);
      if (m.faviconUrl) setFaviconUrl(m.faviconUrl);
      if (m.siteName) setDeveloperName(m.siteName);
      setLaunchMode(m.suggestedLaunchMode);
      toast.success('Metadata retrieved! Review and edit below before publishing.');
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Unable to fetch URL metadata.');
    } finally {
      setFetchingMeta(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await apiFetch<{ url: string }>('/api/admin/upload-image', {
        method: 'POST',
        body: fd,
      });
      setThumbnailUrl(res.url);
      toast.success('Thumbnail uploaded!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Thumbnail upload failed.');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const createBaseGame = async (sourceType: 'URL' | 'ZIP' | 'GITHUB' | 'MANUAL'): Promise<Game> => {
    const payload = {
      title: title.trim() || 'Untitled Game',
      shortDescription: shortDescription.trim() || undefined,
      description: description.trim() || undefined,
      gameType: gameType.trim() || null,
      developerName: developerName.trim() || user?.displayName || 'Independent Studio',
      categoryId,
      sourceType,
      publishStatus: isAdmin && publishNow ? 'PUBLISHED' : 'DRAFT',
      launchMode,
      isFeatured: isAdmin && isFeatured,
      thumbnailUrl: thumbnailUrl.trim() || null,
      faviconUrl: faviconUrl.trim() || null,
      controls: controls.trim() || null,
      tags,
      version: version.trim() || '1.0.0',
      platformIds: selectedPlatforms,
      originalUrl: gameUrl.trim() || null,
      embedUrl: gameUrl.trim() || null,
      externalUrl: gameUrl.trim() || null,
      repoUrl: repoUrl.trim() || ghUrl.trim() || null,
      iframePermitted: metaResult ? metaResult.iframePermitted : null,
      xFrameOptions: metaResult ? metaResult.xFrameOptions : null,
      cspFrameAncestors: metaResult ? metaResult.cspFrameAncestors : null,
      robotsNote: metaResult ? metaResult.robotsNote : null,
      metadataSource: metaResult ? (metaResult as unknown as Record<string, unknown>) : null,
    };
    const res = await apiFetch<{ game: Game }>('/api/admin/games', { method: 'POST', json: payload });
    return res.game;
  };

  const handlePublishUrlOrManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Please enter a Game Name.');
      return;
    }
    setSavingGame(true);
    try {
      const game = await createBaseGame(tab === 'url' ? 'URL' : 'MANUAL');
      toast.success(
        game.publishStatus === 'PUBLISHED'
          ? `"${game.title}" published to GAMEVERSE!`
          : `"${game.title}" saved as Draft.`
      );
      navigate(`/games/${game.slug}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save game.');
    } finally {
      setSavingGame(false);
    }
  };

  const handleZipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !zipFile) {
      toast.error('Enter a Game Name and choose a .zip package.');
      return;
    }
    setSavingGame(true);
    setZipResult(null);
    try {
      const game = await createBaseGame('ZIP');
      const fd = new FormData();
      fd.append('package', zipFile);
      fd.append('version', version.trim() || '1.0.0');
      fd.append('changelog', zipChangelog);
      const res = await apiFetch<{
        hostedEntryUrl: string;
        detectedEntry: string;
        entryCount: number;
        extractedBytes: number;
        skippedFiles: string[];
      }>(`/api/admin/games/${game.id}/zip`, { method: 'POST', body: fd });
      setZipResult({ ...res, slug: game.slug });
      toast.success('ZIP verified, extracted safely, and hosted!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ZIP import failed.');
    } finally {
      setSavingGame(false);
    }
  };

  const handleGitHubSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !ghUrl.trim()) {
      toast.error('Enter a Game Name and public GitHub repository URL.');
      return;
    }
    setSavingGame(true);
    setGhResult(null);
    try {
      const game = await createBaseGame('GITHUB');
      const res = await apiFetch<{
        status: string;
        buildLogs: string;
        errorMessage: string | null;
        hostedEntryUrl: string | null;
      }>(`/api/admin/games/${game.id}/github`, {
        method: 'POST',
        json: {
          repoUrl: ghUrl.trim(),
          branch: ghBranch.trim() || 'main',
          buildDirectory: ghBuildDir.trim() || '.',
          buildCommand: ghBuildCmd.trim(),
          outputDirectory: ghOutputDir.trim() || '.',
          version: version.trim() || '1.0.0',
        },
      });
      setGhResult({ ...res, slug: game.slug });
      if (res.status === 'IMPORTED_STATIC') toast.success('Static GitHub game imported and ready!');
      else toast.info('Import saved — review build logs below.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'GitHub import failed.');
    } finally {
      setSavingGame(false);
    }
  };

  const previewGame = {
    slug: 'preview',
    title: title || 'Game Title Preview',
    thumbnailUrl: thumbnailUrl || null,
    bannerUrl: thumbnailUrl || null,
    gameType: gameType || null,
    category: categories.find((c) => c.id === categoryId) || { id: '', slug: '', name: 'Category', accentColor: '#22d3ee' },
  };

  const togglePlatform = (id: string) => {
    setSelectedPlatforms((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-400/10 px-3 py-1 font-mono text-[11px] font-semibold text-cyan-300">
          <Sparkles className="h-3.5 w-3.5" /> Publishing Studio
        </div>
        <h1 className="mt-3 font-display text-3xl font-bold text-white sm:text-4xl">Add Game to GAMEVERSE</h1>
        <p className="mt-1.5 text-sm text-gv-muted">
          Paste a game link to auto-fetch metadata and preview before publishing, upload a static HTML5 ZIP, or import a public GitHub repository.
        </p>
      </div>

      {/* Mode tabs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { id: 'url' as const, label: 'Add by URL', sub: 'Auto Metadata', icon: Link2 },
          { id: 'zip' as const, label: 'ZIP Upload', sub: 'Hosted HTML5', icon: Upload },
          { id: 'github' as const, label: 'GitHub Import', sub: 'Public Repo', icon: GitBranch },
          { id: 'manual' as const, label: 'Manual Entry', sub: 'Draft / Later', icon: FilePlus2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition-all ${
                active
                  ? 'border-cyan-400/60 bg-cyan-400/10 shadow-glow-cyan'
                  : 'border-gv-border bg-gv-surface hover:border-gv-border-strong'
              }`}
            >
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${active ? 'bg-cyan-400 text-slate-950' : 'bg-white/5 text-gv-muted'}`}>
                <Icon className="h-4 w-4" />
              </div>
              <div>
                <div className={`text-sm font-bold ${active ? 'text-white' : 'text-slate-200'}`}>{item.label}</div>
                <div className="text-[11px] text-gv-subtle">{item.sub}</div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left: Form */}
        <div className="space-y-6 lg:col-span-8">
          {/* Step 1: Fetch URL metadata */}
          {tab === 'url' && (
            <div className="gv-panel-elevated space-y-4 p-6">
              <h2 className="font-display text-lg font-bold text-white">1. Paste Browser Game URL</h2>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="url"
                  value={fetchUrlInput}
                  onChange={(e) => setFetchUrlInput(e.target.value)}
                  placeholder="https://example.com/your-browser-game"
                  className="gv-input flex-1"
                />
                <button
                  type="button"
                  onClick={handleFetchMetadata}
                  disabled={fetchingMeta || !fetchUrlInput.trim()}
                  className="gv-btn-primary shrink-0"
                >
                  {fetchingMeta ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
                  {fetchingMeta ? 'Fetching...' : 'Fetch Game Info'}
                </button>
              </div>
              <p className="text-[11px] text-gv-subtle">
                SSRF-guarded server fetch. Private IPs, localhost, and unsafe schemes are blocked. Respects robots.txt.
              </p>

              {fetchError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3.5 text-xs text-rose-200">
                  <strong className="block font-semibold">Fetch Blocked / Failed</strong>
                  {fetchError}
                  <span className="mt-1 block text-rose-100/80">You can still enter the details manually below.</span>
                </div>
              )}

              {metaResult && (
                <div className="space-y-3 rounded-xl border border-gv-border bg-slate-950/60 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      {metaResult.websiteDomain} (HTTP {metaResult.httpStatus || 'skipped'})
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] ${
                        metaResult.iframePermitted === false
                          ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                          : metaResult.iframePermitted === true
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {metaResult.iframePermitted === true
                        ? 'EMBED ALLOWED'
                        : metaResult.iframePermitted === false
                          ? 'EMBED BLOCKED'
                          : 'EMBED UNKNOWN'}
                    </span>
                  </div>
                  <p className="text-gv-muted">{metaResult.frameVerdict}</p>
                  <p className="text-gv-subtle">Robots: {metaResult.robotsNote}</p>
                  {metaResult.warnings.length > 0 && (
                    <ul className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
                      {metaResult.warnings.map((w, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ZIP Picker */}
          {tab === 'zip' && (
            <div className="gv-panel-elevated space-y-4 p-6">
              <h2 className="font-display text-lg font-bold text-white">1. Upload HTML5 Game Package (.zip)</h2>
              <input
                type="file"
                accept=".zip,application/zip"
                onChange={(e) => setZipFile(e.target.files?.[0] || null)}
                className="gv-input file:mr-4 file:rounded-lg file:border-0 file:bg-cyan-400/20 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-cyan-200"
              />
              {zipFile && (
                <p className="text-xs text-emerald-300">
                  Selected: <strong>{zipFile.name}</strong> ({formatBytes(zipFile.size)})
                </p>
              )}
              <div>
                <label className="gv-label">Version Changelog</label>
                <input value={zipChangelog} onChange={(e) => setZipChangelog(e.target.value)} className="gv-input" />
              </div>
              <p className="text-[11px] text-gv-subtle">
                Validated for ZIP magic bytes, compression-ratio bomb caps, symlink blocking, traversal rejection, and allowed static extensions. Must contain `index.html`.
              </p>
              {zipResult && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs text-emerald-100">
                  <p className="font-semibold">Package extracted &amp; hosted safely!</p>
                  <p className="mt-1">Entry: <code className="font-mono">{zipResult.detectedEntry}</code> • {zipResult.entryCount} files ({formatBytes(zipResult.extractedBytes)})</p>
                  <div className="mt-3 flex gap-2">
                    <Link to={`/play/${zipResult.slug}`} className="gv-btn-primary px-3 py-1.5 text-xs">Launch Hosted Game</Link>
                    <Link to={`/games/${zipResult.slug}`} className="gv-btn-secondary px-3 py-1.5 text-xs">View Details</Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* GitHub Form */}
          {tab === 'github' && (
            <div className="gv-panel-elevated space-y-4 p-6">
              <h2 className="font-display text-lg font-bold text-white">1. Public GitHub Repository Details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="gv-label">Repository URL</label>
                  <input
                    type="url"
                    value={ghUrl}
                    onChange={(e) => setGhUrl(e.target.value)}
                    placeholder="https://github.com/owner/html5-game"
                    className="gv-input"
                  />
                </div>
                <div>
                  <label className="gv-label">Branch</label>
                  <input value={ghBranch} onChange={(e) => setGhBranch(e.target.value)} className="gv-input" />
                </div>
                <div>
                  <label className="gv-label">Output Directory</label>
                  <input value={ghOutputDir} onChange={(e) => setGhOutputDir(e.target.value)} placeholder=". or dist" className="gv-input" />
                </div>
                <div>
                  <label className="gv-label">Build Directory</label>
                  <input value={ghBuildDir} onChange={(e) => setGhBuildDir(e.target.value)} className="gv-input" />
                </div>
                <div>
                  <label className="gv-label">Build Command (Optional)</label>
                  <input value={ghBuildCmd} onChange={(e) => setGhBuildCmd(e.target.value)} placeholder="Leave empty for static repos" className="gv-input" />
                </div>
              </div>
              <p className="text-[11px] text-gv-subtle">
                Static HTML5 repos import directly over HTTPS. Build commands are never executed on the main host — they route to the isolated Docker worker spec (`docker/Dockerfile.build-worker`).
              </p>
              {ghResult && (
                <div className="space-y-2 rounded-xl border border-gv-border bg-slate-950/70 p-4 text-xs">
                  <div className="font-semibold text-white">Status: <span className="font-mono text-cyan-300">{ghResult.status}</span></div>
                  {ghResult.errorMessage && <p className="text-amber-200">{ghResult.errorMessage}</p>}
                  <pre className="max-h-48 overflow-auto rounded-lg bg-black/60 p-3 font-mono text-[11px] text-slate-300">
                    {ghResult.buildLogs}
                  </pre>
                  <div className="flex gap-2 pt-1">
                    {ghResult.hostedEntryUrl && (
                      <Link to={`/play/${ghResult.slug}`} className="gv-btn-primary px-3 py-1.5 text-xs">Launch Game</Link>
                    )}
                    <Link to={`/games/${ghResult.slug}`} className="gv-btn-secondary px-3 py-1.5 text-xs">View Listing</Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 2: Shared Editable Details Form */}
          <form
            onSubmit={
              tab === 'zip' ? handleZipSubmit : tab === 'github' ? handleGitHubSubmit : handlePublishUrlOrManual
            }
            className="gv-panel-elevated space-y-5 p-6"
          >
            <h2 className="font-display text-lg font-bold text-white">
              {tab === 'manual' ? 'Game Details' : '2. Review & Edit Game Details'}
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="gv-label">Game Name *</label>
                <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Stellar Drift" className="gv-input" />
              </div>

              <div>
                <label className="gv-label">Category *</label>
                <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="gv-input">
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="gv-label">Developer / Studio</label>
                <input value={developerName} onChange={(e) => setDeveloperName(e.target.value)} placeholder="Studio name" className="gv-input" />
              </div>

              <div>
                <label className="gv-label">Game Sub-Type</label>
                <input value={gameType} onChange={(e) => setGameType(e.target.value)} placeholder="e.g. 3D Action, Car Racing" className="gv-input" />
              </div>

              <div>
                <label className="gv-label">Version</label>
                <input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="1.0.0" className="gv-input" />
              </div>

              {(tab === 'url' || tab === 'manual') && (
                <>
                  <div className="sm:col-span-2">
                    <label className="gv-label">Game URL {tab === 'url' ? '(HTTPS Recommended)' : '(Optional)'}</label>
                    <input
                      type="url"
                      value={gameUrl}
                      onChange={(e) => setGameUrl(e.target.value)}
                      placeholder="https://..."
                      className="gv-input"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="gv-label">GitHub Repository URL (Optional)</label>
                    <input
                      type="url"
                      value={repoUrl}
                      onChange={(e) => setRepoUrl(e.target.value)}
                      placeholder="https://github.com/owner/repo"
                      className="gv-input"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="gv-label">Launch Mode</label>
                <select value={launchMode} onChange={(e) => setLaunchMode(e.target.value as LaunchMode)} className="gv-input">
                  <option value="AUTO_FALLBACK">Automatic Fallback (Recommended)</option>
                  <option value="BOTH">Both (Embed + External)</option>
                  <option value="EMBED_ONLY">Embed Only</option>
                  <option value="EXTERNAL_ONLY">External Only</option>
                </select>
              </div>

              <div>
                <label className="gv-label">Tags (comma separated)</label>
                <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="arcade, 3d, multiplayer" className="gv-input" />
              </div>

              <div className="sm:col-span-2">
                <label className="gv-label">Short Description</label>
                <input value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} placeholder="One-line pitch shown on game cards..." className="gv-input" />
              </div>

              <div className="sm:col-span-2">
                <label className="gv-label">Full Description</label>
                <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Detailed overview of gameplay, features, and modes..." className="gv-input resize-none" />
              </div>

              <div className="sm:col-span-2">
                <label className="gv-label">Thumbnail Image URL or Upload</label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={thumbnailUrl}
                    onChange={(e) => setThumbnailUrl(e.target.value)}
                    placeholder="https://... or upload below"
                    className="gv-input flex-1"
                  />
                  <label className="gv-btn-secondary shrink-0 cursor-pointer text-xs">
                    {uploadingImage ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                    {uploadingImage ? 'Uploading...' : 'Upload Image'}
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={handleImageUpload} />
                  </label>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="gv-label">Controls</label>
                <input value={controls} onChange={(e) => setControls(e.target.value)} placeholder="WASD / Arrow keys to move, Space to jump, Touch supported..." className="gv-input" />
              </div>

              <div className="sm:col-span-2">
                <label className="gv-label">Supported Platforms</label>
                <div className="flex flex-wrap gap-2">
                  {platforms.map((p) => {
                    const checked = selectedPlatforms.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePlatform(p.id)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                          checked ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200' : 'border-gv-border bg-white/5 text-gv-muted'
                        }`}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {isAdmin ? (
              <div className="flex flex-wrap gap-6 border-t border-gv-border pt-4 text-sm">
                <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                  <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} className="h-4 w-4 rounded accent-cyan-400" />
                  Publish immediately to public library
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                  <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} className="h-4 w-4 rounded accent-violet-400" />
                  Feature on homepage
                </label>
              </div>
            ) : (
              <p className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-2.5 text-xs text-violet-200">
                Developer submissions are saved as Drafts until reviewed and published by the platform owner.
              </p>
            )}

            <button type="submit" disabled={savingGame} className="gv-btn-primary w-full py-3.5 text-sm">
              {savingGame ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
              {savingGame
                ? 'Processing...'
                : tab === 'zip'
                  ? 'Upload, Extract & Publish ZIP'
                  : tab === 'github'
                    ? 'Import Repository'
                    : isAdmin && publishNow
                      ? 'Publish Game'
                      : 'Save Draft'}
            </button>
          </form>
        </div>

        {/* Right: Live Preview Card */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="sticky top-24 space-y-4">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-gv-muted">Live Card Preview</h3>
            <div className="group gv-panel overflow-hidden">
              <div className="aspect-[16/10]">
                <GameArt game={previewGame} className="h-full w-full" />
              </div>
              <div className="p-4">
                <span className="rounded-md border border-gv-border bg-white/5 px-2 py-0.5 text-[11px] font-medium text-cyan-300">
                  {previewGame.category.name}
                </span>
                <h4 className="mt-2 font-display text-lg font-bold text-white">{previewGame.title}</h4>
                <p className="mt-1 line-clamp-2 text-xs text-gv-muted">
                  {shortDescription || description || 'Your game description preview appears here.'}
                </p>
                <div className="mt-3 flex items-center justify-between text-[11px] text-gv-subtle">
                  <span>{developerName || 'Studio'}</span>
                  <span className="font-mono">{launchMode}</span>
                </div>
              </div>
            </div>

            <div className="gv-panel space-y-2 p-4 text-xs text-gv-muted">
              <div className="flex items-center gap-2 font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-400" /> Security Guarantees
              </div>
              <p>Outbound metadata requests block private networks, loopback IPs, and unsafe schemes with strict size and timeout limits.</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
