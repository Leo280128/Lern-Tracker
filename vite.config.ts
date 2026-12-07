import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Wird unter https://leo280128.github.io/Lern-Tracker/ ausgeliefert. */
const BASE = '/Lern-Tracker/'

function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry)
    return statSync(full).isDirectory()
      ? listFiles(full, root)
      : [relative(root, full).split(/[\\/]/).join('/')]
  })
}

/**
 * Erzeugt den Service Worker aus `sw-template.js` und der Liste der wirklich
 * gebauten Dateien. Eigener Code statt Workbox: das Verhalten ist überschaubar,
 * es kommt keine Abhängigkeit dazu, und der Build läuft auch auf Node 18.
 */
function serviceWorker(): Plugin {
  return {
    name: 'lern-tracker-sw',
    apply: 'build',
    closeBundle() {
      const outDir = 'dist'
      const assets = listFiles(outDir)
        .filter((file) => !/\.map$/.test(file) && file !== 'sw.js')
        .map((file) => BASE + file)
      const precache = [...new Set([BASE, ...assets])].sort()
      const template = readFileSync('src/sw-template.js', 'utf8')

      // Der Code des Workers zählt mit: ändert sich nur sein Verhalten,
      // bräuchte er sonst denselben Cache-Namen weiter und würde den alten
      // Inhalt behalten.
      const version = createHash('sha256')
        .update(precache.join('|'))
        .update(template)
        .digest('hex')
        .slice(0, 12)
      const source = template
        .replace('__PRECACHE__', JSON.stringify(precache, null, 2))
        .replace(/__VERSION__/g, version)
        .replace(/__BASE__/g, BASE)

      writeFileSync(join(outDir, 'sw.js'), source)
      this.info?.(`Service Worker geschrieben: ${precache.length} Dateien, Version ${version}`)
    },
  }
}

export default defineConfig({
  base: BASE,
  plugins: [react(), serviceWorker()],
  build: {
    rollupOptions: {
      output: {
        // Supabase getrennt halten: Es ändert sich selten und bleibt so im Cache.
        manualChunks: (id) => (id.includes('@supabase') ? 'supabase' : undefined),
      },
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
