import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// base './' + HashRouter lets the build run from GitHub Pages, Cloudflare Pages, or any folder.
export default defineConfig({
  base: './',
  build: { cssTarget: 'chrome99' }, // older phones and tablets: write screen-size rules in a form they understand
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Tindahan POS',
        short_name: 'Tindahan',
        description: 'Simple offline POS and inventory for small stores',
        theme_color: '#0b3b28',
        background_color: '#f0f4f1',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        icons: [
          // PNGs are generated from public/favicon.svg by `npm run icons` (pwa-assets.config.ts).
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // The barcode reader for phones without a built-in one (~0.9 MB) is cached the first time it is used,
        // not downloaded by every phone up front.
        runtimeCaching: [{ urlPattern: /\.wasm$/, handler: 'CacheFirst', options: { cacheName: 'barcode-reader', expiration: { maxEntries: 2 } } }],
      },
    }),
  ],
})
