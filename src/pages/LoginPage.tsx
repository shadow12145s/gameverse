import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Gamepad2, LogIn, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email, password);
      toast.success(`Welcome back, ${user.displayName}!`);
      if (next.startsWith('/') && !next.startsWith('//')) {
        navigate(next);
      } else {
        navigate('/');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[72vh] max-w-md items-center px-4 py-12">
      <div className="gv-panel-elevated w-full p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-violet-600 shadow-glow-cyan">
            <Gamepad2 className="h-6 w-6 text-slate-950" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-white">Sign in to GAMEVERSE</h1>
          <p className="mt-1 text-sm text-gv-muted">Access your library, reviews, or studio dashboard.</p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="gv-label" htmlFor="login-email">
              Email or Username
            </label>
            <input
              id="login-email"
              type="text"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="player@example.com"
              className="gv-input"
            />
          </div>
          <div>
            <label className="gv-label" htmlFor="login-pw">
              Password
            </label>
            <input
              id="login-pw"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="gv-input"
            />
          </div>
          <button type="submit" disabled={submitting} className="gv-btn-primary w-full py-3">
            <LogIn className="h-4 w-4" />
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 flex items-center gap-2 rounded-xl border border-gv-border bg-white/[0.03] px-3.5 py-2.5 text-[11px] text-gv-subtle">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
          Protected with scrypt hashing, HTTP-only SameSite sessions, and CSRF verification.
        </div>

        <p className="mt-6 text-center text-xs text-gv-muted">
          New to GAMEVERSE?{' '}
          <Link to="/register" className="font-semibold text-cyan-300 hover:underline">
            Create a free account
          </Link>
        </p>
      </div>
    </div>
  );
}
