import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.DEV_API_PROXY_TARGET || 'http://127.0.0.1:5080';
  return {
    plugins: [react()],
    server: {
      host: '127.0.0.1',
      proxy: env.VITE_DEV_MOCK === 'true' ? undefined : {
        '/api': { target, changeOrigin: false },
      },
    },
  };
});
