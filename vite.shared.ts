import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { PluginOption } from 'vite'

// En dev, le préambule React Refresh est un script inline et le HMR passe par un websocket.
const csp = (dev: boolean) =>
  [
    "default-src 'self'",
    `script-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? ' ws://localhost:* http://localhost:*' : ''}`,
  ].join('; ')

export function rendererPlugins(): PluginOption[] {
  return [
    react(),
    tailwindcss(),
    {
      name: 'nova-csp',
      transformIndexHtml: { order: 'pre', handler: (html, ctx) => html.replace('%NOVA_CSP%', csp(Boolean(ctx.server))) },
    },
  ]
}
