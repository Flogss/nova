import type { FixAction, Profile, ProxyMode, ProxyTestResult, ProxyType, ScoreBreakdown, ScoreCriterion, ScoreLevel } from './types'
import { countryFromLocale, countryName } from './countries'
import { resolveSite } from './presets'

export interface ScoreProxy { type: ProxyType; mode: ProxyMode; lastTest?: ProxyTestResult; ipHistory: { ip: string; at: string }[]; tethering?: boolean }
export interface ScoreContext { seedUnique: boolean; proxyShared?: boolean; installedMajor?: number; now?: Date }

const DAY = 86_400_000

export const scoreLevel = (total: number): ScoreLevel =>
  total >= 85 ? 'EXCELLENT' : total >= 70 ? 'BON' : total >= 50 ? 'MOYEN' : 'FAIBLE'

/** 0 = rouge, 100 = vert. */
export const scoreColor = (v: number, alpha = 1) =>
  `hsl(${Math.round(1.4 * Math.min(100, Math.max(0, v)))} 80% 52% / ${alpha})`

export function computeScore(p: Profile, proxy: ScoreProxy | undefined, ctx: ScoreContext): ScoreBreakdown {
  const now = ctx.now ?? new Date()
  const criteria = [fingerprint(p, ctx), proxyQuality(proxy), ipStable(proxy), history(p), age(p, now), consistency(p, proxy, ctx)]
  const total = criteria.reduce((s, c) => s + c.points, 0)
  return { total, level: scoreLevel(total), criteria }
}

function fingerprint(p: Profile, ctx: ScoreContext): ScoreCriterion {
  const hints: string[] = []
  let fix: FixAction | undefined
  let pts = 0
  const leak = p.lastLeakCheck?.webrtcLeak
  if (leak === false) pts += 10
  else if (leak === true) hints.push('Fuite WebRTC détectée au dernier lancement.')
  else {
    pts += 7
    hints.push('WebRTC pas encore vérifié : lancez le profil une fois.')
  }
  pts += 7 // DNS : toujours résolu côté proxy (relais local + règles de résolution).
  if (p.lastLeakCheck?.webdriver === true) hints.push("Trace d'automatisation détectée au dernier lancement.")
  else pts += 6
  if (!ctx.seedUnique) {
    hints.push("Empreinte identique à celle d'un autre profil.")
    fix = 'regenerateFingerprint'
  } else if (p.fingerprint.noise) {
    pts += 3
    hints.push("Bruit d'empreinte activé : certains sites repèrent cette modification.")
    fix = 'disableNoise'
  } else pts += 7
  if (ctx.installedMajor && p.fingerprint.browserMajor && p.fingerprint.browserMajor < ctx.installedMajor - 2) {
    pts += 3
    hints.push('Version de Chrome du profil ancienne : relancez-le pour la mettre à jour.')
  } else pts += 5
  return { key: 'fingerprint', label: 'Empreinte sans fuite', points: pts, max: 35, hints, fix }
}

function proxyQuality(proxy?: ScoreProxy): ScoreCriterion {
  const base = { key: 'proxy', label: proxy?.tethering ? 'Qualité de la connexion' : 'Qualité du proxy', max: 20 } as const
  if (!proxy) return { ...base, points: 0, hints: ['Aucun proxy attribué.'], fix: 'changeProxy' }
  const t = proxy.lastTest
  if (!t) return { ...base, points: 0, hints: [proxy.tethering ? 'Connexion jamais testée : lancez le profil une fois.' : 'Proxy jamais testé.'], fix: 'testProxy' }
  if (!t.ok || t.health === 'dead') return { ...base, points: 0, hints: ['Proxy injoignable au dernier test.'], fix: 'changeProxy' }
  const hints: string[] = []
  const type = t.detectedType ?? proxy.type
  let pts = type === 'residential' || type === 'mobile' ? 8 : type === 'isp' ? 7 : 2
  if (type === 'datacenter') hints.push('IP de datacenter : facilement repérée par les sites.')
  const listed = t.blacklists.filter((b) => b.listed === true).length
  pts += Math.max(0, 6 - 2 * listed)
  if (listed) hints.push(`IP présente sur ${listed} liste${listed > 1 ? 's' : ''} noire${listed > 1 ? 's' : ''}.`)
  const ms = t.latencyMs
  pts += ms == null ? 0 : ms <= 150 ? 3 : ms <= 400 ? 2 : ms <= 1000 ? 1 : 0
  if (ms == null || ms > 150) hints.push(ms == null ? 'Vitesse non mesurée.' : `Latence de ${Math.round(ms)} ms : un proxy plus rapide gagnerait des points.`)
  if (!t.flaggedAsProxy) pts += 3
  else if (type !== 'datacenter') {
    pts += 2
    hints.push('IP signalée comme proxy par les bases de réputation (fréquent sur les pools résidentiels).')
  } else hints.push('IP signalée comme proxy par les bases de réputation.')
  return { ...base, points: pts, hints, fix: hints.length ? 'changeProxy' : undefined }
}

