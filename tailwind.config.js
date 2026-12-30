/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './*.tsx', './components/**/*.tsx', './i18n/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      borderRadius: {
        '4xl': '2rem',
      },
      // Reading text (quotes, facts, bios, legal pages) follows the Text size setting through
      // --reading-scale; the header, controls and spacing keep their size.
      fontSize: {
        'read-sm': ['calc(0.875rem * var(--reading-scale, 1))', { lineHeight: '1.43' }],
        'read-base': ['calc(1rem * var(--reading-scale, 1))', { lineHeight: '1.5' }],
        'read-lg': ['calc(1.125rem * var(--reading-scale, 1))', { lineHeight: '1.56' }],
        'read-xl': ['calc(1.25rem * var(--reading-scale, 1))', { lineHeight: '1.4' }],
        'read-2xl': ['calc(1.5rem * var(--reading-scale, 1))', { lineHeight: '1.33' }],
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(0.25rem)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 300ms ease-out',
      },
    },
  },
  plugins: [],
};
