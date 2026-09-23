/** @type {import('tailwindcss').Config} */
const rgb = (v) => `rgb(var(--${v}) / <alpha-value>)`

export default {
  content: ['./src/**/*.{tsx,ts,html}'],
  theme: {
    extend: {
      colors: {
        canvas: rgb('canvas'),
        bg: rgb('bg'),
        surface: rgb('surface'),
        'surface-2': rgb('surface-2'),
        'surface-3': rgb('surface-3'),
        overlay: rgb('overlay'),
        ink: rgb('ink'),
        'ink-2': rgb('ink-2'),
        'ink-3': rgb('ink-3'),
        'on-accent': rgb('on-accent'),
        accent: rgb('accent'),
        'accent-bright': rgb('accent-bright'),
        'accent-deep': rgb('accent-deep'),
        ok: rgb('ok'),
        danger: rgb('danger'),
        warn: rgb('warn'),
        'inverse-accent': rgb('inverse-accent'),
        'inverse-ok': rgb('inverse-ok'),
        'inverse-danger': rgb('inverse-danger'),
        line: 'var(--line)',
        'line-strong': 'var(--line-strong)',
      },
      borderColor: {
        DEFAULT: 'var(--line)',
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
      },
      boxShadow: {
        1: 'var(--shadow-1)',
        2: 'var(--shadow-2)',
        3: 'var(--shadow-3)',
        glow: 'var(--glow)',
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Bricolage Grotesque Variable"', '"Inter Variable"', 'ui-sans-serif', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['11px', '14px'],
        xs: ['12px', '16px'],
        sm: ['13px', '18px'],
        base: ['15px', '22px'],
        lg: ['18px', '24px'],
        xl: ['22px', '28px'],
      },
      transitionTimingFunction: {
        out: 'var(--ease-out)',
      },
      transitionDuration: {
        fast: '120ms',
        base: '200ms',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(.96) translateY(4px)' },
          to: { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-right': {
          from: { opacity: '0', transform: 'translateX(24px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        pop: {
          '0%': { transform: 'scale(1)' },
          '40%': { transform: 'scale(1.18)' },
          '100%': { transform: 'scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 160ms var(--ease-out)',
        'scale-in': 'scale-in 200ms var(--ease-out)',
        'slide-up': 'slide-up 220ms var(--ease-out)',
        'slide-in-right': 'slide-in-right 220ms var(--ease-out)',
        pop: 'pop 260ms var(--ease-out)',
      },
    },
  },
  plugins: [],
}
