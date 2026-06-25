/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{tsx,ts,html}'],
  theme: {
    extend: {
      colors: {
        accent:        'var(--color-accent)',
        accent2:       'var(--color-accent2)',
        'accent-soft': 'var(--color-accent-soft)',
        surface:       'var(--color-canvas)',
        canvas:        'var(--color-canvas)',
        panel:         'var(--color-panel)',
        line:          'var(--color-line)',
        text:          'var(--color-text)',
        text2:         'var(--color-text2)',
        muted:         'var(--color-muted)',
        faint:         'var(--color-faint)',
        danger:        'var(--color-danger)',
      },
      fontFamily: {
        sans: ['Satoshi', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
