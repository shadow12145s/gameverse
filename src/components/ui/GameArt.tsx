import { useState } from 'react';
import { Crosshair, Gauge, Snowflake, Swords, Gamepad2 } from 'lucide-react';
import type { Game } from '../../types';

const THEMES: Record<
  string,
  {
    bg: string;
    glow1: string;
    glow2: string;
    stroke: string;
    label: string;
    icon: typeof Gamepad2;
  }
> = {
  'last-zone': {
    bg: 'from-[#1a0d08] via-[#2b1207] to-[#090d16]',
    glow1: 'bg-amber-500/30',
    glow2: 'bg-rose-600/20',
    stroke: '#f59e0b',
    label: '3D BATTLE ROYALE',
    icon: Crosshair,
  },
  'pixel-kombat-3': {
    bg: 'from-[#190924] via-[#290d2e] to-[#090d16]',
    glow1: 'bg-fuchsia-500/30',
    glow2: 'bg-rose-500/25',
    stroke: '#f43f5e',
    label: 'MULTIPLAYER FIGHTING',
    icon: Swords,
  },
  'racing-game': {
    bg: 'from-[#061826] via-[#0a2740] to-[#070b14]',
    glow1: 'bg-cyan-400/30',
    glow2: 'bg-blue-500/25',
    stroke: '#22d3ee',
    label: 'CAR RACING',
    icon: Gauge,
  },
  'velocity-rush': {
    bg: 'from-[#061826] via-[#0a2740] to-[#070b14]',
    glow1: 'bg-cyan-400/30',
    glow2: 'bg-blue-500/25',
    stroke: '#22d3ee',
    label: 'NEXT-GEN RACING',
    icon: Gauge,
  },
  'snow-man': {
    bg: 'from-[#071829] via-[#0f2942] to-[#0c1424]',
    glow1: 'bg-sky-300/30',
    glow2: 'bg-indigo-400/25',
    stroke: '#7dd3fc',
    label: 'WINTER ADVENTURE',
    icon: Snowflake,
  },
  'snow-bros': {
    bg: 'from-[#071829] via-[#0f2942] to-[#0c1424]',
    glow1: 'bg-sky-300/30',
    glow2: 'bg-indigo-400/25',
    stroke: '#7dd3fc',
    label: 'CLASSIC ARCADE CO-OP',
    icon: Snowflake,
  },
};

export function GameArt({
  game,
  className = '',
  banner = false,
}: {
  game: Pick<Game, 'slug' | 'title' | 'thumbnailUrl' | 'bannerUrl' | 'gameType' | 'category'>;
  className?: string;
  banner?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = banner ? game.bannerUrl || game.thumbnailUrl : game.thumbnailUrl;

  if (src && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-slate-950 ${className}`}>
        <img
          src={src}
          alt={game.title}
          loading={banner ? 'eager' : 'lazy'}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent" />
      </div>
    );
  }

  const theme = THEMES[game.slug] || {
    bg: 'from-[#0d1424] via-[#131d36] to-[#060911]',
    glow1: 'bg-cyan-500/20',
    glow2: 'bg-violet-500/20',
    stroke: game.category.accentColor || '#22d3ee',
    label: (game.gameType || game.category.name).toUpperCase(),
    icon: Gamepad2,
  };
  const Icon = theme.icon;

  return (
    <div className={`relative overflow-hidden bg-gradient-to-br ${theme.bg} ${className}`}>
      {/* Ambient layered glows */}
      <div className={`absolute -left-10 -top-10 h-44 w-44 rounded-full blur-3xl ${theme.glow1}`} />
      <div className={`absolute -bottom-12 -right-8 h-44 w-44 rounded-full blur-3xl ${theme.glow2}`} />

      {/* Subtle geometric vector backdrop unique per game */}
      <svg
        viewBox="0 0 400 250"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full opacity-35"
        aria-hidden="true"
      >
        <defs>
          <pattern id={`grid-${game.slug}`} width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="white" strokeOpacity="0.12" strokeWidth="0.6" />
          </pattern>
        </defs>
        <rect width="400" height="250" fill={`url(#grid-${game.slug})`} />
        {game.slug === 'last-zone' && (
          <>
            <circle cx="200" cy="125" r="78" fill="none" stroke={theme.stroke} strokeWidth="1.5" strokeDasharray="6 6" />
            <circle cx="200" cy="125" r="46" fill="none" stroke={theme.stroke} strokeWidth="1" strokeOpacity="0.7" />
            <line x1="110" y1="125" x2="290" y2="125" stroke={theme.stroke} strokeOpacity="0.45" />
            <line x1="200" y1="35" x2="200" y2="215" stroke={theme.stroke} strokeOpacity="0.45" />
          </>
        )}
        {game.slug === 'pixel-kombat-3' && (
          <>
            <rect x="44" y="42" width="120" height="14" fill={theme.stroke} fillOpacity="0.35" />
            <rect x="236" y="42" width="120" height="14" fill="#8b5cf6" fillOpacity="0.4" />
            <path d="M 40 205 L 140 165 L 260 165 L 360 205" fill="none" stroke={theme.stroke} strokeWidth="2" />
            <polygon points="180,95 220,95 200,130" fill="none" stroke="white" strokeOpacity="0.5" strokeWidth="1.5" />
          </>
        )}
        {(game.slug === 'racing-game' || game.slug === 'velocity-rush') && (
          <>
            <path d="M -20 250 L 165 95 L 235 95 L 420 250" fill="none" stroke={theme.stroke} strokeWidth="2.5" />
            <line x1="200" y1="95" x2="200" y2="250" stroke={theme.stroke} strokeWidth="2" strokeDasharray="12 10" />
            <line x1="30" y1="45" x2="145" y2="45" stroke="#7dd3fc" strokeOpacity="0.6" strokeWidth="2" />
            <line x1="255" y1="58" x2="380" y2="58" stroke="#7dd3fc" strokeOpacity="0.4" strokeWidth="2" />
          </>
        )}
        {(game.slug === 'snow-man' || game.slug === 'snow-bros') && (
          <>
            <polygon points="0,250 110,120 220,250" fill="#38bdf8" fillOpacity="0.18" />
            <polygon points="140,250 275,95 400,250" fill="#e0f2fe" fillOpacity="0.16" />
            <circle cx="85" cy="52" r="3" fill="white" fillOpacity="0.7" />
            <circle cx="170" cy="36" r="2" fill="white" fillOpacity="0.6" />
            <circle cx="310" cy="60" r="3.5" fill="white" fillOpacity="0.65" />
            <circle cx="245" cy="30" r="2" fill="white" fillOpacity="0.5" />
          </>
        )}
      </svg>

      {/* Center stylized emblem + title */}
      <div className="relative flex h-full w-full flex-col items-center justify-center px-5 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-black/35 backdrop-blur-sm transition-transform duration-300 group-hover:scale-110">
          <Icon className="h-6 w-6 text-white/90" />
        </div>
        {!banner && (
          <>
            <span className="font-mono text-[10px] font-semibold tracking-[0.2em] text-white/65">
              {theme.label}
            </span>
            <h4 className="mt-1 font-display text-xl font-bold tracking-wide text-white drop-shadow">
              {game.title}
            </h4>
          </>
        )}
      </div>

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-black/20" />
      <span className="pointer-events-none absolute bottom-2 right-2.5 rounded-md border border-white/10 bg-black/50 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-white/60 backdrop-blur-sm">
        Key Art Placeholder
      </span>
    </div>
  );
}
