/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // One accent colour (spec 13). teal-700 on white is 5.5:1 (WCAG AA).
        accent: { DEFAULT: '#0f766e', dark: '#115e59', light: '#ccfbf1', faint: '#f0fdfa' },
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
};
