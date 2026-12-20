/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: {
          950: '#04060c',
          900: '#070a14',
          800: '#0d1322',
          700: '#151d30',
          600: '#1e293b',
        },
        ink: {
          strong: '#f1f5f9',
          DEFAULT: '#e2e8f0',
          muted: '#cbd5e1',
          subtle: '#94a3b8',
        },
        status: {
          active: '#22d3ee',
          done: '#34d399',
          pending: '#fbbf24',
          queued: '#a78bfa',
          idle: '#94a3b8',
          danger: '#f87171',
        },
        space: {
          950: '#050709',
          900: '#0d0f14',
          800: '#141720',
          700: '#1c202e',
          600: '#252a3a',
          500: '#2e3447',
        },
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
        ui: ['Inter', 'system-ui', 'sans-serif'],
        num: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
      fontSize: {
        'ui-2xs': ['11px', { lineHeight: '14px' }],
        'ui-xs': ['12px', { lineHeight: '16px' }],
        'ui-sm': ['13px', { lineHeight: '18px' }],
        'ui-base': ['14px', { lineHeight: '20px' }],
        'ui-lg': ['16px', { lineHeight: '22px' }],
        'ui-xl': ['18px', { lineHeight: '24px' }],
        'ui-2xl': ['22px', { lineHeight: '28px' }],
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'glow': 'glow 2s ease-in-out infinite alternate',
      },
      keyframes: {
        glow: {
          '0%': { boxShadow: '0 0 5px rgb(6 182 212 / 0.5)' },
          '100%': { boxShadow: '0 0 20px rgb(6 182 212 / 0.8), 0 0 40px rgb(6 182 212 / 0.4)' },
        },
      },
    },
  },
  plugins: [],
}

