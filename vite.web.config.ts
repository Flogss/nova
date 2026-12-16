import { defineConfig } from 'vite'
import { rendererPlugins } from './vite.shared'

// Mode démo : le renderer seul dans un navigateur, avec l'API simulée (src/renderer/src/mock.ts).
export default defineConfig({
  root: 'src/renderer',
  define: { __WEB_DEMO__: 'true' },
  plugins: rendererPlugins(),
  server: { port: 5199, strictPort: true },
})
