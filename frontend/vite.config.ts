import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Regras de negócio (módulos, cálculos, validações) ficam no backend e são reaproveitadas aqui.
const shared = fileURLToPath(new URL('../backend/src/shared', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@agro/shared': shared + '/index.ts' } },
  server: {
    port: 5173,
    proxy: { '/api': process.env.VITE_API_URL ?? 'http://localhost:3001' },
    fs: { allow: ['.', shared] },
  },
});
