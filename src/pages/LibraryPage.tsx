import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Download, Heart, MessageSquare, Star } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDate } from '../lib/format';
import type { Game } from '../types';
import { GameCard } from '../components/ui/GameCard';
import { GameGridSkeleton } from '../components/ui/Skeletons';

interface LibraryPayload {
  favorites: Game[];
  recentlyPlayed: Game[];
  downloads: { id: string; version: string; createdAt: string; game: { slug: string; title: string; categoryName: string } }[];
  reviews: { id: string; title: string; body: string; rating: number; createdAt: string; gameSlug: string; gameTitle: string }[];
}

export function LibraryPage() {
  const [tab, setTab] = useState<'favorites' | 'recent' | 'downloads' | 'reviews'>('favorites');
  const [data, setData] = useState<LibraryPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<LibraryPayload>('/api/user/library')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const tabs = [
    { id: 'favorites' as const, label: 'Favorites', icon: Heart, count: data?.favorites.length ?? 0 },
    { id: 'recent' as const, label: 'Recently Played', icon: Clock, count: data?.recentlyPlayed.length ?? 0 },
    { id: 'downloads' as const, label: 'Downloads', icon: Download, count: data?.downloads.length ?? 0 },
    { id: 'reviews' as const, label: 'My Reviews', icon: MessageSquare, count: data?.reviews.length ?? 0 },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-white">My Library</h1>
        <p className="mt-1 text-sm text-gv-muted">Your saved favorites, play history, downloads, and reviews.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-all ${
                tab === t.id
                  ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                  : 'border-gv-border bg-white/5 text-gv-muted hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
              <span className="rounded-full bg-black/30 px-1.5 py-0.5 font-mono text-[10px] gv-tabular">{t.count}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <GameGridSkeleton count={4} />
      ) : tab === 'favorites' ? (
        data && data.favorites.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {data.favorites.map((g, i) => <GameCard key={g.id} game={g} index={i} />)}
          </div>
        ) : (
          <EmptyState text="You haven't favorited any games yet." />
        )
      ) : tab === 'recent' ? (
        data && data.recentlyPlayed.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {data.recentlyPlayed.map((g, i) => <GameCard key={g.id} game={g} index={i} />)}
          </div>
        ) : (
          <EmptyState text="No play sessions recorded yet." />
        )
      ) : tab === 'downloads' ? (
        data && data.downloads.length > 0 ? (
          <div className="gv-panel divide-y divide-gv-border">
            {data.downloads.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-4 p-4 text-sm">
                <div>
                  <Link to={`/games/${d.game.slug}`} className="font-semibold text-white hover:text-cyan-300">
                    {d.game.title}
                  </Link>
                  <p className="text-xs text-gv-subtle">{d.game.categoryName} • v{d.version}</p>
                </div>
                <span className="text-xs text-gv-muted">{formatDate(d.createdAt)}</span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState text="No download history yet." />
        )
      ) : data && data.reviews.length > 0 ? (
        <div className="space-y-3">
          {data.reviews.map((r) => (
            <div key={r.id} className="gv-panel p-5">
              <div className="flex items-center justify-between gap-2">
                <Link to={`/games/${r.gameSlug}`} className="font-display text-base font-bold text-cyan-300 hover:underline">
                  {r.gameTitle}
                </Link>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> {r.rating}/5
                </span>
              </div>
              <h4 className="mt-1 text-sm font-semibold text-white">{r.title}</h4>
              <p className="mt-1 text-sm text-gv-muted">{r.body}</p>
              <p className="mt-2 text-[11px] text-gv-subtle">{formatDate(r.createdAt)}</p>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState text="You haven't posted any reviews yet." />
      )}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="gv-panel py-14 text-center">
      <p className="text-sm text-gv-muted">{text}</p>
      <Link to="/explore" className="gv-btn-secondary mt-4 text-xs">
        Explore Games
      </Link>
    </div>
  );
}
