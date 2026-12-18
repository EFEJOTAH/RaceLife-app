import { readFileSync } from 'node:fs'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, type Plugin } from 'vitest/config'

// Al añadir a la pantalla de inicio iOS baja el icono aparte y con nuestro certificado puede no conseguirlo (sale una «R»): va dentro del HTML.
const inlineTouchIcon: Plugin = {
  name: 'inline-touch-icon',
  transformIndexHtml: (html) =>
    html.replace(/href="[^"]*apple-touch-icon\.png"/, `href="data:image/png;base64,${readFileSync(new URL('./public/apple-touch-icon.png', import.meta.url), 'base64')}"`),
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    preact(),
    inlineTouchIcon,
    // El service worker no hace falta en los tests.
    ...(process.env.VITEST
      ? []
      : [
          VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
            workbox: { globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp}'], globIgnores: ['cars/**', 'stages/evo/**'] }, // las fotos de los juegos las usa el PC; al móvil le llegan al sincronizar
            manifest: {
              name: 'RaceLife',
              short_name: 'RaceLife',
              lang: 'es',
              display: 'standalone',
              start_url: '.',
              scope: '.',
              theme_color: '#0a0b0d',
              background_color: '#0a0b0d',
              icons: [
                { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
            },
          }),
        ]),
  ],
  test: { environment: 'node', setupFiles: ['fake-indexeddb/auto'] },
})
