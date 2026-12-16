import { useEffect, useState } from 'react'
import { Download, Eye, EyeOff, Upload } from 'lucide-react'
import type { AppState } from '../../../shared/types'
import { FILE_EXT } from '../../../shared/brand'
import { api, run, toast } from '../api'
import { Button, Field, Modal, ModalHeader, cx, inputCls } from '../ui'

function PasswordInput({ id, value, onChange, autoFocus }: { id: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        autoFocus={autoFocus}
        className={cx(inputCls, 'pr-9')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="new-password"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-t3 hover:text-t1"
      >
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  )
}

export function ExportModal({ id, state, onClose }: { id: string | null; state: AppState; onClose: () => void }) {
  const p = id ? state.profiles.find((x) => x.id === id) : undefined
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [includeProxy, setIncludeProxy] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setPw('')
    setPw2('')
    setIncludeProxy(false)
    setBusy(false)
  }, [id])

  const tooShort = pw.length > 0 && pw.length < 8
  const mismatch = pw2.length > 0 && pw !== pw2
  const valid = pw.length >= 8 && pw === pw2

  async function submit() {
    if (!p || !valid || busy) return
    setBusy(true)
    const res = await run(api.exportProfile(p.id, { password: pw, includeProxy }))
    setBusy(false)
    if (res) {
      toast('success', 'Profil exporté')
      onClose()
    }
  }

  return (
    <Modal open={!!p} onClose={onClose} width={420} labelledBy="ex-title">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <ModalHeader icon={Upload} title="Exporter le profil" id="ex-title" />
        <p className="text-xs text-t2 -mt-1 mb-3.5">
          {p?.name} · fichier .{FILE_EXT} chiffré (AES-256). Sans le mot de passe, il est illisible.
        </p>
        <div className="space-y-3">
          <Field label="Mot de passe" htmlFor="ex-pw" hint={tooShort ? <span className="text-warn">8 caractères minimum</span> : undefined}>
            <PasswordInput id="ex-pw" value={pw} onChange={setPw} autoFocus />
          </Field>
          <Field label="Confirmer le mot de passe" htmlFor="ex-pw2" hint={mismatch ? <span className="text-warn">Les mots de passe ne correspondent pas</span> : undefined}>
            <PasswordInput id="ex-pw2" value={pw2} onChange={setPw2} />
          </Field>
          {p?.proxyId && (
            <label className="flex items-center gap-2.5 text-[13px] cursor-pointer">
              <input type="checkbox" checked={includeProxy} onChange={(e) => setIncludeProxy(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
              Inclure le proxy (identifiants compris)
            </label>
          )}
        </div>
        <div className="flex gap-2.5 mt-[18px]">
          <Button size="lg" className="w-[120px]" onClick={onClose}>
            Annuler
          </Button>
          <Button size="lg" variant="brand" type="submit" icon={Upload} className="flex-1" disabled={!valid} loading={busy}>
            Exporter…
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function ImportProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setPw('')
      setBusy(false)
    }
  }, [open])

  async function submit() {
    if (!pw || busy) return
    setBusy(true)
    const p = await run(api.importProfile({ password: pw }))
    setBusy(false)
    if (p) {
      toast('success', `Profil importé : ${p.name}`)
      onClose()
    }
  }

  return (
    <Modal open={open} onClose={onClose} width={420} labelledBy="im-title">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <ModalHeader icon={Download} title="Importer un profil" id="im-title" />
        <p className="text-xs text-t2 -mt-1 mb-3.5">Saisissez le mot de passe choisi à l'export, puis choisissez le fichier .{FILE_EXT}.</p>
        <Field label="Mot de passe du fichier" htmlFor="im-pw">
          <PasswordInput id="im-pw" value={pw} onChange={setPw} autoFocus />
        </Field>
        <div className="flex gap-2.5 mt-[18px]">
          <Button size="lg" className="w-[120px]" onClick={onClose}>
            Annuler
          </Button>
          <Button size="lg" variant="brand" type="submit" icon={Download} className="flex-1" disabled={!pw} loading={busy}>
            Choisir le fichier…
          </Button>
        </div>
      </form>
    </Modal>
  )
}
