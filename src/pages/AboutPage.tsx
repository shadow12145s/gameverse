import { Link } from 'react-router-dom';
import { Gamepad2, GitBranch, Link2, Lock, ShieldCheck, Upload } from 'lucide-react';

export function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-12 px-4 py-12 sm:px-6">
      <div className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-400/10 px-3 py-1 font-mono text-[11px] text-cyan-300">
          GAMEVERSE v2.0.0
        </span>
        <h1 className="mt-4 font-display text-4xl font-bold text-white sm:text-5xl">
          Built for Instant Web Game Publishing
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-gv-muted">
          GAMEVERSE is a complete game publishing, hosting, and distribution platform designed so platform owners can
          paste a game URL, preview verified metadata, check iframe compatibility, host HTML5 ZIP builds safely, and
          publish to players across mobile, tablet, and desktop.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {[
          {
            icon: Link2,
            title: 'Add Game by Link',
            text: 'Server-side metadata fetching extracts Open Graph, Twitter Card, HTML title, description, and favicon while enforcing SSRF protections, DNS checks, redirect limits, and robots.txt rules.',
          },
          {
            icon: ShieldCheck,
            title: 'Dual Launch System',
            text: 'Checks X-Frame-Options and CSP frame-ancestors before claiming iframe support. Plays embedded games inside a sandboxed player or routes seamlessly to an external tab with clear exit notices.',
          },
          {
            icon: Upload,
            title: 'Hardened ZIP Hosting',
            text: 'Pure-Node archive validator enforces magic bytes, compression-ratio bomb caps, symlink blocking, path traversal rejection, and isolated versioned storage served under sandboxed CSP headers.',
          },
          {
            icon: GitBranch,
            title: 'GitHub Import Architecture',
            text: 'Imports static HTML5 repositories directly via GitHub zipballs. Repositories needing npm install or build commands are safely flagged for an isolated Docker build worker.',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="gv-panel p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold text-white">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-gv-muted">{item.text}</p>
            </div>
          );
        })}
      </div>

      <div className="gv-panel-elevated flex flex-col items-center justify-between gap-6 p-8 text-center sm:flex-row sm:text-left">
        <div>
          <h3 className="flex items-center justify-center gap-2 font-display text-xl font-bold text-white sm:justify-start">
            <Lock className="h-5 w-5 text-emerald-400" /> Honest By Design
          </h3>
          <p className="mt-1.5 max-w-xl text-sm text-gv-muted">
            GAMEVERSE never invents external game links or pretends unconfigured listings are playable. Initial titles
            remain clearly labeled until the owner attaches and verifies their live URLs.
          </p>
        </div>
        <Link to="/explore" className="gv-btn-primary shrink-0">
          <Gamepad2 className="h-4 w-4" /> Explore Library
        </Link>
      </div>
    </div>
  );
}
