import {defineConfig} from 'vite';

export default defineConfig({
  plugins: [{
    name: 'public-share-url',
    transformIndexHtml(html) {
      const origin = process.env.VENDI_PUBLIC_ORIGIN;
      if (!origin) return html;
      const url = new URL(origin);
      if (url.protocol !== 'https:') throw Error('Use the public HTTPS origin');
      return html.replace('content="/share.png"', 'content="'+url.origin+'/share.png"');
    }
  }],
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:' + (process.env.PORT || '3000'), rewrite: path => path.replace(/^\/api\b/, ''), proxyTimeout: 0, timeout: 0 } }
  }
});
