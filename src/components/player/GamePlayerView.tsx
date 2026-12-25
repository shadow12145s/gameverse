import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ExternalLink,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldAlert,
  Clock,
  CheckCircle2,
  Settings2,
} from 'lucide-react';
import type { Game } from '../../types';
import { apiFetch } from '../../lib/api';
import { hasConfiguredPlayUrl } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { AvailabilityBadge } from '../ui/StatusBadge';

export function GamePlayerView({ game }: { game: Game }) {
  const { user } = useAuth();
  const toast = useToast();
  const containerRef = useRef<HTMLDivElement>(null);

  const hostedUrl = game.urls.hostedEntryUrl;
  const embedTarget = hostedUrl || game.urls.embedUrl || game.urls.originalUrl;
  const externalTarget = game.urls.externalUrl || game.urls.originalUrl;
  const configured = hasConfiguredPlayUrl(game);

  const iframeAllowedByHeader = hostedUrl ? true : game.urls.iframePermitted !== false;
  const canEmbed =
    configured &&
    Boolean(embedTarget) &&
    game.launchMode !== 'EXTERNAL_ONLY' &&
    (game.launchMode === 'EMBED_ONLY' || game.launchMode === 'BOTH' || iframeAllowedByHeader);

  const [activeMode, setActiveMode] = useState<'EMBED' | 'EXTERNAL'>(
    canEmbed ? 'EMBED' : 'EXTERNAL'
  );
  const [iframeKey, setIframeKey] = useState(0);
  const [loadingFrame, setLoadingFrame] = useState(true);
  const [frameTimedOut, setFrameTimedOut] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [checkingFrame, setCheckingFrame] = useState(false);

  useEffect(() => {
    setActiveMode(canEmbed ? 'EMBED' : 'EXTERNAL');
  }, [canEmbed, game.id]);

  useEffect(() => {
    if (activeMode !== 'EMBED' || !configured || !embedTarget) return;
    setLoadingFrame(true);
    setFrameTimedOut(false);
    const t = window.setTimeout(() => {
      setFrameTimedOut(true);
    }, 9000);
    return () => window.clearTimeout(t);
  }, [activeMode, iframeKey, configured, embedTarget]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Track play session once when launched in embed mode
  const recordedRef = useRef(false);
  useEffect(() => {
    if (!configured || activeMode !== 'EMBED' || recordedRef.current) return;
    recordedRef.current = true;
    void apiFetch(`/api/games/${game.slug}/play`, {
      method: 'POST',
      json: { launchMode: hostedUrl ? 'HOSTED' : 'EMBED' },
    }).catch(() => {});
  }, [activeMode, configured, game.slug, hostedUrl]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      toast.info('Fullscreen is not available in this browser context.');
    }
  };

  const handleExternalLaunch = () => {
    if (!externalTarget) return;
    void apiFetch(`/api/games/${game.slug}/play`, {
      method: 'POST',
      json: { launchMode: 'EXTERNAL' },
    }).catch(() => {});
    window.open(externalTarget, '_blank', 'noopener,noreferrer');
  };

  const handleRecheckFrame = async () => {
    setCheckingFrame(true);
    try {
      const res = await apiFetch<{ verdict: string; iframePermitted: boolean }>(
        `/api/games/${game.slug}/check-frame`,
        { method: 'POST' }
      );
      toast.info(res.verdict);
      if (!res.iframePermitted) setActiveMode('EXTERNAL');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Frame verification failed.');
    } finally {
      setCheckingFrame(false);
    }
  };

  if (!configured) {
    return (
      <div className="gv-panel-elevated mx-auto max-w-2xl p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/35 bg-amber-500/15 text-amber-300">
          <Clock className="h-7 w-7" />
        </div>
        <AvailabilityBadge status={game.availabilityStatus} />
        <h2 className="mt-4 font-display text-2xl font-bold text-white">{game.title} Is Not Linked Yet</h2>
        <p className="mt-3 text-sm leading-relaxed text-gv-muted">
          This listing is intentionally kept offline until the platform owner configures and verifies a real game URL,
          ZIP HTML5 package, or GitHub build. GAMEVERSE never simulates fake gameplay.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to={`/games/${game.slug}`} className="gv-btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            Back to Details
          </Link>
          {user?.role === 'ADMIN' && (
            <Link to={`/admin?edit=${game.id}`} className="gv-btn-primary">
              <Settings2 className="h-4 w-4" />
              Configure URL in Admin
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="space-y-4">
      {/* Toolbar */}
      <div className="gv-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <Link to={`/games/${game.slug}`} className="gv-btn-ghost px-2.5 py-1.5 text-xs">
            <ArrowLeft className="h-4 w-4" />
            Details
          </Link>
          <div className="h-5 w-px bg-gv-border" />
          <div>
            <h1 className="font-display text-base font-bold text-white">{game.title}</h1>
            <div className="flex items-center gap-2 text-[11px] text-gv-muted">
              <span>{game.category.name}</span>
              <span>•</span>
              <span className="font-mono">{hostedUrl ? 'HOSTED ON GAMEVERSE' : game.urls.websiteDomain || 'External'}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Dual Mode Toggle */}
          {canEmbed && externalTarget && game.launchMode !== 'EMBED_ONLY' && (
            <div className="flex rounded-xl border border-gv-border bg-slate-950/70 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveMode('EMBED')}
                className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  activeMode === 'EMBED' ? 'bg-cyan-400/20 text-cyan-200' : 'text-gv-muted hover:text-white'
                }`}
              >
                Play Inside
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('EXTERNAL')}
                className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  activeMode === 'EXTERNAL' ? 'bg-violet-500/25 text-violet-200' : 'text-gv-muted hover:text-white'
                }`}
              >
                Original Site
              </button>
            </div>
          )}

          {activeMode === 'EMBED' && (
            <>
              <button
                type="button"
                onClick={() => setIframeKey((k) => k + 1)}
                className="gv-btn-secondary px-3 py-1.5 text-xs"
                title="Reload game"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reload
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="gv-btn-secondary px-3 py-1.5 text-xs"
                title="Toggle Fullscreen"
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                {isFullscreen ? 'Exit' : 'Fullscreen'}
              </button>
            </>
          )}

          {externalTarget && game.launchMode !== 'EMBED_ONLY' && (
            <button
              type="button"
              onClick={handleExternalLaunch}
              className="gv-btn-primary px-3.5 py-1.5 text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Site
            </button>
          )}
        </div>
      </div>

      {/* Player Stage */}
      {activeMode === 'EMBED' && embedTarget ? (
        <div className="gv-panel-elevated relative overflow-hidden">
          {loadingFrame && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/95 p-6 text-center">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-cyan-400/20 border-t-cyan-400" />
              <p className="mt-4 font-display text-sm font-semibold text-white">Loading {game.title}...</p>
              <p className="mt-1 text-xs text-gv-subtle">
                {hostedUrl ? 'Launching sandboxed GAMEVERSE build.' : `Connecting to ${game.urls.websiteDomain || 'remote host'}.`}
              </p>
              {frameTimedOut && (
                <div className="mt-5 max-w-md rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-200">
                  <p className="font-semibold">Taking longer than expected or framing may be blocked.</p>
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    {externalTarget && (
                      <button type="button" onClick={handleExternalLaunch} className="gv-btn-primary px-3 py-1.5 text-xs">
                        <ExternalLink className="h-3.5 w-3.5" /> Launch Original Website
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleRecheckFrame}
                      disabled={checkingFrame}
                      className="gv-btn-secondary px-3 py-1.5 text-xs"
                    >
                      {checkingFrame ? 'Checking...' : 'Re-check Headers'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="aspect-[16/9] min-h-[420px] w-full bg-black sm:min-h-[540px]">
            <iframe
              key={iframeKey}
              src={embedTarget}
              title={game.title}
              sandbox={
                hostedUrl
                  ? 'allow-scripts allow-pointer-lock allow-downloads'
                  : 'allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-popups allow-popups-to-escape-sandbox'
              }
              allow="fullscreen; gamepad; autoplay"
              referrerPolicy="no-referrer"
              onLoad={() => {
                setLoadingFrame(false);
                setFrameTimedOut(false);
              }}
              className="h-full w-full border-0"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gv-border bg-slate-950/70 px-4 py-2.5 text-[11px] text-gv-subtle">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              Sandboxed player active ({hostedUrl ? 'isolated local build' : 'remote HTTPS embed'}).
            </span>
            {externalTarget && (
              <button type="button" onClick={() => setActiveMode('EXTERNAL')} className="text-cyan-300 hover:underline">
                Game blank or blocked? Switch to External Launch →
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="gv-panel-elevated mx-auto max-w-2xl p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-500/35 bg-sky-500/15 text-sky-300">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 font-mono text-[11px] text-sky-300">
            You are leaving GAMEVERSE
          </span>
          <h2 className="mt-4 font-display text-2xl font-bold text-white">Launch {game.title} on Original Website</h2>
          <p className="mt-3 text-sm leading-relaxed text-gv-muted">
            {game.urls.iframePermitted === false
              ? 'The target website restricts iframe embedding (X-Frame-Options / CSP frame-ancestors). Launch it securely in a new browser tab to play.'
              : 'Open the original verified website directly in a new tab with full performance and native browser controls.'}
          </p>
          {externalTarget && (
            <p className="mt-3 break-all rounded-xl border border-gv-border bg-slate-950/70 px-4 py-2.5 font-mono text-xs text-cyan-300">
              {externalTarget}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={handleExternalLaunch} disabled={!externalTarget} className="gv-btn-primary">
              <ExternalLink className="h-4 w-4" />
              Open Original Website
            </button>
            {canEmbed && (
              <button type="button" onClick={() => setActiveMode('EMBED')} className="gv-btn-secondary">
                Try Embedded Player
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
