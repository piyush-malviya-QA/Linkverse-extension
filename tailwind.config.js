/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{tsx,ts,html}'],
  theme: {
    extend: {
      colors: {
        accent: '#5E6AD2',
        accent2: '#4E5BC7',
        'accent-soft': '#EEF0FB',
        surface: '#FAFAFA',
        canvas: '#FFFFFF',
        panel: '#F7F7F8',
        line: '#ECECEE',
        text: '#18181B',
        text2: '#3F3F46',
        muted: '#71717A',
        faint: '#A1A1AA',
        danger: '#E5484D',
      },
      fontFamily: {
        sans: ['Satoshi', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
