import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Package, Play } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatNumber } from '../lib/format';
import type { PaginatedGames } from '../types';
import { GameArt } from '../components/ui/GameArt';
import { GameGridSkeleton } from '../components/ui/Skeletons';

export function DownloadsPage() {
  const [result, setResult] = useState<PaginatedGames | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<PaginatedGames>('/api/games?downloadable=true&limit=24')
      .then(setResult)
      .catch(() => setResult({ items: [], total: 0, page: 1, limit: 24, totalPages: 1 }))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
          <Package className="h-4 w-4" />
          Offline Archives
        </div>
        <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">Downloads</h1>
        <p className="mt-2 max-w-2xl text-sm text-gv-muted">
          Verified ZIP game builds hosted safely on GAMEVERSE. Only games with an uploaded, inspected archive appear here.
        </p>
      </div>

      {loading ? (
        <GameGridSkeleton count={4} />
      ) : result && result.items.length > 0 ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {result.items.map((g) => (
            <div key={g.id} className="gv-panel overflow-hidden">
              <div className="aspect-[16/9]">
                <GameArt game={g} className="h-full w-full" />
              </div>
              <div className="p-5">
                <div className="flex items-center justify-between text-xs text-gv-subtle">
                  <span className="text-cyan-300">{g.category.name}</span>
                  <span className="font-mono">v{g.currentVersion}</span>
                </div>
                <h3 className="mt-2 font-display text-xl font-bold text-white">{g.title}</h3>
                <p className="mt-1 text-xs text-gv-muted">
                  {formatNumber(g.downloadCount)} downloads • Source: {g.sourceType}
                </p>
                <div className="mt-4 flex gap-2">
                  <a href={`/api/games/${g.slug}/download`} className="gv-btn-primary flex-1 py-2 text-xs">
                    <Download className="h-3.5 w-3.5" />
                    Download ZIP
                  </a>
                  <Link to={`/play/${g.slug}`} className="gv-btn-secondary py-2 text-xs">
                    <Play className="h-3.5 w-3.5" /> Play
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="gv-panel py-16 text-center">
          <Package className="mx-auto h-10 w-10 text-gv-subtle" />
          <h3 className="mt-3 font-display text-lg font-bold text-white">No downloadable packages yet</h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-gv-muted">
            When the owner uploads a static HTML5 game ZIP via the Add Game page, it becomes both playable in the
            sandboxed player and downloadable here.
          </p>
          <Link to="/explore" className="gv-btn-secondary mt-5 text-xs">
            Browse All Games
          </Link>
        </div>
      )}
    </div>
  );
}
