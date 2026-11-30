import { existsSync } from 'node:fs'
import path from 'node:path'
import { defineConfig, type Connect, type Plugin } from 'vite'
import { serveRocketbox } from './server/rocketboxAssets.ts'

const liveRocketbox = path.resolve('..', 'Microsoft-Rocketbox-UI', 'src')
const vendoredRocketbox = path.resolve('src', 'rocketbox')

function oneThree(): Plugin {
  const fromHere = path.resolve('src/main.ts')
  return {
    name: 'one-three',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!importer || !importer.includes('Microsoft-Rocketbox-UI')) return null
      if (source !== 'three' && !source.startsWith('three/')) return null
      const resolved = await this.resolve(source, fromHere, { skipSelf: true })
      return resolved
    },
  }
}

function rocketboxLive(): Plugin {
  return {
    name: 'rocketbox-live',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || source.includes('\0')) return null
      const resolved = path.resolve(path.dirname(importer), source)
      const rel = path.relative(vendoredRocketbox, resolved)
      if (rel.startsWith('..') || path.isAbsolute(rel) || rel === 'roster.json') return null
      const liveFile = path.join(liveRocketbox, rel)
      if (!existsSync(liveFile)) return null
      return liveFile
    },
  }
}

function rocketboxAssets(): Plugin {
  const attach = (server: { middlewares: Connect.Server }) => {
    server.middlewares.use((req, res, next) => {
      void serveRocketbox(req, res).then((handled) => {
        if (!handled) next()
      })
    })
  }
  return {
    name: 'rocketbox-assets',
    configureServer: attach,
    configurePreviewServer: attach,
  }
}

export default defineConfig({
  base: './',
  resolve: {
    dedupe: ['three'],
  },
  plugins: [oneThree(), rocketboxLive(), rocketboxAssets()],
  server: {
    port: 5174,
    strictPort: true,
    host: '127.0.0.1',
    proxy: {
      '/ws': {
        target: 'http://127.0.0.1:8787',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
  },
})
