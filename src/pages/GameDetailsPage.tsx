import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Play,
  ExternalLink,
  Download,
  Github,
  Heart,
  Star,
  Flag,
  Clock,
  Globe,
  Layers,
  Eye,
  Monitor,
  Settings2,
  Send,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatBytes, formatDate, formatNumber, hasConfiguredPlayUrl } from '../lib/format';
import type { Game, GameReview, GameVersion } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { GameArt } from '../components/ui/GameArt';
import { GameCard } from '../components/ui/GameCard';
import { AvailabilityBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';

interface DetailPayload {
  game: Game;
  versions: GameVersion[];
  reviews: GameReview[];
  related: Game[];
  isFavorited: boolean;
  myRating: number | null;
}

export function GameDetailsPage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const toast = useToast();

  const [data, setData] = useState<DetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [submittingReview, setSubmittingReview] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Broken or Dead Link');
  const [reportDetails, setReportDetails] = useState('');

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setNotFound(false);
    apiFetch<DetailPayload>(`/api/games/${slug}`)
      .then(setData)
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
        <div className="gv-skeleton h-80 w-full rounded-3xl" />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="gv-skeleton h-64 lg:col-span-2" />
          <div className="gv-skeleton h-64" />
        </div>
      </div>
    );
  }

  if (notFound || !data) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="font-display text-3xl font-bold text-white">Game Not Found</h1>
        <p className="mt-2 text-sm text-gv-muted">This title may have been removed or is not yet published.</p>
        <Link to="/explore" className="gv-btn-primary mt-6">
          Browse Library
        </Link>
      </div>
    );
  }

  const { game, versions, reviews, related } = data;
  const ready = hasConfiguredPlayUrl(game);

  const toggleFavorite = async () => {
    if (!user) {
      toast.info('Sign in to save favorites to your library.');
      return;
    }
    try {
      const res = await apiFetch<{ favorited: boolean }>(`/api/games/${game.slug}/favorite`, { method: 'POST' });
      setData((prev) => (prev ? { ...prev, isFavorited: res.favorited } : prev));
      toast.success(res.favorited ? 'Added to My Library favorites.' : 'Removed from favorites.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update favorite.');
    }
  };

  const handleRate = async (score: number) => {
    if (!user) {
      toast.info('Sign in to rate games.');
      return;
    }
    try {
      const res = await apiFetch<{ averageRating: number; ratingCount: number }>(`/api/games/${game.slug}/rating`, {
        method: 'POST',
        json: { score },
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              myRating: score,
              game: { ...prev.game, averageRating: res.averageRating, ratingCount: res.ratingCount },
            }
          : prev
      );
      toast.success(`Rated ${score}/5 stars.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Rating failed.');
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast.info('Please sign in to post a review.');
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await apiFetch<{ review: GameReview }>(`/api/games/${game.slug}/reviews`, {
        method: 'POST',
        json: { title: reviewTitle, body: reviewBody, rating: reviewRating },
      });
      setData((prev) => (prev ? { ...prev, reviews: [res.review, ...prev.reviews] } : prev));
      setReviewTitle('');
      setReviewBody('');
      toast.success('Review published!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to post review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/games/${game.slug}/report`, {
        method: 'POST',
        json: { reason: reportReason, details: reportDetails },
      });
      toast.success('Report submitted for owner review.');
      setReportOpen(false);
      setReportDetails('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not submit report.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6">
      {/* Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-gv-border-strong shadow-card">
        <div className="aspect-[16/7] min-h-[260px] w-full">
          <GameArt game={game} banner className="h-full w-full" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-gv-bg via-gv-bg/55 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 flex flex-col justify-between gap-6 p-6 sm:flex-row sm:items-end sm:p-8">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-cyan-400/35 bg-cyan-400/15 px-2.5 py-0.5 text-xs font-semibold text-cyan-200">
                {game.category.name}
              </span>
              <AvailabilityBadge status={game.availabilityStatus} />
              <span className="rounded-lg border border-white/15 bg-black/40 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                v{game.currentVersion}
              </span>
            </div>
            <h1 className="mt-3 font-display text-3xl font-bold text-white sm:text-5xl">{game.title}</h1>
            <p className="mt-2 text-sm text-slate-300">
              By <strong className="text-white">{game.developerName}</strong>
              {game.gameType ? ` • ${game.gameType}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link to={`/play/${game.slug}`} className="gv-btn-primary px-6 py-3">
              {ready ? <Play className="h-4 w-4 fill-slate-950" /> : <Clock className="h-4 w-4" />}
              Play Now
            </Link>
            {ready && (game.urls.externalUrl || game.urls.originalUrl) && game.launchMode !== 'EMBED_ONLY' && (
              <a
                href={game.urls.externalUrl || game.urls.originalUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="gv-btn-secondary py-3"
              >
                <ExternalLink className="h-4 w-4" />
                Original Site
              </a>
            )}
            {game.urls.repoUrl && (
              <a
                href={game.urls.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="gv-btn-secondary py-3 hover:border-violet-400/60 hover:text-violet-200"
              >
                <Github className="h-4 w-4" />
                GitHub Source
              </a>
            )}
            {game.hasDownloadablePackage && (
              <a href={`/api/games/${game.slug}/download`} className="gv-btn-secondary py-3">
                <Download className="h-4 w-4" />
                Download
              </a>
            )}
            <button
              type="button"
              onClick={toggleFavorite}
              className={`gv-btn-secondary p-3 ${data.isFavorited ? 'border-rose-500/50 bg-rose-500/20 text-rose-300' : ''}`}
              title={data.isFavorited ? 'Remove from favorites' : 'Add to favorites'}
            >
              <Heart className={`h-4 w-4 ${data.isFavorited ? 'fill-rose-400' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          {/* Honest availability notice when unconfigured */}
          {!ready && (
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-5 sm:flex-row sm:items-center">
              <div>
                <h3 className="font-display text-base font-bold text-amber-200">
                  Live URL Pending Configuration
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-amber-100/80">
                  No game URL or uploaded package has been linked yet. Once added and verified from the Admin Dashboard,
                  embedded and/or external launching will activate here.
                </p>
              </div>
              {user?.role === 'ADMIN' && (
                <Link to={`/admin?edit=${game.id}`} className="gv-btn-primary shrink-0 px-4 py-2 text-xs">
                  <Settings2 className="h-3.5 w-3.5" /> Configure URL
                </Link>
              )}
            </div>
          )}

          {/* Description */}
          <section className="gv-panel p-6">
            <h2 className="font-display text-xl font-bold text-white">About {game.title}</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-gv-muted">{game.description}</p>
            {game.tags.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {game.tags.map((t) => (
                  <Link
                    key={t}
                    to={`/explore?search=${encodeURIComponent(t)}`}
                    className="rounded-full border border-gv-border bg-white/5 px-3 py-1 text-xs text-gv-muted hover:border-cyan-400/40 hover:text-cyan-200"
                  >
                    #{t}
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Controls */}
          <section className="gv-panel p-6">
            <h2 className="font-display text-xl font-bold text-white">Controls</h2>
            <p className="mt-2 whitespace-pre-line text-sm text-gv-muted">
              {game.controls || 'Standard keyboard, mouse, or touch controls depending on the game build.'}
            </p>
          </section>

          {/* Ratings & Reviews */}
          <section className="gv-panel space-y-6 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white">Player Ratings &amp; Reviews</h2>
                <p className="text-xs text-gv-muted">
                  {game.ratingCount > 0
                    ? `${game.averageRating.toFixed(1)} average from ${game.ratingCount} rating(s)`
                    : 'No ratings yet — be the first to rate once you play.'}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => handleRate(s)}
                    className="rounded p-1 transition-transform hover:scale-110"
                    title={`Rate ${s} stars`}
                  >
                    <Star
                      className={`h-5 w-5 ${
                        (data.myRating || 0) >= s ? 'fill-amber-400 text-amber-400' : 'text-slate-600'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            {user ? (
              <form onSubmit={handleReviewSubmit} className="space-y-3 rounded-xl border border-gv-border bg-slate-950/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gv-muted">Write a Review</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button key={s} type="button" onClick={() => setReviewRating(s)}>
                        <Star className={`h-4 w-4 ${reviewRating >= s ? 'fill-amber-400 text-amber-400' : 'text-slate-600'}`} />
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  required
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  placeholder="Headline summary..."
                  className="gv-input"
                />
                <textarea
                  required
                  rows={3}
                  value={reviewBody}
                  onChange={(e) => setReviewBody(e.target.value)}
                  placeholder="Share your honest experience..."
                  className="gv-input resize-none"
                />
                <button type="submit" disabled={submittingReview} className="gv-btn-primary px-4 py-2 text-xs">
                  <Send className="h-3.5 w-3.5" />
                  {submittingReview ? 'Posting...' : 'Post Review'}
                </button>
              </form>
            ) : (
              <p className="rounded-xl border border-gv-border bg-white/5 px-4 py-3 text-xs text-gv-muted">
                <Link to="/login" className="font-semibold text-cyan-300 hover:underline">
                  Sign in
                </Link>{' '}
                to rate this game or write a player review.
              </p>
            )}

            <div className="space-y-3">
              {reviews.length === 0 ? (
                <p className="py-4 text-center text-xs text-gv-subtle">No player reviews yet.</p>
              ) : (
                reviews.map((rev) => (
                  <article key={rev.id} className="rounded-xl border border-gv-border bg-white/[0.02] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-white">{rev.title}</h4>
                        <p className="text-[11px] text-gv-subtle">
                          {rev.author.displayName} • {formatDate(rev.createdAt)}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300 gv-tabular">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        {rev.rating}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-line text-sm text-gv-muted">{rev.body}</p>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Sidebar Specs */}
        <aside className="space-y-6">
          <div className="gv-panel space-y-4 p-5">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">Game Info</h3>
            <dl className="space-y-3 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-gv-subtle">Source</dt>
                <dd className="font-mono text-white">{game.sourceType}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-gv-subtle">Launch Mode</dt>
                <dd className="font-mono text-cyan-300">{game.launchMode}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-gv-subtle">Version</dt>
                <dd className="font-mono text-white">{game.currentVersion}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="flex items-center gap-1 text-gv-subtle"><Eye className="h-3.5 w-3.5" /> Views</dt>
                <dd className="font-mono text-white gv-tabular">{formatNumber(game.viewCount)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="flex items-center gap-1 text-gv-subtle"><Play className="h-3.5 w-3.5" /> Plays</dt>
                <dd className="font-mono text-white gv-tabular">{formatNumber(game.playCount)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="flex items-center gap-1 text-gv-subtle"><Download className="h-3.5 w-3.5" /> Downloads</dt>
                <dd className="font-mono text-white gv-tabular">{formatNumber(game.downloadCount)}</dd>
              </div>
              {game.urls.websiteDomain && (
                <div className="flex justify-between gap-3">
                  <dt className="flex items-center gap-1 text-gv-subtle"><Globe className="h-3.5 w-3.5" /> Domain</dt>
                  <dd className="truncate font-mono text-cyan-300">{game.urls.websiteDomain}</dd>
                </div>
              )}
              {game.urls.repoUrl && (
                <div className="flex justify-between gap-3">
                  <dt className="flex items-center gap-1 text-gv-subtle"><Github className="h-3.5 w-3.5" /> GitHub</dt>
                  <dd className="truncate font-mono">
                    <a
                      href={game.urls.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-violet-300 hover:underline"
                    >
                      {game.urls.repoUrl.replace(/^https:\/\/github\.com\//, '')}
                    </a>
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-gv-subtle">Updated</dt>
                <dd className="text-slate-300">{formatDate(game.updatedAt)}</dd>
              </div>
            </dl>

            <div className="border-t border-gv-border pt-4">
              <span className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-gv-subtle">
                <Monitor className="h-3.5 w-3.5" /> Supported Platforms
              </span>
              <div className="flex flex-wrap gap-1.5">
                {game.platforms.map((p) => (
                  <span key={p.id} className="rounded-lg border border-gv-border bg-white/5 px-2.5 py-1 text-[11px] text-slate-300">
                    {p.name}
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="gv-btn-ghost w-full justify-center border border-gv-border text-xs text-rose-300 hover:bg-rose-500/10"
            >
              <Flag className="h-3.5 w-3.5" />
              Report Game / Broken Link
            </button>
          </div>

          {versions.length > 0 && (
            <div className="gv-panel p-5">
              <h3 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-white">
                <Layers className="h-4 w-4 text-violet-400" /> Versions
              </h3>
              <ul className="mt-3 space-y-2 text-xs">
                {versions.slice(0, 5).map((v) => (
                  <li key={v.id} className="rounded-xl border border-gv-border bg-white/[0.02] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-white">v{v.version}</span>
                      {v.isActive && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">Active</span>
                      )}
                    </div>
                    {v.changelog && <p className="mt-1 text-gv-muted">{v.changelog}</p>}
                    <p className="mt-1 text-[10px] text-gv-subtle">
                      {formatDate(v.createdAt)} {v.sizeBytes > 0 ? `• ${formatBytes(v.sizeBytes)}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {/* Related Games */}
      {related.length > 0 && (
        <section>
          <h2 className="mb-5 font-display text-2xl font-bold text-white">Related Games</h2>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((g, i) => (
              <GameCard key={g.id} game={g} index={i} />
            ))}
          </div>
        </section>
      )}

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title={`Report ${game.title}`}>
        <form onSubmit={handleReportSubmit} className="space-y-4">
          <div>
            <label className="gv-label">Reason</label>
            <select value={reportReason} onChange={(e) => setReportReason(e.target.value)} className="gv-input">
              <option>Broken or Dead Link</option>
              <option>Iframe Embedding Blocked</option>
              <option>Copyright / Ownership Issue</option>
              <option>Unsafe or Malicious Content</option>
              <option>Incorrect Metadata</option>
            </select>
          </div>
          <div>
            <label className="gv-label">Details</label>
            <textarea
              required
              minLength={5}
              rows={4}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Describe the issue clearly..."
              className="gv-input resize-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReportOpen(false)} className="gv-btn-secondary text-xs">
              Cancel
            </button>
            <button type="submit" className="gv-btn-danger text-xs">
              Submit Report
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
