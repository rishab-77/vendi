import { defineConfig } from 'vite';
export default defineConfig({
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:' + (process.env.PORT || '3000'), rewrite: path => path.replace(/^\/api\b/, ''), proxyTimeout: 0, timeout: 0 } }
  }
});
