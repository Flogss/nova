import { defineConfig } from 'electron-vite'
import { rendererPlugins } from './vite.shared'

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    define: { __WEB_DEMO__: 'false' },
    plugins: rendererPlugins(),
  },
})
