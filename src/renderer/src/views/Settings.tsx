import { useEffect, useState, type ReactNode } from 'react'
import { TriangleAlert, Download, FolderOpen, RefreshCw, Search } from 'lucide-react'
import type { AppState, Settings, SettingsPatch } from '../../../shared/types'
import { SIGNATURE, TAGLINE } from '../../../shared/brand'
import { clamp } from '../../../shared/format'
import { api, run } from '../api'
import { Button, LogoTile, PageHeader, Segmented, Toggle, Wordmark, cx, inputCls } from '../ui'

const save = (patch: SettingsPatch) => run(api.updateSettings(patch))
const selectCls = cx(inputCls, 'h-8 w-auto pr-8 text-xs')

export function SettingsView({ state, onImportProfile }: { state: AppState; onImportProfile: () => void }) {
  const s = state.settings
  const e = state.engine
  const w = s.warmup
  const setWarmup = (patch: Partial<Settings['warmup']>) => save({ warmup: { ...w, ...patch } })
  const hours = Array.from({ length: 25 }, (_, h) => h)

  return (
    <>
      <PageHeader eyebrow="Espace de travail" title="Réglages" />
      <div className="max-w-[760px] space-y-3">
        <Section title="Navigateur">
          {e.found ? (
            <Row label="Google Chrome détecté" desc={`Chrome ${e.major ?? '?'} · ${e.path ?? ''}`}>
              <Button size="sm" icon={RefreshCw} onClick={() => void run(api.redetectChrome())}>
                Re-détecter
              </Button>
            </Row>
          ) : (
            <div className="flex items-start gap-3 rounded-[10px] border border-danger/40 bg-danger/10 px-3 py-2.5">
              <TriangleAlert size={16} className="text-danger mt-0.5 shrink-0" />
              <div className="flex-1">
                <div className="text-[13px] font-semibold">Google Chrome introuvable</div>
                <div className="text-[11px] text-t2 mt-0.5">Installez Chrome ou indiquez son emplacement. Aucun profil ne peut être lancé sans lui.</div>
              </div>
              <Button size="sm" variant="white" onClick={() => void api.openExternal('https://www.google.com/chrome/')}>
                Télécharger Chrome
              </Button>
            </div>
          )}
          <Row label="Chemin personnalisé" desc={s.chromePath || 'Automatique'}>
            <Button size="sm" icon={Search} onClick={() => void run(api.chooseChromePath())}>
              Parcourir…
            </Button>
          </Row>
        </Section>

        <Section title="Empreinte">
          <Row label="Bruit d'empreinte (canvas, WebGL, audio)" desc="Rend chaque profil unique sur cette machine. S'applique aux nouveaux profils.">
            <Toggle checked={s.noiseDefault} onChange={(v) => void save({ noiseDefault: v })} label="Bruit d'empreinte" />
          </Row>
        </Section>

        <Section title="Cookies">
          <Row label="Cookies générés à la création" desc="Nombre de cookies visé par défaut (50 à 2 000).">
            <NumberField value={s.cookieTargetDefault} min={50} max={2000} step={50} onCommit={(v) => void save({ cookieTargetDefault: v })} />
          </Row>
        </Section>

        <Section title="Réchauffement automatique">
          <Row label="Réchauffement automatique" desc="Visites courtes et régulières pour garder chaque profil vivant. L'application doit rester ouverte.">
            <Toggle checked={w.enabled} onChange={(v) => void setWarmup({ enabled: v })} label="Réchauffement automatique" />
          </Row>
          <Row label="Fréquence" desc="Délai minimal entre deux réchauffements d'un même profil.">
            <select className={selectCls} value={w.intervalHours} onChange={(ev) => void setWarmup({ intervalHours: Number(ev.target.value) })} disabled={!w.enabled}>
              {[12, 24, 48].map((h) => (
                <option key={h} value={h}>
                  toutes les {h} h
                </option>
              ))}
            </select>
          </Row>
          <Row label="Plage horaire" desc="Heure locale du profil.">
            <div className="flex items-center gap-1.5 text-xs text-t3">
              <select className={selectCls} value={w.windowStart} onChange={(ev) => void setWarmup({ windowStart: Number(ev.target.value) })} disabled={!w.enabled}>
                {hours.slice(0, 24).map((h) => (
                  <option key={h} value={h} disabled={h >= w.windowEnd}>
                    {h} h
                  </option>
                ))}
              </select>
              –
              <select className={selectCls} value={w.windowEnd} onChange={(ev) => void setWarmup({ windowEnd: Number(ev.target.value) })} disabled={!w.enabled}>
                {hours.slice(1).map((h) => (
                  <option key={h} value={h} disabled={h <= w.windowStart}>
                    {h} h
                  </option>
                ))}
              </select>
            </div>
          </Row>
          <Row label="Profils en parallèle" desc="Nombre maximal de réchauffements simultanés.">
            <select className={selectCls} value={w.maxParallel} onChange={(ev) => void setWarmup({ maxParallel: Number(ev.target.value) })} disabled={!w.enabled}>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Row>
        </Section>

        <Section title="Test de proxy">
          <Row label="Service de géolocalisation IP" desc={s.ipIntel.provider === 'ip-api' ? 'ip-api.com — gratuit, usage non commercial.' : 'ipapi.is — détecte mieux les datacenters ; demande une clé API (sans clé, ip-api.com est utilisé).'}>
            <div className="w-[200px]">
              <Segmented
                value={s.ipIntel.provider}
                onChange={(provider) => void save({ ipIntel: { ...s.ipIntel, provider } })}
                options={[
                  { value: 'ip-api', label: 'ip-api.com' },
                  { value: 'ipapi.is', label: 'ipapi.is' },
                ]}
              />
            </div>
          </Row>
          <Row label="Clé API" desc="Facultative pour ip-api.com (quotas plus élevés), indispensable pour ipapi.is.">
            <TextField value={s.ipIntel.apiKey ?? ''} secret onCommit={(apiKey) => void save({ ipIntel: { ...s.ipIntel, apiKey: apiKey || undefined } })} />
          </Row>
          <Row label="Seuil de latence" desc="Au-delà, le proxy est jugé lent (ms).">
            <NumberField value={s.latencyWarnMs} min={50} max={5000} step={50} onCommit={(v) => void save({ latencyWarnMs: v })} />
          </Row>
        </Section>

        <Section title="Données">
          <Row label="Dossier des données" desc={state.dataDir}>
            <Button size="sm" icon={FolderOpen} onClick={() => void api.openDataFolder()}>
              Ouvrir
            </Button>
          </Row>
          <Row label="Importer un profil" desc="Fichier .feurprofile chiffré, exporté depuis une autre machine.">
            <Button size="sm" icon={Download} onClick={onImportProfile}>
              Importer…
            </Button>
          </Row>
        </Section>

        <Section title="Licence">
          <div className="py-1">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-semibold">Licence {state.license.plan}</span>
              <span className="text-t2 tnum">
                {state.license.used} profils sur {state.license.max}
              </span>
            </div>
            <div className="mt-2 h-[3px] rounded-full bg-white/8 overflow-hidden">
              <div className="h-full bg-brand rounded-full" style={{ width: `${Math.min(100, (state.license.used / Math.max(1, state.license.max)) * 100)}%` }} />
            </div>
          </div>
        </Section>

        <Section title="À propos">
          <div className="flex items-center gap-3 py-1">
            <LogoTile size={36} />
            <div>
              <Wordmark className="text-[15px]" />
              <div className="text-[11px] text-t3">
                Version {state.version} · {TAGLINE}
              </div>
              <div className="text-[11px] text-t2 italic mt-0.5">{SIGNATURE}</div>
            </div>
          </div>
        </Section>
      </div>
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[14px] bg-card border border-white/7 card-shadow px-4 py-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-t3 mb-1">{title}</h2>
      <div className="divide-y divide-white/5">{children}</div>
    </section>
  )
}

function Row({ label, desc, children }: { label: string; desc?: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{label}</div>
        {desc && (
          <div className="text-[11px] text-t3 mt-0.5 truncate" title={desc}>
            {desc}
          </div>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function NumberField({ value, min, max, step, onCommit }: { value: number; min: number; max: number; step: number; onCommit: (v: number) => void }) {
  const [v, setV] = useState(String(value))
  useEffect(() => setV(String(value)), [value])
  const commit = () => {
    const n = clamp(Math.round(Number(v) / step) * step || value, min, max)
    setV(String(n))
    if (n !== value) onCommit(n)
  }
  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
      }}
      className={cx(inputCls, 'h-8 w-[88px] text-center text-xs tnum')}
    />
  )
}

function TextField({ value, secret, onCommit }: { value: string; secret?: boolean; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <input
      type={secret ? 'password' : 'text'}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() !== value && onCommit(v.trim())}
      autoComplete="off"
      className={cx(inputCls, 'h-8 w-[200px] text-xs')}
      placeholder="—"
    />
  )
}
