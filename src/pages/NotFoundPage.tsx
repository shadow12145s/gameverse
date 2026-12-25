import { Link } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-[65vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <span className="font-mono text-7xl font-bold text-cyan-400/80">404</span>
      <h1 className="mt-3 font-display text-3xl font-bold text-white">Zone Not Found</h1>
      <p className="mt-2 text-sm text-gv-muted">
        The page or game route you requested does not exist on GAMEVERSE.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link to="/" className="gv-btn-primary">
          <Home className="h-4 w-4" /> Back Home
        </Link>
        <Link to="/explore" className="gv-btn-secondary">
          <Compass className="h-4 w-4" /> Explore Games
        </Link>
      </div>
    </div>
  );
}
