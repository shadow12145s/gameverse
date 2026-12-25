import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Code2, Plus, ExternalLink, Eye } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDate, formatNumber } from '../lib/format';
import type { Game } from '../types';
import { AvailabilityBadge, PublishStatusBadge } from '../components/ui/StatusBadge';

export function DeveloperDashboardPage() {
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ games: Game[] }>('/api/user/developer-games')
      .then((d) => setGames(d.games))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
            <Code2 className="h-4 w-4" />
            Creator Studio
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold text-white">Developer Dashboard</h1>
          <p className="mt-1 text-sm text-gv-muted">
            Submit games via URL, ZIP upload, or GitHub repo. New developer submissions start as Drafts until published by the owner.
          </p>
        </div>
        <Link to="/add-game" className="gv-btn-primary">
          <Plus className="h-4 w-4" /> Submit New Game
        </Link>
      </div>

      {loading ? (
        <div className="gv-skeleton h-52 w-full" />
      ) : games.length === 0 ? (
        <div className="gv-panel py-16 text-center">
          <Code2 className="mx-auto h-10 w-10 text-gv-subtle" />
          <h3 className="mt-3 font-display text-lg font-bold text-white">No studio submissions yet</h3>
          <p className="mt-1 text-sm text-gv-muted">Use Add Game to import your first browser game link or ZIP package.</p>
          <Link to="/add-game" className="gv-btn-primary mt-5 text-xs">
            <Plus className="h-3.5 w-3.5" /> Add First Game
          </Link>
        </div>
      ) : (
        <div className="gv-panel overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-gv-border text-[11px] uppercase tracking-wider text-gv-subtle">
              <tr>
                <th className="px-4 py-3">Game</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Availability</th>
                <th className="px-4 py-3">Plays / Views</th>
                <th className="px-4 py-3">Updated</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gv-border">
              {games.map((g) => (
                <tr key={g.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-white">{g.title}</div>
                    <div className="text-xs text-gv-subtle">{g.category.name} • v{g.currentVersion}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-300">{g.sourceType}</td>
                  <td className="px-4 py-3"><PublishStatusBadge status={g.publishStatus} /></td>
                  <td className="px-4 py-3"><AvailabilityBadge status={g.availabilityStatus} compact /></td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-300 gv-tabular">
                    {formatNumber(g.playCount)} / {formatNumber(g.viewCount)}
                  </td>
                  <td className="px-4 py-3 text-xs text-gv-muted">{formatDate(g.updatedAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1.5">
                      <Link to={`/games/${g.slug}`} className="gv-btn-ghost px-2 py-1 text-xs" title="View">
                        <Eye className="h-3.5 w-3.5" />
                      </Link>
                      <Link to={`/play/${g.slug}`} className="gv-btn-ghost px-2 py-1 text-xs" title="Player">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
