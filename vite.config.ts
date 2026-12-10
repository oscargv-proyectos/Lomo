import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Modos:
// - `npm run movil`: HTTPS y accesible en la red local (necesario para la cámara en el móvil).
// - `npm run artefacto`: un único HTML autocontenido para probar la app desde Claude.
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    ...(mode === 'movil' ? [basicSsl()] : []),
    ...(mode === 'artefacto' ? [viteSingleFile()] : []),
    VitePWA({
      // En la vista de prueba de Claude no se permiten service workers
      disable: mode === 'artefacto',
      registerType: 'autoUpdate',
      // Se usa public/manifest.webmanifest, enlazado desde index.html
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // Portadas remotas de respaldo: se guardan en caché para verlas sin conexión
            urlPattern: ({ url }) => /(^|\.)(books\.google\.com|openlibrary\.org|archive\.org|googleusercontent\.com)$/.test(url.hostname) && /\.(jpe?g|png)$|books\/content/.test(url.pathname + url.search),
            handler: 'CacheFirst',
            options: {
              cacheName: 'portadas-remotas',
              expiration: { maxEntries: 3000, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: mode === 'artefacto' ? { outDir: 'dist-artefacto' } : undefined,
}))
