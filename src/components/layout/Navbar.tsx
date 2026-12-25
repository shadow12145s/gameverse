import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Gamepad2,
  Search,
  Menu,
  X,
  Plus,
  Shield,
  Library,
  User as UserIcon,
  LogOut,
  Code2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const NAV_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/explore', label: 'Explore' },
  { to: '/categories', label: 'Categories' },
  { to: '/downloads', label: 'Downloads' },
  { to: '/about', label: 'About' },
];

export function Navbar() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchText, setSearchText] = useState('');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchText.trim();
    navigate(q ? `/explore?search=${encodeURIComponent(q)}` : '/explore');
    setMobileOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Signed out safely.');
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-50 border-b border-gv-border bg-gv-bg/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        {/* Brand */}
        <Link to="/" className="flex shrink-0 items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-violet-600 shadow-glow-cyan">
            <Gamepad2 className="h-5 w-5 text-slate-950" />
          </div>
          <div className="flex flex-col leading-none">
            <span className="font-display text-lg font-bold tracking-wider text-white">
              GAME<span className="text-cyan-400">VERSE</span>
            </span>
            <span className="font-mono text-[9px] tracking-[0.22em] text-gv-subtle">PLATFORM v2.0</span>
          </div>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.to === '/'}
              className={({ isActive }) =>
                `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-cyan-400/10 text-cyan-300'
                    : 'text-gv-muted hover:bg-white/5 hover:text-white'
                }`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>

        {/* Search */}
        <form onSubmit={handleSearch} className="relative hidden max-w-xs flex-1 md:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gv-subtle" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search games..."
            className="w-full rounded-xl border border-gv-border bg-white/5 py-1.5 pl-9 pr-3 text-sm text-white placeholder:text-gv-subtle focus:border-cyan-400/60 focus:bg-slate-950/90 focus:outline-none"
          />
        </form>

        {/* Right actions */}
        <div className="hidden items-center gap-2 lg:flex">
          {user && (user.role === 'ADMIN' || user.role === 'DEVELOPER') && (
            <Link to="/add-game" className="gv-btn-primary px-3.5 py-2 text-xs">
              <Plus className="h-3.5 w-3.5" />
              Add Game
            </Link>
          )}
          {user?.role === 'ADMIN' && (
            <Link to="/admin" className="gv-btn-secondary px-3 py-2 text-xs" title="Admin Dashboard">
              <Shield className="h-3.5 w-3.5 text-cyan-400" />
              Admin
            </Link>
          )}
          {user?.role === 'DEVELOPER' && (
            <Link to="/developer" className="gv-btn-secondary px-3 py-2 text-xs">
              <Code2 className="h-3.5 w-3.5 text-violet-400" />
              Studio
            </Link>
          )}
          {user ? (
            <div className="flex items-center gap-1.5">
              <Link to="/library" className="gv-btn-ghost px-2.5 py-2 text-xs" title="My Library">
                <Library className="h-4 w-4" />
              </Link>
              <Link
                to="/profile"
                className="inline-flex items-center gap-2 rounded-xl border border-gv-border bg-white/5 px-2.5 py-1.5 text-xs font-medium text-white hover:border-cyan-400/40"
              >
                <UserIcon className="h-3.5 w-3.5 text-cyan-300" />
                <span className="max-w-[96px] truncate">{user.displayName}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="gv-btn-ghost px-2 py-2 text-gv-muted hover:text-rose-300"
                title="Logout"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/login" className="gv-btn-ghost text-xs">
                Sign In
              </Link>
              <Link to="/register" className="gv-btn-secondary px-3.5 py-2 text-xs">
                Join Free
              </Link>
            </div>
          )}
        </div>

        {/* Mobile trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="rounded-xl border border-gv-border bg-white/5 p-2 text-white lg:hidden"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="border-t border-gv-border bg-gv-surface px-4 pb-5 pt-3 lg:hidden">
          <form onSubmit={handleSearch} className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gv-subtle" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search games, genres, studios..."
              className="gv-input pl-9"
            />
          </form>
          <div className="grid grid-cols-2 gap-1.5">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setMobileOpen(false)}
                className="rounded-xl px-3 py-2 text-sm font-medium text-gv-muted hover:bg-white/5 hover:text-white"
              >
                {l.label}
              </Link>
            ))}
            <Link
              to="/contact"
              onClick={() => setMobileOpen(false)}
              className="rounded-xl px-3 py-2 text-sm font-medium text-gv-muted hover:bg-white/5 hover:text-white"
            >
              Contact
            </Link>
          </div>
          <div className="mt-4 flex flex-col gap-2 border-t border-gv-border pt-4">
            {user ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <Link to="/library" onClick={() => setMobileOpen(false)} className="gv-btn-secondary flex-1 text-xs">
                    <Library className="h-3.5 w-3.5" /> My Library
                  </Link>
                  <Link to="/profile" onClick={() => setMobileOpen(false)} className="gv-btn-secondary flex-1 text-xs">
                    <UserIcon className="h-3.5 w-3.5" /> Profile
                  </Link>
                </div>
                {(user.role === 'ADMIN' || user.role === 'DEVELOPER') && (
                  <div className="flex flex-wrap gap-2">
                    <Link to="/add-game" onClick={() => setMobileOpen(false)} className="gv-btn-primary flex-1 text-xs">
                      <Plus className="h-3.5 w-3.5" /> Add Game
                    </Link>
                    {user.role === 'ADMIN' ? (
                      <Link to="/admin" onClick={() => setMobileOpen(false)} className="gv-btn-secondary flex-1 text-xs">
                        <Shield className="h-3.5 w-3.5 text-cyan-400" /> Admin Panel
                      </Link>
                    ) : (
                      <Link to="/developer" onClick={() => setMobileOpen(false)} className="gv-btn-secondary flex-1 text-xs">
                        <Code2 className="h-3.5 w-3.5 text-violet-400" /> Dev Studio
                      </Link>
                    )}
                  </div>
                )}
                <button type="button" onClick={handleLogout} className="gv-btn-danger w-full text-xs">
                  <LogOut className="h-3.5 w-3.5" /> Sign Out
                </button>
              </>
            ) : (
              <div className="flex gap-2">
                <Link to="/login" onClick={() => setMobileOpen(false)} className="gv-btn-secondary flex-1 text-xs">
                  Sign In
                </Link>
                <Link to="/register" onClick={() => setMobileOpen(false)} className="gv-btn-primary flex-1 text-xs">
                  Create Account
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
