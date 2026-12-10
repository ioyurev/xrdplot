import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      'svg2pdf.js': 'svg2pdf.js/dist/svg2pdf.es.min.js',
    },
  },
});
