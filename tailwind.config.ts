import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}', './shared/**/*.ts'],
  theme: {
    extend: {
      colors: {
        /** Violeta de marca. Botones, focos, acentos. */
        brand: {
          50: '#f5f3ff',
          100: '#ede9fe',
          200: '#ddd6fe',
          300: '#c4b5fd',
          400: '#a78bfa',
          500: '#8b5cf6',
          600: '#7c3aed',
          700: '#6d28d9',
          800: '#5b21b6',
          900: '#4c1d95',
          950: '#2e1065',
        },
        /**
         * Grises con una gota de violeta.
         *
         * Un gris neutro sobre un fondo morado se ve sucio, verdoso. Estos
         * llevan el mismo matiz que la marca, así que todo el interfaz parece
         * cortado de la misma tela.
         */
        noche: {
          50: '#f7f6fb',
          100: '#eeecf6',
          200: '#d8d4e9',
          300: '#b4add1',
          400: '#8b81b0',
          500: '#6b6093',
          600: '#544a75',
          700: '#433b5e',
          800: '#2b2540',
          850: '#201b31',
          900: '#151125',
          950: '#0b0814',
        },
      },
      fontFamily: {
        sans: [
          'Inter var',
          'Inter',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
      boxShadow: {
        /** Halo violeta para lo que reclama atención. */
        halo: '0 0 0 1px rgb(139 92 246 / 0.28), 0 12px 40px -12px rgb(139 92 246 / 0.5)',
        /** Elevación sobria para tarjetas de cristal. */
        cristal: '0 1px 0 0 rgb(255 255 255 / 0.06) inset, 0 20px 40px -24px rgb(0 0 0 / 0.9)',
      },
      keyframes: {
        aparecer: {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'none' },
        },
        respirar: {
          '0%, 100%': { opacity: '0.55' },
          '50%': { opacity: '1' },
        },
      },
      animation: {
        aparecer: 'aparecer 0.35s cubic-bezier(0.22, 1, 0.36, 1) both',
        respirar: 'respirar 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
} satisfies Config
