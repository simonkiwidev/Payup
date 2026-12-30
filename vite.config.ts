/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import project from './firebase-project.json' with { type: 'json' };
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig(({ mode }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // shown in Settings so you can tell whether an installed copy has updated
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    // the worker needs the Firebase project id to check who is calling (worker/ai.js)
    {
      name: 'firebase-project',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'firebase-project.json', source: JSON.stringify({ projectId: loadEnv(mode, process.cwd(), 'VITE_').VITE_FIREBASE_PROJECT_ID || project.projectId }) });
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon-32.png', 'favicon-48.png', 'apple-touch-icon.png', 'logo.png'],
      manifest: {
        name: 'PayUp',
        short_name: 'PayUp',
        description: 'Split group expenses. No ads, no sign-up, every feature free.',
        theme_color: '#F4F1E6',
        background_color: '#E1E8D8', // matches the icon artwork for the launch screen
        display: 'standalone',
        orientation: 'portrait',
        id: '/',
        start_url: '/',
        scope: '/',
        // where the platform allows it (Android, desktop Chrome/Edge), open PayUp links in the installed app
        handle_links: 'preferred',
        launch_handler: { client_mode: ['navigate-existing', 'auto'] },
        // long-press the app icon (Android, desktop)
        shortcuts: [{ name: 'Split a bill', short_name: 'Split a bill', description: 'Scan a receipt and send one link', url: '/split', icons: [{ src: '/pwa-192.png', sizes: '192x192' }] }],
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // the big icons are only fetched by the OS at install time
        globIgnores: ['**/pwa-512.png', '**/pwa-maskable-512.png', '**/tesseract/**'],
        // the receipt reader (~7 MB) is only downloaded the first time someone scans, then kept for offline
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/tesseract/'),
            handler: 'CacheFirst',
            options: { cacheName: 'receipt-reader', expiration: { maxEntries: 10 } },
          },
        ],
        navigateFallback: '/index.html',
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  build: {
    // Firebase (Auth + Firestore with offline persistence) is most of the bundle; it's precached by the service worker.
    chunkSizeWarningLimit: 1300,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
}));
