/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './src/renderer/**/*.html',
    './src/renderer/**/*.js',
  ],
  theme: {
    extend: {
      colors: {
        dark: {
          950: '#07080c',
          900: '#0d0f15',
          850: '#121520',
          800: '#171b28',
          700: '#222738',
        },
        brand: {
          400: '#fb7185',
          500: '#f43f5e',
          600: '#e11d48',
          700: '#be123c',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
        display: ['"Outfit"', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        'glow-sm': '0 0 15px -3px rgba(225, 29, 72, 0.3)',
        'glow-md': '0 0 25px -4px rgba(225, 29, 72, 0.35)',
        'glow-lg': '0 0 40px -6px rgba(225, 29, 72, 0.45)',
        glass: '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
      },
    },
  },
  plugins: [],
};
