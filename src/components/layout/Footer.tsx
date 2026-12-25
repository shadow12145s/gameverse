import { Link } from 'react-router-dom';
import { Github, ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-gv-border bg-gv-surface/70 safe-pb">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-1">
            <Link to="/" className="flex items-center gap-2.5">
              <img
                src="/logo.jpg"
                alt="GAMEVERSE Logo"
                className="h-9 w-9 rounded-xl border border-cyan-400/50 object-cover object-top shadow-glow-cyan"
              />
              <span className="font-display text-lg font-bold tracking-wider text-white">
                GAME<span className="text-cyan-400">VERSE</span>
              </span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-gv-muted">
              A full-stack browser game publishing, hosting, and distribution platform built for instant URL imports,
              sandboxed HTML5 hosting, and verified dual-mode launching.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                SSRF · CSP · Sandbox
              </span>
              <a
                href="https://github.com/shadow12145s"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-gv-border bg-white/5 px-3 py-1 text-[11px] font-medium text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200"
              >
                <Github className="h-3.5 w-3.5" />
                GitHub
              </a>
            </div>
          </div>

          <div>
            <h4 className="font-display text-sm font-bold uppercase tracking-wider text-white">Discover</h4>
            <ul className="mt-3 space-y-2 text-sm text-gv-muted">
              <li><Link to="/explore" className="hover:text-cyan-300">Explore Games</Link></li>
              <li><Link to="/categories" className="hover:text-cyan-300">Categories</Link></li>
              <li><Link to="/downloads" className="hover:text-cyan-300">Downloads</Link></li>
              <li><Link to="/library" className="hover:text-cyan-300">My Library</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-display text-sm font-bold uppercase tracking-wider text-white">Creators</h4>
            <ul className="mt-3 space-y-2 text-sm text-gv-muted">
              <li><Link to="/add-game" className="hover:text-cyan-300">Add Game by Link</Link></li>
              <li><Link to="/developer" className="hover:text-cyan-300">Developer Dashboard</Link></li>
              <li><Link to="/admin" className="hover:text-cyan-300">Admin Dashboard</Link></li>
              <li><Link to="/register" className="hover:text-cyan-300">Create Studio Account</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="font-display text-sm font-bold uppercase tracking-wider text-white">Platform</h4>
            <ul className="mt-3 space-y-2 text-sm text-gv-muted">
              <li><Link to="/about" className="hover:text-cyan-300">About GAMEVERSE</Link></li>
              <li><Link to="/contact" className="hover:text-cyan-300">Contact &amp; Support</Link></li>
              <li><Link to="/privacy" className="hover:text-cyan-300">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-cyan-300">Terms &amp; Conditions</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-gv-border pt-6 text-xs text-gv-subtle sm:flex-row">
          <p>&copy; {new Date().getFullYear()} GAMEVERSE v2.0.0. All rights reserved.</p>
          <p>External games remain the property of their respective developers and websites.</p>
        </div>
      </div>
    </footer>
  );
}
