import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Compass,
  Flame,
  Gamepad2,
  Link2,
  Play,
  Search,
  Sparkles,
  Star,
  Clock,
  Layers,
  Upload,
  GitBranch,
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
  stats: { publishedGames: number; liveGames: number; totalPlays: number };
}

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<HomePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [heroIdx, setHeroIdx] = useState(0);
  const [quickSearch, setQuickSearch] = useState('');

  useEffect(() => {
    apiFetch<HomePayload>('/api/home')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const heroGames = data?.featured?.length ? data.featured : data?.all || [];
  const activeHero = heroGames[heroIdx % Math.max(1, heroGames.length)] || null;

  const onSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(quickSearch.trim() ? `/explore?search=${encodeURIComponent(quickSearch.trim())}` : '/explore');
  };

  return (
    <div className="space-y-16 pb-10">
      {/* HERO / FEATURED BANNER */}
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
                <div className="flex flex-wrap items-center gap-2">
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

                <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-gv-subtle">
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
                  <Link to={`/games/${activeHero.slug}`} className="gv-btn-secondary px-6 py-3">
                    Game Details
                  </Link>
                  {(user?.role === 'ADMIN' || user?.role === 'DEVELOPER') && (
                    <Link to="/add-game" className="gv-btn-violet px-5 py-3">
                      <Link2 className="h-4 w-4" />
                      Add Game by Link
                    </Link>
                  )}
                </div>

                {/* Hero selector strip */}
                {heroGames.length > 1 && (
                  <div className="mt-8 flex flex-wrap gap-2">
                    {heroGames.slice(0, 4).map((g, i) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setHeroIdx(i)}
                        className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                          i === heroIdx % heroGames.length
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

          {/* Quick Platform Bar + Search */}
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
              <button
                type="submit"
                className="gv-btn-primary absolute right-1.5 top-1.5 h-9 px-4 py-0 text-xs"
              >
                Search
              </button>
            </form>

            <div className="grid grid-cols-3 gap-3 md:col-span-5">
              <div className="gv-panel flex flex-col justify-center px-4 py-2.5 text-center">
                <span className="font-display text-xl font-bold text-white gv-tabular">
                  {data?.stats.publishedGames ?? 4}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-gv-subtle">Catalog</span>
              </div>
              <div className="gv-panel flex flex-col justify-center px-4 py-2.5 text-center">
                <span className="font-display text-xl font-bold text-emerald-400 gv-tabular">
                  {data?.stats.liveGames ?? 0}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-gv-subtle">Verified Live</span>
              </div>
              <div className="gv-panel flex flex-col justify-center px-4 py-2.5 text-center">
                <span className="font-display text-xl font-bold text-cyan-400 gv-tabular">
                  {data?.stats.totalPlays ?? 0}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-gv-subtle">Total Plays</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-16 px-4 sm:px-6">
        {/* PUBLISHING PIPELINE CALLOUT */}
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

        {/* TRENDING GAMES */}
        <section>
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <Flame className="h-4 w-4" />
                Hot Right Now
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">Trending Games</h2>
            </div>
            <Link to="/explore?sort=popular" className="gv-btn-ghost text-xs text-cyan-300">
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {loading ? (
            <GameGridSkeleton count={3} />
          ) : (
            <div
              className={`grid grid-cols-1 gap-5 sm:grid-cols-2 ${
                (data?.trending?.length || 0) <= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
              }`}
            >
              {(data?.trending || []).map((g, i) => (
                <GameCard key={g.id} game={g} index={i} />
              ))}
            </div>
          )}
        </section>

        {/* FEATURED GAMES */}
        <section>
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
                <Sparkles className="h-4 w-4" />
                Curated Lineup
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">Featured Games</h2>
            </div>
            <Link to="/explore?featured=true" className="gv-btn-ghost text-xs text-cyan-300">
              See Featured <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {loading ? (
            <GameGridSkeleton count={4} />
          ) : (
            <div
              className={`grid grid-cols-1 gap-5 sm:grid-cols-2 ${
                (data?.featured?.length || 0) <= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
              }`}
            >
              {(data?.featured || []).map((g, i) => (
                <GameCard key={g.id} game={g} index={i} />
              ))}
            </div>
          )}
        </section>

        {/* POPULAR CATEGORIES */}
        <section>
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <Layers className="h-4 w-4" />
                Browse by Genre
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">Popular Categories</h2>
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

        {/* RECENTLY ADDED */}
        <section>
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <Compass className="h-4 w-4" />
                Fresh Releases
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">Recently Added</h2>
            </div>
            <Link to="/explore?sort=recent" className="gv-btn-ghost text-xs text-cyan-300">
              Browse Newest <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {loading ? (
            <GameGridSkeleton count={4} />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {(data?.recent || []).map((g, i) => (
                <GameCard key={g.id} game={g} index={i} />
              ))}
            </div>
          )}
        </section>

        {/* RECOMMENDATIONS */}
        <section>
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <Star className="h-4 w-4" />
                Picked For You
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">Recommended Games</h2>
            </div>
          </div>
          {loading ? (
            <GameGridSkeleton count={4} />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {(data?.recommended || []).map((g, i) => (
                <GameCard key={g.id} game={g} index={i} />
              ))}
            </div>
          )}
        </section>

        {/* ALL GAMES */}
        <section>
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <Gamepad2 className="h-4 w-4" />
                Complete Library
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">All Games</h2>
            </div>
            <Link to="/explore" className="gv-btn-secondary px-4 py-2 text-xs">
              Open Full Catalog
            </Link>
          </div>
          {loading ? (
            <GameGridSkeleton count={4} />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {(data?.all || []).map((g, i) => (
                <GameCard key={g.id} game={g} index={i} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
