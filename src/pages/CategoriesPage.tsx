import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { GameCategory } from '../types';

export function CategoriesPage() {
  const [categories, setCategories] = useState<GameCategory[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ categories: GameCategory[] }>('/api/categories')
      .then((d) => setCategories(d.categories))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
          <Layers className="h-4 w-4" />
          Genres &amp; Tags
        </div>
        <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">Game Categories</h1>
        <p className="mt-2 max-w-2xl text-sm text-gv-muted">
          Explore all 14 supported genres. Counts update live as games are added and published from the Admin Dashboard.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="gv-skeleton h-32 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <Link
              key={cat.id}
              to={`/explore?category=${cat.slug}`}
              className="group gv-panel flex flex-col justify-between p-6 transition-all hover:-translate-y-0.5 hover:border-cyan-400/40"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span
                    className="inline-flex h-3 w-3 rounded-full"
                    style={{ backgroundColor: cat.accentColor || '#22d3ee', boxShadow: `0 0 14px ${cat.accentColor || '#22d3ee'}88` }}
                  />
                  <span className="rounded-full border border-gv-border bg-white/5 px-2.5 py-0.5 font-mono text-[11px] text-gv-muted gv-tabular">
                    {cat.gameCount ?? 0} {cat.gameCount === 1 ? 'game' : 'games'}
                  </span>
                </div>
                <h2 className="mt-4 font-display text-xl font-bold text-white group-hover:text-cyan-300">
                  {cat.name}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-gv-muted">{cat.description}</p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                Browse {cat.name} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
