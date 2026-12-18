import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';

const APP_VERSION = '1.6.0';
const BUILD_TIME = new Date().toISOString();
const BUILD_ID = BUILD_TIME.replace(/[-:TZ.]/g, '').slice(0, 14);

function versionManifestPlugin(): Plugin {
  const payload = JSON.stringify(
    { version: APP_VERSION, buildTime: BUILD_TIME, buildId: BUILD_ID },
    null,
    2,
  );
  return {
    name: 'mono-version-manifest',
    buildStart() {
      const pubDir = path.resolve(process.cwd(), 'public');
      if (!fs.existsSync(pubDir)) fs.mkdirSync(pubDir, { recursive: true });
      fs.writeFileSync(path.join(pubDir, 'version.json'), payload, 'utf8');
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: payload,
      });
    },
  };
}

export default defineConfig({
  base: '/mono-film-pwa/',
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __BUILD_TIME__: JSON.stringify(BUILD_TIME),
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  plugins: [
    react(),
    tailwindcss(),
    versionManifestPlugin(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'favicon.svg',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
      ],
      manifest: {
        name: 'MONO — Film & Preset Studio',
        short_name: 'MONO',
        description: 'Minimalist film filter studio & preset lab for mobile photography',
        theme_color: '#0c0c0c',
        background_color: '#0c0c0c',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/mono-film-pwa/',
        start_url: '/mono-film-pwa/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['**/version.json', '**/heic*', '**/*.wasm'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /version\.json(\?.*)?$/,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /(heic|libheif|\.wasm)/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mono-heif-decoder',
              expiration: {
                maxEntries: 8,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
        ],
      },
    }),
  ],
});
