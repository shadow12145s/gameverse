import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function RegisterPage() {
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [accountType, setAccountType] = useState<'USER' | 'DEVELOPER'>('USER');
  const [studioName, setStudioName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await register({
        email,
        username,
        displayName,
        password,
        accountType,
        studioName: accountType === 'DEVELOPER' ? studioName : undefined,
      });
      toast.success(`Account created! Welcome, ${user.displayName}.`);
      navigate(accountType === 'DEVELOPER' ? '/developer' : '/library');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[75vh] max-w-lg items-center px-4 py-12">
      <div className="gv-panel-elevated w-full p-8">
        <h1 className="font-display text-2xl font-bold text-white">Create Your Account</h1>
        <p className="mt-1 text-sm text-gv-muted">
          Join as a Player to track favorites &amp; reviews, or as a Developer to submit games.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['USER', 'DEVELOPER'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setAccountType(type)}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all ${
                  accountType === type
                    ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                    : 'border-gv-border bg-white/5 text-gv-muted hover:text-white'
                }`}
              >
                {type === 'USER' ? 'Player Account' : 'Developer Studio'}
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="gv-label">Display Name</label>
              <input
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Alex Rivera"
                className="gv-input"
              />
            </div>
            <div>
              <label className="gv-label">Username</label>
              <input
                required
                minLength={3}
                pattern="[a-zA-Z0-9_.\-]+"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="alex_plays"
                className="gv-input"
              />
            </div>
          </div>

          <div>
            <label className="gv-label">Email</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@example.com"
              className="gv-input"
            />
          </div>

          {accountType === 'DEVELOPER' && (
            <div>
              <label className="gv-label">Studio Name</label>
              <input
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                placeholder="Pixel Forge Interactive"
                className="gv-input"
              />
            </div>
          )}

          <div>
            <label className="gv-label">Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Use a strong unique password"
              className="gv-input"
            />
          </div>

          <button type="submit" disabled={submitting} className="gv-btn-primary w-full py-3">
            <UserPlus className="h-4 w-4" />
            {submitting ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-gv-muted">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-cyan-300 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
