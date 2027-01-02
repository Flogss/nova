// Bruit d'empreinte injecté dans chaque page (monde principal) avant les scripts du site.
// Déterministe par profil : deux lectures donnent le même résultat, deux profils des résultats différents.
// Ce fichier est une expression de fonction : le lanceur ajoute « (graine) » pour l'appeler sans rien laisser en global.
// shortcut: bruit JavaScript repérable par des tests avancés (pièges iframe/worker, piles d'appels) — un moteur patché irait plus loin.
(function (SEED) {
  'use strict'
  try {
    SEED = SEED >>> 0
    const natives = new WeakMap()

    const hash = (i) => {
      let t = (SEED ^ Math.imul(i + 0x6d2b79f5, 0x9e3779b1)) >>> 0
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return (t ^ (t >>> 14)) >>> 0
    }

    // Remplace proto[name] par un Proxy : nom, longueur et descripteur d'origine conservés, toString masqué plus bas.
    const wrap = (proto, name, make) => {
      const desc = proto && Object.getOwnPropertyDescriptor(proto, name)
      if (!desc || typeof desc.value !== 'function') return
      const handler = make(desc.value)
      const proxy = new Proxy(desc.value, { apply: (_target, self, args) => handler(self, args) })
      natives.set(proxy, desc.value)
      Object.defineProperty(proto, name, { ...desc, value: proxy })
    }

    const fnToString = Function.prototype.toString
    const toStringProxy = new Proxy(fnToString, {
      apply(target, self, args) {
        try {
          return Reflect.apply(target, natives.get(self) || self, args)
        } catch (e) {
          e.stack = e.stack.replace(/\n +at Object\.apply .*/, '') // sans la trace de ce détour
          throw e
        }
      },
    })
    natives.set(toStringProxy, fnToString)
    Object.defineProperty(Function.prototype, 'toString', { ...Object.getOwnPropertyDescriptor(Function.prototype, 'toString'), value: toStringProxy })

    // ---------- Canvas 2D et WebGL : ~2 % des pixels visibles voient un bit de poids faible inversé ----------
    // Seulement sur les contours, là où deux machines diffèrent vraiment : dans un aplat, le site sait quelle couleur il doit relire.
    const sameRgb = (d, p, q) => d[p] === d[q] && d[p + 1] === d[q + 1] && d[p + 2] === d[q + 2]
    const noisePixels = (d, w, h) => {
      if (w < 16 || h < 16) return
      for (let p = 0; p < d.length; p += 4) {
        if (d[p + 3] === 0 || sameRgb(d, p, p - 4) || sameRgb(d, p, p + 4)) continue
        const r = hash(p >> 2)
        if ((r & 0xff) < 6) d[p + ((r >>> 8) % 3)] ^= 1
      }
    }

    const G = globalThis
    const raw = {
      html: { getContext: G.HTMLCanvasElement && HTMLCanvasElement.prototype.getContext, getImageData: G.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype.getImageData },
      off: { getContext: G.OffscreenCanvas && OffscreenCanvas.prototype.getContext, getImageData: G.OffscreenCanvasRenderingContext2D && OffscreenCanvasRenderingContext2D.prototype.getImageData },
    }
    const twoD = new WeakSet()
    const getContextHook = (orig) => (self, args) => {
      const ctx = Reflect.apply(orig, self, args)
      if (ctx && args[0] === '2d') twoD.add(self)
      return ctx
    }
    wrap(G.HTMLCanvasElement && HTMLCanvasElement.prototype, 'getContext', getContextHook)
    wrap(G.OffscreenCanvas && OffscreenCanvas.prototype, 'getContext', getContextHook)

    // Copie bruitée d'un canvas 2D : l'original affiché n'est jamais modifié.
    const noisedCopy = (canvas, offscreen) => {
      const w = canvas.width
      const h = canvas.height
      if (!twoD.has(canvas) || w < 16 || h < 16) return null
      const r = offscreen ? raw.off : raw.html
      const src = Reflect.apply(r.getContext, canvas, ['2d'])
      const img = Reflect.apply(r.getImageData, src, [0, 0, w, h])
      noisePixels(img.data, w, h)
      const copy = offscreen ? new OffscreenCanvas(w, h) : document.createElement('canvas')
      copy.width = w
      copy.height = h
      const attrs = src.getContextAttributes ? src.getContextAttributes() : {}
      Reflect.apply(r.getContext, copy, ['2d', { colorSpace: attrs.colorSpace || 'srgb' }]).putImageData(img, 0, 0)
      return copy
    }
    const exportHook = (offscreen) => (orig) => (self, args) => {
      let copy = null
      try {
        copy = noisedCopy(self, offscreen)
      } catch (_) {
        // canvas « tainted » ou autre : l'appel d'origine lèvera sa propre erreur native.
      }
      return Reflect.apply(orig, copy || self, args)
    }
    wrap(G.HTMLCanvasElement && HTMLCanvasElement.prototype, 'toDataURL', exportHook(false))
    wrap(G.HTMLCanvasElement && HTMLCanvasElement.prototype, 'toBlob', exportHook(false))
    wrap(G.OffscreenCanvas && OffscreenCanvas.prototype, 'convertToBlob', exportHook(true))

    const getImageDataHook = (orig) => (self, args) => {
      const img = Reflect.apply(orig, self, args)
      noisePixels(img.data, img.width, img.height)
      return img
    }
    wrap(G.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype, 'getImageData', getImageDataHook)
    wrap(G.OffscreenCanvasRenderingContext2D && OffscreenCanvasRenderingContext2D.prototype, 'getImageData', getImageDataHook)

    const readPixelsHook = (orig) => (self, args) => {
      const out = Reflect.apply(orig, self, args)
      // readPixels(x, y, largeur, hauteur, RGBA, UNSIGNED_BYTE, Uint8Array) uniquement.
      if (args.length === 7 && args[4] === 0x1908 && args[5] === 0x1401 && args[6] instanceof Uint8Array) noisePixels(args[6], args[2], args[3])
      return out
    }
    wrap(G.WebGLRenderingContext && WebGLRenderingContext.prototype, 'readPixels', readPixelsHook)
    wrap(G.WebGL2RenderingContext && WebGL2RenderingContext.prototype, 'readPixels', readPixelsHook)

    // ---------- Audio : écarts inaudibles (< 1e-7), appliqués une seule fois par canal ----------
    const audioDone = new WeakMap()
    const noiseChannel = (buffer, channel, data) => {
      let seen = audioDone.get(buffer)
      if (!seen) audioDone.set(buffer, (seen = new Set()))
      if (seen.has(channel)) return
      seen.add(channel)
      for (let i = 0; i < data.length; i++) {
        if (data[i] === data[i - 1] || data[i] === data[i + 1]) continue // silence ou son constant : rien à cacher
        const r = hash(i + channel * 7919)
        if ((r & 0xff) < 4) data[i] += ((r >>> 8) / 0xffffff - 0.5) * 2e-7
      }
    }
    const rawGetChannelData = G.AudioBuffer && AudioBuffer.prototype.getChannelData
    wrap(G.AudioBuffer && AudioBuffer.prototype, 'getChannelData', (orig) => (self, args) => {
      const data = Reflect.apply(orig, self, args)
      noiseChannel(self, args[0] >>> 0, data)
      return data
    })
    wrap(G.AudioBuffer && AudioBuffer.prototype, 'copyFromChannel', (orig) => (self, args) => {
      try {
        noiseChannel(self, args[1] >>> 0, Reflect.apply(rawGetChannelData, self, [args[1]]))
      } catch (_) {
        // canal invalide : l'appel d'origine lèvera l'erreur native.
      }
      return Reflect.apply(orig, self, args)
    })
    wrap(G.AnalyserNode && AnalyserNode.prototype, 'getFloatFrequencyData', (orig) => (self, args) => {
      const out = Reflect.apply(orig, self, args)
      const a = args[0]
      if (a instanceof Float32Array) for (let i = 0; i < a.length; i++) a[i] += ((hash(i + 104729) >>> 8) / 0xffffff - 0.5) * 1e-4
      return out
    })
  } catch (_) {
    // Ne jamais casser la page.
  }
})
