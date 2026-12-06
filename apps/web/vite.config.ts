import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const rootEnvironmentDirectory = fileURLToPath(
  new URL('../..', import.meta.url),
);

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, rootEnvironmentDirectory, 'VITE_');

  return {
    envDir: rootEnvironmentDirectory,
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': {
          target: environment.VITE_API_PROXY_TARGET ?? 'http://localhost:3000',
        },
      },
    },
  };
});
