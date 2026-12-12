import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const postgrestTarget = process.env.VITE_POSTGREST_TARGET || 'http://127.0.0.1:3001';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/rest/v1': {
        target: postgrestTarget,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/rest\/v1/, ''),
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            const auth = proxyReq.getHeader('authorization');
            if (typeof auth === 'string' && auth.includes('anon-local-')) {
              proxyReq.removeHeader('authorization');
            }
          });
        },
      },
    },
  },
});
