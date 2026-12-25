import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import type { Game } from '../types';
import { GamePlayerView } from '../components/player/GamePlayerView';

export function GamePlayerPage() {
  const { slug } = useParams();
  const [game, setGame] = useState<Game | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    apiFetch<{ game: Game }>(`/api/games/${slug}`)
      .then((d) => setGame(d.game))
      .catch(() => setGame(null))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-8 sm:px-6">
        <div className="gv-skeleton h-16 w-full" />
        <div className="gv-skeleton aspect-[16/9] w-full" />
      </div>
    );
  }

  if (!game) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Game unavailable</h1>
        <Link to="/explore" className="gv-btn-primary mt-5">
          Explore Games
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <GamePlayerView game={game} />
    </div>
  );
}
