/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{tsx,ts,html}'],
  theme: {
    extend: {
      colors: {
        accent: '#8B5CF6',
        accent2: '#7C3AED',
        'accent-soft': 'rgba(124,58,237,0.15)',
        surface: '#15121F',
        canvas: '#15121F',
        panel: '#1C1729',
        line: 'rgba(255,255,255,0.07)',
        text: '#F0EDF8',
        text2: '#9C95B5',
        muted: '#9C95B5',
        faint: '#615A7C',
        danger: '#F8717A',
      },
      fontFamily: {
        sans: ['Satoshi', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
