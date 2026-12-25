import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        gv: {
          bg: '#06080f',
          surface: '#0d111d',
          elevated: '#13192a',
          border: 'rgba(148, 163, 184, 0.14)',
          'border-strong': 'rgba(148, 163, 184, 0.24)',
          accent: '#22d3ee',
          'accent-dim': '#0891b2',
          violet: '#8b5cf6',
          emerald: '#10b981',
          amber: '#f59e0b',
          rose: '#f43f5e',
          text: '#f1f5f9',
          muted: '#94a3b8',
          subtle: '#64748b',
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', '"Rajdhani"', 'system-ui', 'sans-serif'],
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        'glow-cyan': '0 0 30px -8px rgba(34, 211, 238, 0.45)',
        'glow-violet': '0 0 30px -8px rgba(139, 92, 246, 0.45)',
        'card': '0 12px 40px -16px rgba(0, 0, 0, 0.85)',
      },
      backgroundImage: {
        'grid-dark':
          'linear-gradient(to right, rgba(148,163,184,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.05) 1px, transparent 1px)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
      },
      animation: {
        shimmer: 'shimmer 2s linear infinite',
        float: 'float 6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
} satisfies Config;
