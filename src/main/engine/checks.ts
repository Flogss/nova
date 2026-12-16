/// <reference lib="dom" />
import type { Page } from 'patchright'
import type { LeakCheck, LeakStep, Profile, ProxyTestResult } from '../../shared/types'
import { proxyLocation } from '../../shared/derive'

export interface Probe { ip?: string; timezone: string; language: string; webrtcIps: string[]; webdriver: boolean }

/**
 * Sonde lancée dans le monde isolé de la page (par défaut avec Patchright) : le site ne voit ni le code ni les résultats.
 * WebRTC : adresses des candidats ICE après 2,5 s (les noms mDNS « .local » ne révèlent rien).
 */
export function probePage(page: Page): Promise<Probe> {
  return page.evaluate(async () => {
    const isIp = (a?: string) => !!a && a !== '0.0.0.0' && a !== '::' && (/^\d{1,3}(\.\d{1,3}){3}$/.test(a) || (/^[0-9a-f:]+$/i.test(a) && a.includes(':')))
    const ips = new Set<string>()
    try {
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
      pc.onicecandidate = (e) => {
        const parts = e.candidate?.candidate.split(' ') ?? []
        const raddr = parts.indexOf('raddr')
        for (const a of [parts[4], raddr > 0 ? parts[raddr + 1] : undefined]) if (a && isIp(a)) ips.add(a)
      }
      pc.createDataChannel('n')
      await pc.setLocalDescription(await pc.createOffer())
      await new Promise((r) => setTimeout(r, 2500))
      pc.close()
    } catch {
      // WebRTC indisponible : rien ne peut fuiter.
    }
    let ip: string | undefined
    try {
      ip = ((await (await fetch('https://api.ipify.org?format=json', { cache: 'no-store' })).json()) as { ip?: string }).ip
    } catch {
      // Service injoignable : l'appelant se rabat sur l'IP du dernier test du proxy.
    }
    return { ip, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, language: navigator.language, webrtcIps: [...ips], webdriver: navigator.webdriver }
  })
}

/** Compare ce que voit le site à ce qui est attendu : IP du proxy (jamais l'IP réelle), fuseau, langue, WebRTC. */
export function evaluateLeaks(p: Profile, probe: Probe, o: { test?: ProxyTestResult; realIp?: string; seedUnique: boolean }, now = new Date()) {
  const exitIp = probe.ip ?? o.test?.exitIp
  const ipOk = !!exitIp && exitIp !== o.realIp
  const rtcLeaks = probe.webrtcIps.filter((ip) => ip !== exitIp)
  const steps: LeakStep[] = [
    { key: 'ip', label: 'Adresse IP', value: ipOk ? proxyLocation(o.test) : exitIp ? `IP réelle visible (${exitIp})` : 'inconnue', status: ipOk ? 'ok' : 'fail' },
    { key: 'timezone', label: 'Fuseau', value: probe.timezone, status: probe.timezone === p.timezone ? 'ok' : 'fail' },
    { key: 'language', label: 'Langue', value: probe.language, status: probe.language === p.languages[0] ? 'ok' : 'fail' },
    { key: 'webrtc', label: 'WebRTC', value: rtcLeaks.length ? `fuite : ${rtcLeaks[0]}` : 'protégé', status: rtcLeaks.length ? 'fail' : 'ok' },
    { key: 'fingerprint', label: 'Empreinte', value: p.fingerprint.noise && o.seedUnique ? 'unique' : 'réelle', status: 'ok' },
  ]
  const check: LeakCheck = {
    at: now.toISOString(),
    exitIp,
    webrtcLeak: rtcLeaks.length > 0,
    timezoneSeen: probe.timezone,
    languageSeen: probe.language,
    webdriver: probe.webdriver,
  }
  const failed = steps.find((s) => s.status === 'fail')
  return { steps, check, failed: failed?.label } // la valeur est déjà affichée sur la ligne du contrôle
}
