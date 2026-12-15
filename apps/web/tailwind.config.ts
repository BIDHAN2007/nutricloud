import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          // Reference design: deep clinical teal primary (#14555C) on soft mint
          50: '#f2faf7', 100: '#eaf4ee', 200: '#d8ece3', 300: '#aed9c8',
          400: '#7fc0a8', 500: '#4a8f7d', 600: '#2f6d74', 700: '#14555c',
          800: '#124c4c', 900: '#0f3d40', 950: '#0a2b2e',
        },
        surface: 'rgb(var(--surface) / <alpha-value>)',
        card: 'rgb(var(--card) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
      },
    },
  },
  plugins: [],
};
export default config;
