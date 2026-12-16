import { useState } from 'react'
import { Copy, ExternalLink, Package, Plus, Trash2 } from 'lucide-react'
import type { AppState, ParcelInput } from '../../../shared/types'
import { CARRIER_LABEL, trackingUrl } from '../../../shared/derive'
import { fmtDateTime, plural } from '../../../shared/format'
import { api, run, toast } from '../api'
import { Button, Field, IconButton, PageHeader, Segmented, cx, inputCls } from '../ui'

const COLS = 'grid grid-cols-[72px_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.2fr)_140px_auto] items-center gap-3'
const BADGE = { dhl: 'bg-[#FFCC00]/12 text-[#FFCC00] border-[#FFCC00]/35', ups: 'bg-[#C08A4E]/14 text-[#D9A066] border-[#C08A4E]/40' }
const CARRIERS: { value: ParcelInput['carrier']; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'dhl', label: 'DHL' },
  { value: 'ups', label: 'UPS' },
]

/** Colis DHL / UPS : numéros collés depuis les mails, suivis sur la page du transporteur. */
export function ParcelsView({ state }: { state: AppState }) {
  const [numbers, setNumbers] = useState('')
  const [carrier, setCarrier] = useState<ParcelInput['carrier']>('auto')
  const [profileId, setProfileId] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const names = new Map(state.profiles.map((p) => [p.id, p.name]))
  const list = [...state.parcels].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  async function add() {
    if (!numbers.trim() || busy) return
    setBusy(true)
    const n = await run(api.addParcels({ numbers, carrier, profileId: profileId || undefined, note: note || undefined }))
    setBusy(false)
    if (n) {
      toast('success', plural(n, 'colis ajouté', 'colis ajoutés'))
      setNumbers('')
      setNote('')
    }
  }

  return (
    <>
      <PageHeader eyebrow="Espace de travail" title="Suivi" />

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
        className="rounded-[14px] bg-card border border-white/7 card-shadow p-4 mb-4"
      >
        <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-4">
          <Field label="Numéros de suivi" htmlFor="pc-numbers" hint="Collez-les depuis vos mails : un par ligne ou séparés par des virgules.">
            <textarea
              id="pc-numbers"
              rows={3}
              maxLength={5000}
              className={cx(inputCls, 'h-auto py-2 resize-none font-mono')}
              value={numbers}
              onChange={(e) => setNumbers(e.target.value)}
              placeholder={'1Z999AA10123456784\n1234567890'}
            />
          </Field>
          <div className="space-y-3">
            <Field label="Transporteur">
              <Segmented value={carrier} onChange={setCarrier} options={CARRIERS} />
            </Field>
            <Field label="Profil" htmlFor="pc-profile">
              <select id="pc-profile" className={cx(inputCls, 'h-9 text-xs')} value={profileId} onChange={(e) => setProfileId(e.target.value)}>
                <option value="">Aucun</option>
                {state.profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
        <div className="flex items-end gap-3 mt-3">
          <Field label="Note (facultative)" htmlFor="pc-note" className="flex-1">
            <input id="pc-note" className={inputCls} maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Commande, boutique…" />
          </Field>
          <Button type="submit" variant="brand" size="lg" icon={Plus} loading={busy} disabled={!numbers.trim()}>
            Ajouter
          </Button>
        </div>
      </form>

      {list.length === 0 ? (
        <div className="flex flex-col items-center text-center py-14">
          <div className="size-11 rounded-xl bg-white/5 grid place-items-center text-t2">
            <Package size={20} />
          </div>
          <h2 className="mt-5 text-lg font-semibold">Aucun colis suivi</h2>
          <p className="mt-1.5 text-[13px] text-t2">Ajoutez les numéros DHL ou UPS reçus par mail : un clic ouvre ensuite la page de suivi du transporteur.</p>
        </div>
      ) : (
        <div className="rounded-[14px] bg-card border border-white/7 card-shadow overflow-hidden">
          <div className={cx(COLS, 'h-9 px-4 text-[11px] text-t3 border-b border-white/6')}>
            <span>Transporteur</span>
            <span>Numéro</span>
            <span>Profil</span>
            <span>Note</span>
            <span>Ajouté le</span>
            <span />
          </div>
          {list.map((x) => (
            <div key={x.id} className={cx(COLS, 'h-12 px-4 border-b border-white/5 last:border-0')}>
              <span>
                <span className={cx('inline-flex h-5 items-center px-2 rounded-md border text-[11px] font-bold', BADGE[x.carrier])}>{CARRIER_LABEL[x.carrier]}</span>
              </span>
              <span className="min-w-0 flex items-center gap-1">
                <span className="text-[13px] font-mono truncate">{x.number}</span>
                <IconButton icon={Copy} label="Copier le numéro" className="size-7 shrink-0" onClick={() => void run(navigator.clipboard.writeText(x.number), 'Numéro copié')} />
              </span>
              <span className="text-xs text-t2 truncate">{(x.profileId && names.get(x.profileId)) || '—'}</span>
              <span className="text-xs text-t2 truncate">{x.note || '—'}</span>
              <span className="text-xs text-t3 tnum whitespace-nowrap">{fmtDateTime(x.createdAt)}</span>
              <span className="flex items-center justify-end gap-1">
                <Button size="sm" icon={ExternalLink} onClick={() => void run(api.openExternal(trackingUrl(x)))}>
                  Suivre
                </Button>
                <IconButton icon={Trash2} label="Retirer ce colis" onClick={() => void run(api.deleteParcel(x.id), 'Colis retiré')} />
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
