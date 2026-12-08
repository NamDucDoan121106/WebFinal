import { VitePWA } from 'vite-plugin-pwa';

// Register in the production build; keep Vite HMR free of service workers.
export function memberBPwa() {
  return VitePWA({
    strategies: 'generateSW',
    registerType: 'prompt',
    injectRegister: 'script',
    manifestFilename: 'manifest.json',
    manifest: {
      name: 'Note App', short_name: 'Note App',
      description: 'Personal note management',
      start_url: '/', scope: '/', display: 'standalone',
      theme_color: '#2563eb', background_color: '#f5f7fb',
      icons: [
        { src: '/member-b-pwa-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/member-b-pwa-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
      cleanupOutdatedCaches: true,
      navigateFallback: 'index.html',
      navigateFallbackDenylist: [/^\/api(?:\/|$)/, /^\/socket\.io(?:\/|$)/, /^\/healthz(?:\/|$)/],
      runtimeCaching: [], // No API, auth response or private attachment caching.
    },
    devOptions: { enabled: false },
  });
}
