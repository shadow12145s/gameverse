import React, { useState } from 'react';
import { Save, Shield, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch } from '../lib/api';
import { formatDate } from '../lib/format';

export function ProfilePage() {
  const { user, refresh } = useAuth();
  const toast = useToast();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [studioName, setStudioName] = useState(user?.developerProfile?.studioName || '');
  const [websiteUrl, setWebsiteUrl] = useState(user?.developerProfile?.websiteUrl || '');
  const [saving, setSaving] = useState(false);

  if (!user) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        json: {
          displayName,
          bio,
          avatarUrl: avatarUrl.trim() || null,
          ...(user.role === 'DEVELOPER' || user.role === 'ADMIN'
            ? { studioName, websiteUrl: websiteUrl.trim() || undefined }
            : {}),
        },
      });
      await refresh();
      toast.success('Profile updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-10 sm:px-6">
      <div className="gv-panel-elevated flex flex-wrap items-center gap-5 p-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-violet-600 text-slate-950">
          {user.avatarUrl ? (
            <img src={user.avatarUrl} alt={user.displayName} className="h-full w-full rounded-2xl object-cover" />
          ) : (
            <UserIcon className="h-8 w-8" />
          )}
        </div>
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-white">{user.displayName}</h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-400/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-cyan-200">
              <Shield className="h-3 w-3" /> {user.role}
            </span>
          </div>
          <p className="text-sm text-gv-muted">
            @{user.username} • {user.email}
          </p>
          <p className="mt-1 text-xs text-gv-subtle">Member since {formatDate(user.createdAt)}</p>
        </div>
      </div>

      <form onSubmit={handleSave} className="gv-panel space-y-4 p-6">
        <h2 className="font-display text-lg font-bold text-white">Profile Settings</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="gv-label">Display Name</label>
            <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="gv-input" />
          </div>
          <div>
            <label className="gv-label">Avatar Image URL</label>
            <input
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://..."
              className="gv-input"
            />
          </div>
        </div>
        <div>
          <label className="gv-label">Bio</label>
          <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className="gv-input resize-none" />
        </div>

        {(user.role === 'DEVELOPER' || user.role === 'ADMIN') && (
          <div className="grid gap-4 border-t border-gv-border pt-4 sm:grid-cols-2">
            <div>
              <label className="gv-label">Studio Name</label>
              <input value={studioName} onChange={(e) => setStudioName(e.target.value)} className="gv-input" />
            </div>
            <div>
              <label className="gv-label">Studio Website</label>
              <input value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://..." className="gv-input" />
            </div>
          </div>
        )}

        <button type="submit" disabled={saving} className="gv-btn-primary">
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>
    </div>
  );
}
