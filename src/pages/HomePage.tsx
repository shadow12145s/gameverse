import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ExternalLink,
  Gamepad2,
  GitBranch,
  Github,
  Layers,
  Link2,
  Play,
  Search,
  Sparkles,
  Clock,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { hasConfiguredPlayUrl } from '../lib/format';
import type { Game, GameCategory } from '../types';
import { GameArt } from '../components/ui/GameArt';
import { GameCard } from '../components/ui/GameCard';
import { GameGridSkeleton } from '../components/ui/Skeletons';
import { AvailabilityBadge } from '../components/ui/StatusBadge';
import { useAuth } from '../context/AuthContext';

interface HomePayload {
  featured: Game[];
  trending: Game[];
  recent: Game[];
  all: Game[];
  recommended: Game[];
  categories: GameCategory[];
  stats: { publishedGames: number; liveGames: number; repoCount: number; totalPlays: number };
}

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<HomePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [heroIdx, setHeroIdx] = useState(0);
  const [quickSearch, setQuickSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  useEffect(() => {
    apiFetch<HomePayload>('/api/home')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Organized order: VERIFIED_LIVE first, then PENDING_VERIFICATION, then alphabetical
  const orderedGames = useMemo(() => {
    const rank: Record<string, number> = {
      VERIFIED_LIVE: 0,
      FRAME_BLOCKED_EXTERNAL_ONLY: 1,
      PENDING_VERIFICATION: 2,
      PENDING_URL: 3,
      UNREACHABLE: 4,
    };
    return [...(data?.all || [])].sort(
      (a, b) => (rank[a.availabilityStatus] ?? 9) - (rank[b.availabilityStatus] ?? 9) || a.title.localeCompare(b.title)
    );
  }, [data?.all]);

  const activeHero = orderedGames[heroIdx % Math.max(1, orderedGames.length)] || null;

  const activeGenres = useMemo(() => {
    const seen = new Map<string, { slug: string; name: string; count: number }>();
    for (const g of orderedGames) {
      const prev = seen.get(g.category.slug);
      seen.set(g.category.slug, {
        slug: g.category.slug,
        name: g.category.name,
        count: (prev?.count || 0) + 1,
      });
    }
    return [...seen.values()];
  }, [orderedGames]);

  const filteredGames = useMemo(() => {
    if (selectedCategory === 'all') return orderedGames;
    return orderedGames.filter((g) => g.category.slug === selectedCategory);
  }, [orderedGames, selectedCategory]);

  const onSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(quickSearch.trim() ? `/explore?search=${encodeURIComponent(quickSearch.trim())}` : '/explore');
  };

  return (
    <div className="space-y-14 pb-10">
      {/* HERO / FEATURED SPOTLIGHT */}
      <section className="relative overflow-hidden border-b border-gv-border">
        <div className="bg-grid-dark pointer-events-none absolute inset-0 bg-[size:48px_48px] opacity-35" />
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-14">
          {activeHero ? (
            <div className="grid items-center gap-8 lg:grid-cols-12">
              <motion.div
                key={activeHero.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="lg:col-span-6"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <img
                    src="/logo.jpg"
                    alt="GAMEVERSE"
                    className="h-7 w-7 rounded-lg border border-cyan-400/50 object-cover object-top"
                  />
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-400/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                    <Sparkles className="h-3 w-3" />
                    Featured Spotlight
                  </span>
                  <AvailabilityBadge status={activeHero.availabilityStatus} compact />
                </div>

                <h1 className="mt-4 font-display text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
                  {activeHero.title}
                </h1>

                <p className="mt-4 max-w-xl text-base leading-relaxed text-gv-muted">
                  {activeHero.shortDescription}
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-2.5 text-xs text-gv-subtle">
                  <span className="rounded-lg border border-gv-border bg-white/5 px-2.5 py-1 text-cyan-300">
                    {activeHero.category.name}
                  </span>
                  {activeHero.gameType && (
                    <span className="rounded-lg border border-gv-border bg-white/5 px-2.5 py-1 text-slate-300">
                      {activeHero.gameType}
                    </span>
                  )}
                  <span className="font-mono">v{activeHero.currentVersion}</span>
                </div>

                <div className="mt-7 flex flex-wrap gap-3">
                  <Link to={`/play/${activeHero.slug}`} className="gv-btn-primary px-6 py-3">
                    {hasConfiguredPlayUrl(activeHero) ? (
                      <Play className="h-4 w-4 fill-slate-950" />
                    ) : (
                      <Clock className="h-4 w-4" />
                    )}
                    Play Now
                  </Link>
                  <Link to={`/games/${activeHero.slug}`} className="gv-btn-secondary px-5 py-3">
                    Details
                  </Link>
                  {activeHero.urls.repoUrl && (
                    <a
                      href={activeHero.urls.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="gv-btn-secondary px-5 py-3 hover:border-violet-400/60 hover:text-violet-200"
                    >
                      <Github className="h-4 w-4" />
                      GitHub
                    </a>
                  )}
                  {(user?.role === 'ADMIN' || user?.role === 'DEVELOPER') && (
                    <Link to="/add-game" className="gv-btn-violet px-5 py-3">
                      <Link2 className="h-4 w-4" />
                      Add Game
                    </Link>
                  )}
                </div>

                {/* Clean 4-game spotlight selector */}
                {orderedGames.length > 1 && (
                  <div className="mt-8 flex flex-wrap gap-2">
                    {orderedGames.slice(0, 6).map((g, i) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setHeroIdx(i)}
                        className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                          i === heroIdx % orderedGames.length
                            ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200 shadow-glow-cyan'
                            : 'border-gv-border bg-white/5 text-gv-muted hover:text-white'
                        }`}
                      >
                        {g.title}
                      </button>
                    ))}
                  </div>
                )}
              </motion.div>

              <motion.div
                key={`art-${activeHero.id}`}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                className="lg:col-span-6"
              >
                <Link
                  to={`/games/${activeHero.slug}`}
                  className="group relative block aspect-[16/10] overflow-hidden rounded-3xl border border-gv-border-strong shadow-card"
                >
                  <GameArt game={activeHero} banner className="h-full w-full" />
                </Link>
              </motion.div>
            </div>
          ) : (
            <div className="grid gap-8 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-6">
                <div className="gv-skeleton h-6 w-40 rounded-full" />
                <div className="gv-skeleton h-14 w-3/4" />
                <div className="gv-skeleton h-20 w-full" />
              </div>
              <div className="gv-skeleton aspect-[16/10] w-full rounded-3xl lg:col-span-6" />
            </div>
          )}

          {/* Search & Stats Strip */}
          <div className="mt-10 grid gap-4 md:grid-cols-12">
            <form onSubmit={onSearchSubmit} className="relative md:col-span-7">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gv-subtle" />
              <input
                type="search"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Search games, genres, tags, or studios..."
                className="gv-input h-12 rounded-2xl pl-11 pr-28"
              />
              <button type="submit" className="gv-btn-primary absolute right-1.5 top-1.5 h-9 px-4 py-0 text-xs">
                Search
              </button>
            </form>

            <div className="grid grid-cols-3 gap-3 md:col-span-5">
              <div className="gv-panel flex flex-col justify-center px-3 py-2.5 text-center">
                <span className="font-display text-xl font-bold text-white gv-tabular">
                  {data?.stats.publishedGames ?? 0}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-gv-subtle">Games</span>
              </div>
              <div className="gv-panel flex flex-col justify-center px-3 py-2.5 text-center">
                <span className="font-display text-xl font-bold text-emerald-400 gv-tabular">
                  {data?.stats.liveGames ?? 0}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-gv-subtle">Verified Live</span>
              </div>
              <div className="gv-panel flex flex-col justify-center px-3 py-2.5 text-center">
                <span className="font-display text-xl font-bold text-violet-300 gv-tabular">
                  {data?.stats.repoCount ?? 0}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-gv-subtle">GitHub Links</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-14 px-4 sm:px-6">
        {/* ORGANIZED GAME LIBRARY (ZERO DUPLICATES) */}
        <section>
          <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <Gamepad2 className="h-4 w-4" />
                Curated Collection
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">Game Library</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  selectedCategory === 'all'
                    ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                    : 'border-gv-border bg-white/5 text-gv-muted hover:text-white'
                }`}
              >
                All ({orderedGames.length})
              </button>
              {activeGenres.map((genre) => (
                <button
                  key={genre.slug}
                  type="button"
                  onClick={() => setSelectedCategory(genre.slug)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    selectedCategory === genre.slug
                      ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                      : 'border-gv-border bg-white/5 text-gv-muted hover:text-white'
                  }`}
                >
                  {genre.name} ({genre.count})
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <GameGridSkeleton count={4} />
          ) : (
            <div
              className={`grid grid-cols-1 gap-5 sm:grid-cols-2 ${
                filteredGames.length === 1
                  ? 'lg:grid-cols-2'
                  : filteredGames.length === 2
                    ? 'lg:grid-cols-2'
                    : filteredGames.length === 3
                      ? 'lg:grid-cols-3'
                      : 'lg:grid-cols-4'
              }`}
            >
              {filteredGames.map((g, i) => (
                <GameCard key={g.id} game={g} index={i} />
              ))}
            </div>
          )}
        </section>

        {/* LIVE LINKS & GITHUB SOURCE DIRECTORY */}
        {!loading && orderedGames.length > 0 && (
          <section className="gv-panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gv-border px-5 py-4">
              <div>
                <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                  <Github className="h-5 w-5 text-violet-300" />
                  Live Games &amp; GitHub Directory
                </h2>
                <p className="text-xs text-gv-muted">
                  Direct play links, verified status, and source repositories in one organized table.
                </p>
              </div>
              <Link to="/explore" className="gv-btn-ghost text-xs text-cyan-300">
                Full Catalog <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-gv-border bg-slate-950/50 text-[11px] uppercase tracking-wider text-gv-subtle">
                  <tr>
                    <th className="px-5 py-3">Game</th>
                    <th className="px-5 py-3">Genre</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">GitHub Repo</th>
                    <th className="px-5 py-3 text-right">Launch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gv-border">
                  {orderedGames.map((g) => (
                    <tr key={g.id} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-3.5">
                        <Link to={`/games/${g.slug}`} className="font-display font-bold text-white hover:text-cyan-300">
                          {g.title}
                        </Link>
                        {g.gameType && <div className="text-xs text-gv-subtle">{g.gameType}</div>}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-cyan-300">{g.category.name}</td>
                      <td className="px-5 py-3.5">
                        <AvailabilityBadge status={g.availabilityStatus} compact />
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        {g.urls.repoUrl ? (
                          <a
                            href={g.urls.repoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-mono text-violet-300 hover:text-violet-200 hover:underline"
                          >
                            <Github className="h-3.5 w-3.5" />
                            {g.urls.repoUrl.replace(/^https:\/\/github\.com\//, '')}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="font-mono text-gv-subtle">Not linked yet</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link to={`/play/${g.slug}`} className="gv-btn-primary px-3 py-1.5 text-xs">
                            <Play className="h-3 w-3 fill-slate-950" /> Play
                          </Link>
                          {(g.urls.externalUrl || g.urls.originalUrl) && (
                            <a
                              href={g.urls.externalUrl || g.urls.originalUrl || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="gv-btn-secondary px-2.5 py-1.5 text-xs"
                              title="Open original website"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* POPULAR CATEGORIES */}
        <section>
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <Layers className="h-4 w-4" />
                Browse by Genre
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">Categories</h2>
            </div>
            <Link to="/categories" className="gv-btn-ghost text-xs text-cyan-300">
              All 14 Categories <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(data?.categories || []).map((cat) => (
              <Link
                key={cat.id}
                to={`/explore?category=${cat.slug}`}
                className="group gv-panel flex flex-col justify-between p-4 transition-all hover:-translate-y-0.5 hover:border-cyan-400/40"
              >
                <div className="flex items-center justify-between">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: cat.accentColor || '#22d3ee' }}
                  />
                  <span className="font-mono text-[11px] text-gv-subtle gv-tabular">
                    {cat.gameCount ?? 0} {cat.gameCount === 1 ? 'game' : 'games'}
                  </span>
                </div>
                <h3 className="mt-3 font-display text-base font-bold text-white group-hover:text-cyan-300">
                  {cat.name}
                </h3>
              </Link>
            ))}
          </div>
        </section>

        {/* PUBLISHING PIPELINE */}
        <section className="grid gap-4 md:grid-cols-3">
          <div className="gv-panel p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300">
              <Link2 className="h-5 w-5" />
            </div>
            <h3 className="mt-3 font-display text-base font-bold text-white">Add Game by URL</h3>
            <p className="mt-1 text-xs leading-relaxed text-gv-muted">
              Paste any public game link to automatically fetch Open Graph metadata, preview, check iframe headers, and publish.
            </p>
          </div>
          <div className="gv-panel p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
              <Upload className="h-5 w-5" />
            </div>
            <h3 className="mt-3 font-display text-base font-bold text-white">Safe ZIP HTML5 Hosting</h3>
            <p className="mt-1 text-xs leading-relaxed text-gv-muted">
              Upload browser game packages with ZIP-bomb guards, path-traversal checks, auto entry detection, and sandboxed CSP hosting.
            </p>
          </div>
          <div className="gv-panel p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
              <GitBranch className="h-5 w-5" />
            </div>
            <h3 className="mt-3 font-display text-base font-bold text-white">GitHub Static Import</h3>
            <p className="mt-1 text-xs leading-relaxed text-gv-muted">
              Import public HTML5 repos directly over HTTPS. Build-script repos route safely to the isolated Docker worker spec.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
