import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Play, Info, Star, Clock, Github } from 'lucide-react';
import type { Game } from '../../types';
import { hasConfiguredPlayUrl } from '../../lib/format';
import { GameArt } from './GameArt';
import { AvailabilityBadge } from './StatusBadge';

export function GameCard({ game, index = 0 }: { game: Game; index?: number }) {
  const ready = hasConfiguredPlayUrl(game);

  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.25) }}
      className="group gv-panel flex flex-col overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:border-cyan-400/40 hover:shadow-glow-cyan"
    >
      <Link to={`/games/${game.slug}`} className="relative block aspect-[16/10] w-full overflow-hidden">
        <GameArt game={game} className="h-full w-full" />
        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
          <AvailabilityBadge status={game.availabilityStatus} compact />
        </div>
        {game.isFeatured && (
          <span className="absolute right-3 top-3 rounded-full border border-violet-400/40 bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-violet-200 backdrop-blur-sm">
            Featured
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="rounded-md border border-gv-border bg-white/5 px-2 py-0.5 font-medium text-cyan-300">
            {game.category.name}
          </span>
          {game.ratingCount > 0 ? (
            <span className="inline-flex items-center gap-1 font-semibold text-amber-300 gv-tabular">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              {game.averageRating.toFixed(1)}
            </span>
          ) : (
            <span className="font-mono text-[10px] text-gv-subtle">v{game.currentVersion}</span>
          )}
        </div>

        <Link
          to={`/games/${game.slug}`}
          className="mt-2.5 font-display text-lg font-bold leading-tight text-white transition-colors group-hover:text-cyan-300"
        >
          {game.title}
        </Link>

        <p className="mt-1.5 line-clamp-2 flex-1 text-xs leading-relaxed text-gv-muted">
          {game.shortDescription}
        </p>

        <div className="mt-4 flex items-center gap-2 pt-2">
          {ready ? (
            <Link to={`/play/${game.slug}`} className="gv-btn-primary flex-1 py-2 text-xs">
              <Play className="h-3.5 w-3.5 fill-slate-950" />
              Play Now
            </Link>
          ) : (
            <Link
              to={`/play/${game.slug}`}
              className="gv-btn-secondary flex-1 border-amber-500/35 py-2 text-xs text-amber-200 hover:border-amber-400/60"
            >
              <Clock className="h-3.5 w-3.5" />
              Play Now
            </Link>
          )}
          <Link to={`/games/${game.slug}`} className="gv-btn-secondary px-3 py-2 text-xs" title="Game Details">
            <Info className="h-3.5 w-3.5" />
            Details
          </Link>
          {game.urls.repoUrl && (
            <a
              href={game.urls.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="gv-btn-secondary px-2.5 py-2 text-xs text-slate-200 hover:border-violet-400/60 hover:text-violet-200"
              title="View Source on GitHub"
              aria-label={`${game.title} GitHub repository`}
            >
              <Github className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </motion.article>
  );
}
