import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, Gamepad2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { GameCategory, GamePlatform, PaginatedGames } from '../types';
import { GameCard } from '../components/ui/GameCard';
import { GameGridSkeleton } from '../components/ui/Skeletons';

export function ExplorePage() {
  const [params, setParams] = useSearchParams();
  const [categories, setCategories] = useState<GameCategory[]>([]);
  const [platforms, setPlatforms] = useState<GamePlatform[]>([]);
  const [result, setResult] = useState<PaginatedGames | null>(null);
  const [loading, setLoading] = useState(true);

  const search = params.get('search') || '';
  const category = params.get('category') || 'all';
  const platform = params.get('platform') || 'all';
  const sort = params.get('sort') || 'recent';
  const featured = params.get('featured') === 'true';
  const page = Number.parseInt(params.get('page') || '1', 10) || 1;
  const [searchInput, setSearchInput] = useState(search);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    Promise.all([
      apiFetch<{ categories: GameCategory[] }>('/api/categories'),
      apiFetch<{ platforms: GamePlatform[] }>('/api/platforms'),
    ])
      .then(([c, p]) => {
        setCategories(c.categories);
        setPlatforms(p.platforms);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (search) qs.set('search', search);
    if (category && category !== 'all') qs.set('category', category);
    if (platform && platform !== 'all') qs.set('platform', platform);
    if (sort) qs.set('sort', sort);
    if (featured) qs.set('featured', 'true');
    qs.set('page', String(page));
    qs.set('limit', '12');

    apiFetch<PaginatedGames>(`/api/games?${qs.toString()}`)
      .then(setResult)
      .catch(() => setResult({ items: [], total: 0, page: 1, limit: 12, totalPages: 1 }))
      .finally(() => setLoading(false));
  }, [search, category, platform, sort, featured, page]);

  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">Explore Games</h1>
        <p className="mt-1.5 text-sm text-gv-muted">
          Search, filter by genre or platform, and discover every published title in GAMEVERSE.
        </p>
      </div>

      {/* Filters bar */}
      <div className="gv-panel grid gap-3 p-4 md:grid-cols-12">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateFilter('search', searchInput.trim());
          }}
          className="relative md:col-span-5"
        >
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gv-subtle" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by title, developer, tag..."
            className="gv-input pl-10 pr-20"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1.5 rounded-lg bg-cyan-400/20 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/30"
          >
            Go
          </button>
        </form>

        <div className="md:col-span-3">
          <select
            value={category}
            onChange={(e) => updateFilter('category', e.target.value)}
            className="gv-input"
            aria-label="Filter by category"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name} ({c.gameCount ?? 0})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={platform}
            onChange={(e) => updateFilter('platform', e.target.value)}
            className="gv-input"
            aria-label="Filter by platform"
          >
            <option value="all">All Platforms</option>
            {platforms.map((p) => (
              <option key={p.id} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={sort}
            onChange={(e) => updateFilter('sort', e.target.value)}
            className="gv-input"
            aria-label="Sort games"
          >
            <option value="recent">Recently Added</option>
            <option value="newest">Newest</option>
            <option value="popular">Most Popular</option>
            <option value="rating">Top Rated</option>
            <option value="title">A – Z</option>
          </select>
        </div>
      </div>

      {/* Summary & Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gv-muted">
        <span className="inline-flex items-center gap-1.5">
          <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
          Showing <strong className="text-white gv-tabular">{result?.items.length ?? 0}</strong> of{' '}
          <strong className="text-white gv-tabular">{result?.total ?? 0}</strong> games
        </span>
        {(search || category !== 'all' || platform !== 'all' || featured) && (
          <button type="button" onClick={() => setParams({})} className="text-cyan-300 hover:underline">
            Clear all filters
          </button>
        )}
      </div>

      {/* Results grid */}
      {loading ? (
        <GameGridSkeleton count={8} />
      ) : result && result.items.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {result.items.map((g, i) => (
              <GameCard key={g.id} game={g} index={i} />
            ))}
          </div>

          {result.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => updateFilter('page', String(page - 1))}
                className="gv-btn-secondary px-4 py-2 text-xs"
              >
                Previous
              </button>
              <span className="px-3 font-mono text-xs text-gv-muted gv-tabular">
                Page {result.page} / {result.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= result.totalPages}
                onClick={() => updateFilter('page', String(page + 1))}
                className="gv-btn-secondary px-4 py-2 text-xs"
              >
                Next
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="gv-panel py-16 text-center">
          <Gamepad2 className="mx-auto h-10 w-10 text-gv-subtle" />
          <h3 className="mt-3 font-display text-lg font-bold text-white">No games matched your search</h3>
          <p className="mt-1 text-sm text-gv-muted">Try adjusting your filters or clearing your search query.</p>
          <button type="button" onClick={() => setParams({})} className="gv-btn-secondary mt-5 text-xs">
            Show All Games
          </button>
        </div>
      )}
    </div>
  );
}
