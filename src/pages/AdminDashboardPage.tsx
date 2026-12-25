import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  LayoutDashboard,
  Gamepad2,
  Users,
  Layers,
  MessageSquare,
  Flag,
  BarChart3,
  Settings,
  ShieldAlert,
  Plus,
  Pencil,
  Trash2,
  Star,
  Globe,
  Mail,
  Archive,
  Save,
  CheckCircle2,
  EyeOff,
  Eye,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDateTime, formatNumber } from '../lib/format';
import type { Game, GameCategory, LaunchMode, PublishStatus } from '../types';
import { useToast } from '../context/ToastContext';
import { AvailabilityBadge, PublishStatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';

type AdminTab =
  | 'overview'
  | 'games'
  | 'users'
  | 'categories'
  | 'reviews'
  | 'reports'
  | 'analytics'
  | 'imports'
  | 'messages'
  | 'settings'
  | 'logs';

interface OverviewPayload {
  metrics: {
    totalGames: number;
    publishedGames: number;
    draftGames: number;
    pendingUrlGames: number;
    totalUsers: number;
    totalViews: number;
    totalPlays: number;
    totalDownloads: number;
    openReports: number;
    totalReviews: number;
  };
  recentLogs: { id: string; action: string; targetType: string; severity: string; actorEmail: string | null; createdAt: string }[];
}

export function AdminDashboardPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<AdminTab>('overview');

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [categories, setCategories] = useState<GameCategory[]>([]);
  const [usersList, setUsersList] = useState<
    { id: string; email: string; username: string; displayName: string; role: string; isActive: boolean; reviewCount: number; createdAt: string }[]
  >([]);
  const [reviewsList, setReviewsList] = useState<
    { id: string; title: string; body: string; rating: number; isHidden: boolean; gameTitle: string; authorEmail: string; createdAt: string }[]
  >([]);
  const [reportsList, setReportsList] = useState<
    { id: string; reason: string; details: string; status: string; resolution: string | null; gameTitle: string; reporterEmail: string; createdAt: string }[]
  >([]);
  const [analytics, setAnalytics] = useState<{
    topGames: { id: string; title: string; categoryName: string; views: number; plays: number; downloads: number; rating: number }[];
    bySource: { sourceType: string; count: number }[];
    byCategory: { name: string; count: number; plays: number }[];
  } | null>(null);
  const [importsData, setImportsData] = useState<{
    uploads: Record<string, unknown>[];
    githubImports: Record<string, unknown>[];
  } | null>(null);
  const [messages, setMessages] = useState<Record<string, unknown>[]>([]);
  const [logs, setLogs] = useState<
    { id: string; action: string; targetType: string; severity: string; actorEmail: string | null; ipAddress: string | null; details: unknown; createdAt: string }[]
  >([]);
  const [settings, setSettings] = useState<Record<string, unknown>>({});

  // Category creation
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  // Edit Game Modal
  const [editing, setEditing] = useState<Game | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editShortDesc, setEditShortDesc] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editRepoUrl, setEditRepoUrl] = useState('');
  const [editThumb, setEditThumb] = useState('');
  const [editCatId, setEditCatId] = useState('');
  const [editLaunchMode, setEditLaunchMode] = useState<LaunchMode>('AUTO_FALLBACK');
  const [editPublishStatus, setEditPublishStatus] = useState<PublishStatus>('PUBLISHED');
  const [editFeatured, setEditFeatured] = useState(false);
  const [editTrending, setEditTrending] = useState(false);
  const [editControls, setEditControls] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [probing, setProbing] = useState(false);

  const openEditModal = useCallback((g: Game) => {
    setEditing(g);
    setEditTitle(g.title);
    setEditShortDesc(g.shortDescription);
    setEditDesc(g.description);
    setEditUrl(g.urls.originalUrl || g.urls.externalUrl || '');
    setEditRepoUrl(g.urls.repoUrl || '');
    setEditThumb(g.thumbnailUrl || '');
    setEditCatId(g.category.id);
    setEditLaunchMode(g.launchMode);
    setEditPublishStatus(g.publishStatus);
    setEditFeatured(g.isFeatured);
    setEditTrending(g.isTrending);
    setEditControls(g.controls || '');
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [ov, gm, cats] = await Promise.all([
        apiFetch<OverviewPayload>('/api/admin/overview'),
        apiFetch<{ items: Game[] }>('/api/admin/games?limit=100'),
        apiFetch<{ categories: GameCategory[] }>('/api/categories'),
      ]);
      setOverview(ov);
      setGames(gm.items);
      setCategories(cats.categories);
      const editId = params.get('edit');
      if (editId) {
        const target = gm.items.find((x) => x.id === editId || x.slug === editId);
        if (target) {
          openEditModal(target);
          setTab('games');
          const next = new URLSearchParams(params);
          next.delete('edit');
          setParams(next, { replace: true });
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load admin overview.');
    }
  }, [openEditModal, params, setParams, toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (tab === 'users') {
      apiFetch<{ users: typeof usersList }>('/api/admin/users').then((d) => setUsersList(d.users)).catch(() => {});
    } else if (tab === 'reviews') {
      apiFetch<{ reviews: typeof reviewsList }>('/api/admin/reviews').then((d) => setReviewsList(d.reviews)).catch(() => {});
    } else if (tab === 'reports') {
      apiFetch<{ reports: typeof reportsList }>('/api/admin/reports').then((d) => setReportsList(d.reports)).catch(() => {});
    } else if (tab === 'analytics') {
      apiFetch<NonNullable<typeof analytics>>('/api/admin/analytics').then(setAnalytics).catch(() => {});
    } else if (tab === 'imports') {
      apiFetch<NonNullable<typeof importsData>>('/api/admin/imports').then(setImportsData).catch(() => {});
    } else if (tab === 'messages') {
      apiFetch<{ messages: Record<string, unknown>[] }>('/api/admin/messages').then((d) => setMessages(d.messages)).catch(() => {});
    } else if (tab === 'settings') {
      apiFetch<{ settings: Record<string, unknown> }>('/api/admin/settings').then((d) => setSettings(d.settings)).catch(() => {});
    } else if (tab === 'logs') {
      apiFetch<{ logs: typeof logs }>('/api/admin/logs').then((d) => setLogs(d.logs)).catch(() => {});
    }
  }, [tab]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditSaving(true);
    try {
      await apiFetch(`/api/admin/games/${editing.id}`, {
        method: 'PATCH',
        json: {
          title: editTitle,
          shortDescription: editShortDesc,
          description: editDesc,
          categoryId: editCatId,
          originalUrl: editUrl.trim() || null,
          embedUrl: editUrl.trim() || null,
          externalUrl: editUrl.trim() || null,
          repoUrl: editRepoUrl.trim() || null,
          thumbnailUrl: editThumb.trim() || null,
          launchMode: editLaunchMode,
          publishStatus: editPublishStatus,
          isFeatured: editFeatured,
          isTrending: editTrending,
          controls: editControls || null,
        },
      });
      toast.success(`Updated "${editTitle}".`);
      setEditing(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleProbeFrame = async (gameId: string) => {
    setProbing(true);
    try {
      const res = await apiFetch<{ verdict: string }>(`/api/admin/games/${gameId}/probe-frame`, { method: 'POST' });
      toast.info(res.verdict);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Probe failed.');
    } finally {
      setProbing(false);
    }
  };

  const handleDeleteGame = async (g: Game) => {
    if (!window.confirm(`Permanently delete "${g.title}" and its hosted files?`)) return;
    try {
      await apiFetch(`/api/admin/games/${g.id}`, { method: 'DELETE' });
      toast.success(`Deleted "${g.title}".`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const togglePublish = async (g: Game) => {
    const next: PublishStatus = g.publishStatus === 'PUBLISHED' ? 'UNPUBLISHED' : 'PUBLISHED';
    await apiFetch(`/api/admin/games/${g.id}`, { method: 'PATCH', json: { publishStatus: next } });
    toast.success(`${g.title} → ${next}`);
    await loadAll();
  };

  const toggleFeature = async (g: Game) => {
    await apiFetch(`/api/admin/games/${g.id}`, { method: 'PATCH', json: { isFeatured: !g.isFeatured } });
    await loadAll();
  };

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'games', label: 'Games', icon: Gamepad2 },
    { id: 'imports', label: 'ZIP & GitHub', icon: Archive },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'categories', label: 'Categories', icon: Layers },
    { id: 'reviews', label: 'Reviews', icon: MessageSquare },
    { id: 'reports', label: 'Reports', icon: Flag },
    { id: 'messages', label: 'Inbox', icon: Mail },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'logs', label: 'Security Logs', icon: ShieldAlert },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Owner Admin Dashboard</h1>
          <p className="text-sm text-gv-muted">Full control over GAMEVERSE library, URLs, builds, users, and security logs.</p>
        </div>
        <Link to="/add-game" className="gv-btn-primary">
          <Plus className="h-4 w-4" /> + Add Game
        </Link>
      </div>

      {/* Horizontal pill nav */}
      <div className="mb-6 flex gap-1.5 overflow-x-auto pb-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all ${
                tab === item.id
                  ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                  : 'border-gv-border bg-gv-surface text-gv-muted hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              { label: 'Total Games', val: overview.metrics.totalGames, cls: 'text-white' },
              { label: 'Published', val: overview.metrics.publishedGames, cls: 'text-emerald-400' },
              { label: 'Drafts', val: overview.metrics.draftGames, cls: 'text-slate-300' },
              { label: 'URLs Pending', val: overview.metrics.pendingUrlGames, cls: 'text-amber-400' },
              { label: 'Total Users', val: overview.metrics.totalUsers, cls: 'text-cyan-400' },
              { label: 'Total Views', val: formatNumber(overview.metrics.totalViews), cls: 'text-sky-300' },
              { label: 'Total Plays', val: formatNumber(overview.metrics.totalPlays), cls: 'text-violet-300' },
              { label: 'Open Reports', val: overview.metrics.openReports, cls: overview.metrics.openReports > 0 ? 'text-rose-400' : 'text-emerald-400' },
            ].map((k) => (
              <div key={k.label} className="gv-panel p-5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-gv-subtle">{k.label}</div>
                <div className={`mt-2 font-display text-3xl font-bold gv-tabular ${k.cls}`}>{k.val}</div>
              </div>
            ))}
          </div>

          <div className="gv-panel p-6">
            <h2 className="font-display text-lg font-bold text-white">Recent Audit Activity</h2>
            <div className="mt-4 divide-y divide-gv-border text-xs">
              {overview.recentLogs.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${l.severity === 'SECURITY' ? 'bg-rose-500/20 text-rose-300' : l.severity === 'WARN' ? 'bg-amber-500/20 text-amber-300' : 'bg-white/10 text-slate-300'}`}>
                      {l.severity}
                    </span>
                    <span className="font-mono text-white">{l.action}</span>
                    <span className="text-gv-subtle">{l.actorEmail || 'system'}</span>
                  </div>
                  <span className="text-gv-subtle">{formatDateTime(l.createdAt)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* GAMES MANAGEMENT */}
      {tab === 'games' && (
        <div className="gv-panel overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-gv-border text-[11px] uppercase tracking-wider text-gv-subtle">
              <tr>
                <th className="px-4 py-3">Game</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">URL / Availability</th>
                <th className="px-4 py-3">Stats</th>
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
                  <td className="px-4 py-3">
                    <AvailabilityBadge status={g.availabilityStatus} compact />
                    {g.urls.websiteDomain && <div className="mt-1 font-mono text-[10px] text-gv-subtle">{g.urls.websiteDomain}</div>}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-gv-muted gv-tabular">
                    {g.playCount}p / {g.viewCount}v
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" onClick={() => toggleFeature(g)} className={`rounded-lg p-1.5 hover:bg-white/10 ${g.isFeatured ? 'text-amber-400' : 'text-gv-subtle'}`} title="Toggle Featured">
                        <Star className={`h-4 w-4 ${g.isFeatured ? 'fill-amber-400' : ''}`} />
                      </button>
                      <button type="button" onClick={() => togglePublish(g)} className="rounded-lg p-1.5 text-emerald-300 hover:bg-white/10" title="Toggle Publish">
                        {g.publishStatus === 'PUBLISHED' ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                      {(g.urls.originalUrl || g.urls.externalUrl) && (
                        <button type="button" onClick={() => handleProbeFrame(g.id)} disabled={probing} className="rounded-lg p-1.5 text-sky-300 hover:bg-white/10" title="Re-check iframe headers">
                          <Globe className="h-4 w-4" />
                        </button>
                      )}
                      <button type="button" onClick={() => openEditModal(g)} className="rounded-lg p-1.5 text-cyan-300 hover:bg-white/10" title="Edit Game & URL">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => handleDeleteGame(g)} className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15" title="Delete Game">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* USERS */}
      {tab === 'users' && (
        <div className="gv-panel overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-gv-border text-[11px] uppercase tracking-wider text-gv-subtle">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Reviews</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gv-border">
              {usersList.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-white">{u.displayName}</div>
                    <div className="text-xs text-gv-subtle">{u.email} • @{u.username}</div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/users/${u.id}`, { method: 'PATCH', json: { role: e.target.value } });
                        toast.success('Role updated.');
                        setUsersList((prev) => prev.map((x) => (x.id === u.id ? { ...x, role: e.target.value } : x)));
                      }}
                      className="gv-input py-1 text-xs"
                    >
                      <option value="USER">USER</option>
                      <option value="DEVELOPER">DEVELOPER</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className={u.isActive ? 'text-emerald-300' : 'text-rose-400'}>{u.isActive ? 'Active' : 'Disabled'}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{u.reviewCount}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiFetch(`/api/admin/users/${u.id}`, { method: 'PATCH', json: { isActive: !u.isActive } });
                          setUsersList((prev) => prev.map((x) => (x.id === u.id ? { ...x, isActive: !u.isActive } : x)));
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : 'Action denied.');
                        }
                      }}
                      className="gv-btn-secondary px-3 py-1 text-xs"
                    >
                      {u.isActive ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* CATEGORIES */}
      {tab === 'categories' && (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiFetch('/api/admin/categories', { method: 'POST', json: { name: newCatName, description: newCatDesc } });
                setNewCatName('');
                setNewCatDesc('');
                toast.success('Category added.');
                await loadAll();
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Failed to create category.');
              }
            }}
            className="gv-panel grid gap-3 p-5 sm:grid-cols-12"
          >
            <input required value={newCatName} onChange={(e) => setNewCatName(e.target.value)} placeholder="New category name" className="gv-input sm:col-span-4" />
            <input required value={newCatDesc} onChange={(e) => setNewCatDesc(e.target.value)} placeholder="Short description..." className="gv-input sm:col-span-6" />
            <button type="submit" className="gv-btn-primary text-xs sm:col-span-2">Add</button>
          </form>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((c) => (
              <div key={c.id} className="gv-panel flex items-start justify-between p-4">
                <div>
                  <h4 className="font-display font-bold text-white">{c.name}</h4>
                  <p className="text-xs text-gv-muted">{c.description}</p>
                  <p className="mt-1 font-mono text-[10px] text-gv-subtle">{c.gameCount ?? 0} games</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(`/api/admin/categories/${c.id}`, { method: 'DELETE' });
                      toast.success('Category deleted.');
                      await loadAll();
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : 'Cannot delete category.');
                    }
                  }}
                  className="rounded p-1.5 text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* REVIEWS */}
      {tab === 'reviews' && (
        <div className="gv-panel divide-y divide-gv-border">
          {reviewsList.length === 0 ? (
            <p className="p-8 text-center text-sm text-gv-muted">No player reviews submitted yet.</p>
          ) : (
            reviewsList.map((r) => (
              <div key={r.id} className="flex flex-wrap items-start justify-between gap-4 p-4">
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-cyan-300">{r.gameTitle}</span>
                    <span className="text-amber-300">{r.rating}★</span>
                    {r.isHidden && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">Hidden</span>}
                  </div>
                  <h4 className="mt-1 text-sm font-semibold text-white">{r.title}</h4>
                  <p className="mt-1 text-xs text-gv-muted">{r.body}</p>
                  <p className="mt-1 text-[10px] text-gv-subtle">{r.authorEmail} • {formatDateTime(r.createdAt)}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/reviews/${r.id}`, { method: 'PATCH', json: { isHidden: !r.isHidden } });
                      setReviewsList((prev) => prev.map((x) => (x.id === r.id ? { ...x, isHidden: !x.isHidden } : x)));
                    }}
                    className="gv-btn-secondary px-3 py-1 text-xs"
                  >
                    {r.isHidden ? 'Restore' : 'Hide'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/reviews/${r.id}`, { method: 'DELETE' });
                      setReviewsList((prev) => prev.filter((x) => x.id !== r.id));
                    }}
                    className="gv-btn-danger px-3 py-1 text-xs"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* REPORTS */}
      {tab === 'reports' && (
        <div className="gv-panel divide-y divide-gv-border">
          {reportsList.length === 0 ? (
            <p className="p-8 text-center text-sm text-gv-muted">Zero open reports.</p>
          ) : (
            reportsList.map((r) => (
              <div key={r.id} className="flex flex-wrap items-start justify-between gap-4 p-4">
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-white">{r.gameTitle}</span>
                    <span className="rounded bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] text-rose-200">{r.status}</span>
                  </div>
                  <div className="mt-1 text-xs font-semibold text-amber-200">{r.reason}</div>
                  <p className="mt-1 text-xs text-gv-muted">{r.details}</p>
                  <p className="mt-1 text-[10px] text-gv-subtle">From {r.reporterEmail} • {formatDateTime(r.createdAt)}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/reports/${r.id}`, { method: 'PATCH', json: { status: 'RESOLVED' } });
                      setReportsList((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: 'RESOLVED' } : x)));
                      toast.success('Report resolved.');
                    }}
                    className="gv-btn-primary px-3 py-1 text-xs"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/reports/${r.id}`, { method: 'PATCH', json: { status: 'DISMISSED' } });
                      setReportsList((prev) => prev.map((x) => (x.id === r.id ? { ...x, status: 'DISMISSED' } : x)));
                    }}
                    className="gv-btn-secondary px-3 py-1 text-xs"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* IMPORTS HISTORY */}
      {tab === 'imports' && importsData && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="gv-panel p-5">
            <h3 className="font-display text-base font-bold text-white">ZIP Package Uploads</h3>
            {importsData.uploads.length === 0 ? (
              <p className="mt-4 text-xs text-gv-subtle">No ZIP uploads yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-gv-border text-xs">
                {importsData.uploads.map((u) => (
                  <li key={String(u.id)} className="py-2.5">
                    <div className="flex justify-between">
                      <span className="font-semibold text-white">{String(u.original_filename)}</span>
                      <span className="font-mono text-cyan-300">{String(u.status)}</span>
                    </div>
                    <p className="text-gv-subtle">{String(u.game_title || '')} • {formatDateTime(String(u.created_at))}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="gv-panel p-5">
            <h3 className="font-display text-base font-bold text-white">GitHub Imports</h3>
            {importsData.githubImports.length === 0 ? (
              <p className="mt-4 text-xs text-gv-subtle">No GitHub imports yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-gv-border text-xs">
                {importsData.githubImports.map((gi) => (
                  <li key={String(gi.id)} className="py-2.5">
                    <div className="flex justify-between">
                      <span className="font-semibold text-white">{String(gi.owner)}/{String(gi.repo)}</span>
                      <span className="font-mono text-cyan-300">{String(gi.status)}</span>
                    </div>
                    <p className="text-gv-subtle">{String(gi.branch)} • {formatDateTime(String(gi.created_at))}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* INBOX */}
      {tab === 'messages' && (
        <div className="gv-panel divide-y divide-gv-border">
          {messages.length === 0 ? (
            <p className="p-8 text-center text-sm text-gv-muted">No contact messages yet.</p>
          ) : (
            messages.map((m) => (
              <div key={String(m.id)} className="p-4 text-xs">
                <div className="flex justify-between">
                  <strong className="text-sm text-white">{String(m.subject)}</strong>
                  <span className="text-gv-subtle">{formatDateTime(String(m.created_at))}</span>
                </div>
                <p className="text-cyan-300">{String(m.name)} &lt;{String(m.email)}&gt;</p>
                <p className="mt-2 whitespace-pre-line text-gv-muted">{String(m.message)}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* ANALYTICS */}
      {tab === 'analytics' && analytics && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="gv-panel p-5">
            <h3 className="font-display text-base font-bold text-white">Top Titles (Views / Plays / Downloads)</h3>
            <ul className="mt-4 divide-y divide-gv-border text-xs">
              {analytics.topGames.map((g) => (
                <li key={g.id} className="flex justify-between py-2.5">
                  <div>
                    <div className="font-semibold text-white">{g.title}</div>
                    <div className="text-gv-subtle">{g.categoryName}</div>
                  </div>
                  <div className="font-mono text-cyan-300 gv-tabular">{g.views}v • {g.plays}p • {g.downloads}d</div>
                </li>
              ))}
            </ul>
          </div>
          <div className="gv-panel p-5">
            <h3 className="font-display text-base font-bold text-white">Games by Source Type</h3>
            <div className="mt-4 space-y-2.5">
              {analytics.bySource.map((s) => (
                <div key={s.sourceType} className="flex items-center justify-between rounded-xl border border-gv-border bg-white/[0.02] px-4 py-2.5 text-xs">
                  <span className="font-mono text-white">{s.sourceType}</span>
                  <span className="font-mono text-cyan-300 gv-tabular">{s.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {tab === 'settings' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiFetch('/api/admin/settings', { method: 'PUT', json: settings });
            toast.success('Website settings saved.');
          }}
          className="gv-panel max-w-2xl space-y-4 p-6"
        >
          <div>
            <label className="gv-label">Platform Name</label>
            <input
              value={String(settings.siteName || 'GAMEVERSE')}
              onChange={(e) => setSettings((s) => ({ ...s, siteName: e.target.value }))}
              className="gv-input"
            />
          </div>
          <div>
            <label className="gv-label">Tagline</label>
            <input
              value={String(settings.tagline || '')}
              onChange={(e) => setSettings((s) => ({ ...s, tagline: e.target.value }))}
              className="gv-input"
            />
          </div>
          <div>
            <label className="gv-label">Announcement Banner (optional)</label>
            <input
              value={String(settings.announcementBanner || '')}
              onChange={(e) => setSettings((s) => ({ ...s, announcementBanner: e.target.value }))}
              className="gv-input"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={Boolean(settings.allowRegistration)}
              onChange={(e) => setSettings((s) => ({ ...s, allowRegistration: e.target.checked }))}
              className="h-4 w-4 accent-cyan-400"
            />
            Allow new player &amp; developer registrations
          </label>
          <button type="submit" className="gv-btn-primary">
            <Save className="h-4 w-4" /> Save Settings
          </button>
        </form>
      )}

      {/* SECURITY LOGS */}
      {tab === 'logs' && (
        <div className="gv-panel overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead className="border-b border-gv-border uppercase tracking-wider text-gv-subtle">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gv-border font-mono">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 text-gv-subtle">{formatDateTime(l.createdAt)}</td>
                  <td className="px-4 py-2.5">
                    <span className={l.severity === 'SECURITY' ? 'text-rose-400' : l.severity === 'WARN' ? 'text-amber-300' : 'text-cyan-300'}>
                      {l.severity}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-white">{l.action}</td>
                  <td className="px-4 py-2.5 text-gv-muted">{l.actorEmail || 'system'}</td>
                  <td className="px-4 py-2.5 text-gv-subtle">{l.ipAddress || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* EDIT GAME MODAL */}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Edit: ${editing?.title || ''}`} maxWidth="max-w-2xl">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="gv-label">Game Name</label>
              <input required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="gv-input" />
            </div>
            <div className="sm:col-span-2">
              <label className="gv-label">Live Game URL (leave empty if pending)</label>
              <input type="url" value={editUrl} onChange={(e) => setEditUrl(e.target.value)} placeholder="https://..." className="gv-input" />
            </div>
            <div className="sm:col-span-2">
              <label className="gv-label">GitHub Repository URL (optional)</label>
              <input type="url" value={editRepoUrl} onChange={(e) => setEditRepoUrl(e.target.value)} placeholder="https://github.com/owner/repo" className="gv-input" />
            </div>
            <div className="sm:col-span-2">
              <label className="gv-label">Thumbnail URL</label>
              <input value={editThumb} onChange={(e) => setEditThumb(e.target.value)} placeholder="https://... or /uploads/images/..." className="gv-input" />
            </div>
            <div>
              <label className="gv-label">Category</label>
              <select value={editCatId} onChange={(e) => setEditCatId(e.target.value)} className="gv-input">
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="gv-label">Launch Mode</label>
              <select value={editLaunchMode} onChange={(e) => setEditLaunchMode(e.target.value as LaunchMode)} className="gv-input">
                <option value="AUTO_FALLBACK">Auto Fallback</option>
                <option value="BOTH">Both</option>
                <option value="EMBED_ONLY">Embed Only</option>
                <option value="EXTERNAL_ONLY">External Only</option>
              </select>
            </div>
            <div>
              <label className="gv-label">Publish Status</label>
              <select value={editPublishStatus} onChange={(e) => setEditPublishStatus(e.target.value as PublishStatus)} className="gv-input">
                <option value="PUBLISHED">PUBLISHED</option>
                <option value="DRAFT">DRAFT</option>
                <option value="UNPUBLISHED">UNPUBLISHED</option>
                <option value="ARCHIVED">ARCHIVED</option>
              </select>
            </div>
            <div className="flex items-end gap-4 pb-2 text-xs text-slate-200">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={editFeatured} onChange={(e) => setEditFeatured(e.target.checked)} className="accent-violet-400" />
                Featured
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={editTrending} onChange={(e) => setEditTrending(e.target.checked)} className="accent-amber-400" />
                Trending
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="gv-label">Short Description</label>
              <input value={editShortDesc} onChange={(e) => setEditShortDesc(e.target.value)} className="gv-input" />
            </div>
            <div className="sm:col-span-2">
              <label className="gv-label">Full Description</label>
              <textarea rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} className="gv-input resize-none" />
            </div>
            <div className="sm:col-span-2">
              <label className="gv-label">Controls</label>
              <input value={editControls} onChange={(e) => setEditControls(e.target.value)} className="gv-input" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditing(null)} className="gv-btn-secondary text-xs">Cancel</button>
            <button type="submit" disabled={editSaving} className="gv-btn-primary text-xs">
              {editSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