function ipStable(proxy?: ScoreProxy): ScoreCriterion {
  const base = { key: 'ipStable', label: 'IP stable', max: 10 } as const
  if (!proxy) return { ...base, points: 0, hints: ['Aucun proxy attribué.'], fix: 'changeProxy' }
  // IP mobile du téléphone : elle change à chaque reconnexion, ce qui est normal pour un mobile.
  if (proxy.tethering) return { ...base, points: proxy.lastTest ? 10 : 0, hints: proxy.lastTest ? [] : ['Connexion jamais testée : lancez le profil une fois.'] }
  if (proxy.mode === 'rotating') return { ...base, points: 6, hints: ['Proxy rotatif : préférez une IP fixe pour ce site.'], fix: 'changeProxy' }
  const last = proxy.ipHistory.slice(-3)
  const first = last[0]
  if (!first) return { ...base, points: 0, hints: ["IP de sortie jamais mesurée."], fix: 'testProxy' }
  if (last.length === 1) return { ...base, points: 8, hints: ["Une seule mesure de l'IP : retestez plus tard pour confirmer sa stabilité."], fix: 'testProxy' }
  if (last.every((x) => x.ip === first.ip)) return { ...base, points: 10, hints: [] }
  return { ...base, points: 3, hints: ["L'IP de sortie a changé : risque de déconnexion."], fix: 'changeProxy' }
}

function history(p: Profile): ScoreCriterion {
  const cookies = Math.min(10, Math.round((10 * p.cookies.count) / Math.max(1, p.cookies.target)))
  const domains = Math.min(5, Math.floor(p.visitedDomains.length / 6))
  const hints: string[] = []
  if (cookies < 10) hints.push(`${p.cookies.count} cookies sur ${p.cookies.target} : un réchauffement en ajoutera.`)
  if (domains < 5) hints.push(`Historique léger : ${p.visitedDomains.length} sites visités.`)
  return { key: 'history', label: 'Historique et cookies', points: cookies + domains, max: 15, hints, fix: hints.length ? 'warmup' : undefined }
}

function age(p: Profile, now: Date): ScoreCriterion {
  const days = Math.max(0, (now.getTime() - new Date(p.createdAt).getTime()) / DAY)
  const pts = Math.min(10, 2 + Math.min(4, Math.floor(days / 2)) + Math.min(4, p.warmup.sessions))
  const young = pts < 10
  return {
    key: 'age', label: 'Ancienneté', points: pts, max: 10,
    hints: young ? ['Profil récent : le réchauffement automatique le fera vieillir.'] : [],
    fix: young ? 'warmup' : undefined,
  }
}

function consistency(p: Profile, proxy: ScoreProxy | undefined, ctx: ScoreContext): ScoreCriterion {
  const t = proxy?.lastTest
  const pc = t?.country
  const hints: string[] = []
  let fix: FixAction | undefined
  let pts = 0
  if (t?.timezone && p.timezone === t.timezone) pts += 3
  else if (pc && p.country === pc) {
    pts += 2
    hints.push(`Fuseau ${p.timezone} différent de celui du proxy (${t?.timezone ?? '?'}).`)
  } else hints.push(t ? `Fuseau ${p.timezone} incohérent avec l'IP du proxy.` : 'Testez le proxy pour vérifier fuseau et langue.')
  if (pc && countryFromLocale(p.locale) === pc) pts += 3
  else if (t) hints.push(`Langue ${p.locale} incohérente avec l'IP (${countryName(pc) ?? '?'}).`)
  if (hints.length) fix = 'alignSettings'
  const req = p.targetSite ? resolveSite(p.targetSite)?.country : undefined
  if (!req || pc === req) pts += 2
  else {
    hints.push(`Le site exige une IP ${countryName(req)} (proxy : ${countryName(pc) ?? 'inconnu'}).`)
    fix = 'changeProxy'
  }
  if (proxy && !ctx.proxyShared) pts += 2
  else if (proxy) hints.push('Proxy partagé avec un autre profil.')
  return { key: 'consistency', label: 'Réglages cohérents', points: pts, max: 10, hints, fix }
}
