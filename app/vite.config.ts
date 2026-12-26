import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, type Plugin } from 'vitest/config'

// Al añadir a la pantalla de inicio iOS baja el icono aparte y con nuestro certificado puede no conseguirlo (sale una «R»): va dentro del HTML.
const inlineTouchIcon: Plugin = {
  name: 'inline-touch-icon',
  transformIndexHtml: (html) =>
    html.replace(/href="[^"]*apple-touch-icon\.png"/, `href="data:image/png;base64,${readFileSync(new URL('./public/apple-touch-icon.png', import.meta.url), 'base64')}"`),
}

// La app de escritorio enseña siempre las animaciones (main.cjs), aunque Windows las tenga quitadas; así la vista previa se ve igual.
const motionLikeDesktop: Plugin = {
  name: 'motion-like-desktop',
  apply: 'serve',
  enforce: 'pre',
  transform: (code, id) =>
    id.includes('/src/') && code.includes('prefers-reduced-motion')
      ? code.replaceAll('(prefers-reduced-motion: no-preference)', '(min-width: 0px)').replaceAll('(prefers-reduced-motion: reduce)', '(max-width: 0px)')
      : undefined,
}

// Lo que da la app de Windows y también hace falta en la vista previa: las carátulas de Steam, las carpetas de mods y tu volante. Solo con el servidor de desarrollo.
const desktopParts: Plugin = {
  name: 'desktop-parts',
  apply: 'serve',
  transformIndexHtml: () => [{
    tag: 'script',
    children: `if (!window.petrolMods && /Windows/.test(navigator.userAgent)) { const ask = (what) => (id) => fetch('/__mods/' + what + '/' + id, { method: 'POST', headers: { 'x-racelife': '1' } }).then((r) => r.json()); window.petrolMods = { open: ask('open'), pick: ask('pick') }; window.petrolMoza ??= { read: () => ask('moza')('x'), programs: () => ask('programs')('x'), open: async () => false } }`,
  }],
  configureServer(server) {
    const need = createRequire(import.meta.url)
    const { coverFile } = need('../desktop/covers.cjs') as { coverFile(path: string): string | undefined }
    const { findFolder, saveChosen } = need('../desktop/modfolders.cjs') as { findFolder(id: string, file: string, dirs: object): string | undefined; saveChosen(file: string, id: string, dir: string): boolean }
    const { readMoza } = need('../desktop/moza.cjs') as { readMoza(...dirs: string[]): object }
    const { gearPrograms } = need('../desktop/gear.cjs') as { gearPrograms(): Promise<{ name: string; version?: string; exe?: string }[]> }
    const chosen = join(tmpdir(), 'racelife-preview-mods.json')
    const dirs = { home: homedir(), documents: join(homedir(), 'Documents'), localAppData: process.env.LOCALAPPDATA ?? '' }
    server.middlewares.use((req, res, next) => {
      const cover = req.url?.startsWith('/juegos/') && coverFile(req.url)
      if (cover) return void res.end(readFileSync(cover))
      const [, what, id] = /^\/__mods\/(open|pick|moza|programs)\/(\w+)$/.exec(req.url ?? '') ?? []
      // la cabecera propia impide que otra web abra carpetas a través de este servidor
      if (!what || req.method !== 'POST' || !req.headers['x-racelife']) return next()
      if (what === 'moza') {
        try {
          return void res.end(JSON.stringify(readMoza('C:/Program Files (x86)/MOZA Pit House/bin', join(dirs.documents, 'MOZA Pit House'), join(dirs.localAppData, 'MOZA Pit House'))))
        } catch {
          return void res.end('null')
        }
      }
      if (what === 'programs') return void gearPrograms().then((all) => res.end(JSON.stringify(all.map(({ name, version, exe }) => ({ name, version, canOpen: !!exe })))))
      const show = (dir?: string) => { if (dir) execFile('explorer.exe', [dir]); res.end(JSON.stringify(dir ?? null)) }
      if (what === 'open') return show(findFolder(id, chosen, dirs))
      const ask = "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Elige la carpeta de mods'; if ($d.ShowDialog((New-Object System.Windows.Forms.Form -Property @{TopMost = $true})) -eq 'OK') { $d.SelectedPath }"
      execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${ask}`], (_e, out) => {
        const dir = out.trim()
        show(dir && saveChosen(chosen, id, dir) ? dir : undefined)
      })
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    preact(),
    inlineTouchIcon,
    ...(process.env.VITEST ? [] : [motionLikeDesktop, desktopParts]),
    // El service worker no hace falta en los tests.
    ...(process.env.VITEST
      ? []
      : [
          VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
            workbox: { globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,woff2,hdr}', 'traces/*.json'], globIgnores: ['cars/**', 'stages/evo/**'] }, // las fotos de los juegos las usa el PC; al móvil le llegan al sincronizar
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
