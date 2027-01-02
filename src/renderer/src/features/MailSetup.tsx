import { useState, type ReactNode } from 'react'
import { Check, Copy, ExternalLink, Plug } from 'lucide-react'
import { api, errMsg, run } from '../api'
import { Button, Field, cx, inputCls } from '../ui'
import { isRefusal } from './Inbox'
import { DomainForm, copyPassword, copyText } from './MailForms'

const IONOS_MAIL_URL = 'https://my.ionos.fr/email/'

/**
 * Première connexion d'un domaine. IONOS n'a pas d'API pour créer une boîte : l'utilisateur la crée une fois, avec les valeurs données ici.
 * `pending` : le mot de passe est créé, la boîte pas encore vérifiée. `created` : la boîte vient d'être déconnectée, il ne manque que son mot de passe.
 */
export function MailSetup({ domain, pending, created }: { domain: string; pending: boolean; created: boolean }) {
  const [opened, setOpened] = useState(false)
  const [changing, setChanging] = useState(false)
  const [existing, setExisting] = useState(created)
  const [user, setUser] = useState(`*@${domain}`)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const step = pending ? 3 : opened ? 2 : 1

  async function connect(input: { user: string; password?: string }) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api.connectMailbox(input)
    } catch (e) {
      setError(errMsg(e))
    }
    setBusy(false)
  }

  if (!domain)
    return (
      <div className="m-auto w-[420px] max-w-full px-6 py-10">
        <h2 className="text-[20px] font-[650] tracking-[-0.01em]">Quel est votre nom de domaine ?</h2>
        <p className="mt-1.5 mb-5 text-[13px] leading-relaxed text-t2">Celui que vous avez chez IONOS. Toutes vos adresses mail seront créées dessus.</p>
        <DomainForm submit="Continuer" />
      </div>
    )
  return (
    <div className="flex-1 overflow-y-auto flex">
      <div className="m-auto w-[620px] max-w-full px-6 py-8">
        <div className="flex items-start gap-4">
          <h2 className="min-w-0 flex-1 text-[20px] leading-tight font-[650] tracking-[-0.01em] break-words">Recevez ici tous les mails de {domain}</h2>
          <Button size="sm" onClick={() => setChanging(!changing)}>
            {changing ? 'Annuler' : 'Changer de domaine'}
          </Button>
        </div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-t2">À faire une seule fois. Ensuite, chaque nom que vous créez reçoit des mails tout de suite.</p>
        {changing && (
          <div className="mt-4">
            <DomainForm initial={domain} submit="Continuer" onDone={() => setChanging(false)} />
          </div>
        )}

        {existing ? (
          <form
            noValidate
            className="mt-7"
            onSubmit={(e) => {
              e.preventDefault()
              void connect({ user, password })
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="Adresse de la boîte" htmlFor="mb-user">
                <input id="mb-user" className={inputCls} maxLength={254} value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" spellCheck={false} />
              </Field>
              <Field label="Son mot de passe" htmlFor="mb-pass" hint="Gardé chiffré sur cet ordinateur.">
                <input id="mb-pass" type="password" autoFocus className={inputCls} maxLength={256} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
              </Field>
            </div>
            <Button type="submit" size="lg" variant="brand" icon={Plug} className="mt-4" loading={busy} disabled={!user.trim() || !password}>
              Connecter la boîte
            </Button>
          </form>
        ) : (
          <ol className="mt-7 space-y-6">
            <Step
              n={1}
              step={step}
              title="Ouvrez votre espace IONOS"
              text="Choisissez « Créer une adresse e-mail », puis une boîte Email Basic ou Email Pro. Si IONOS affiche « Commander », elle est payante. Pas la redirection : elle ne garde aucun mail et ne permet pas de répondre."
              action={
                <Button
                  variant={step === 1 ? 'brand' : 'ghost'}
                  icon={ExternalLink}
                  onClick={() => {
                    setOpened(true)
                    void run(api.openExternal(IONOS_MAIL_URL))
                  }}
                >
                  Ouvrir IONOS
                </Button>
              }
            />
            <Step n={2} step={step} title="Recopiez ces valeurs dans le formulaire" text="L'étoile veut dire « tous les noms ». L'app crée le mot de passe et le garde pour vous.">
              <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 rounded-[10px] bg-t1 px-4 py-3.5 text-[#1c1f26]">
                <Value label="Nom de l'adresse" value="*" strong>
                  <Button size="sm" variant="white" icon={Copy} className="border border-black/15" onClick={() => void copyText('*', 'Nom copié')}>
                    Copier
                  </Button>
                </Value>
                <Value label="Domaine, à choisir dans la liste" value={domain} />
                <Value label="Mot de passe, à coller deux fois" value="••••••••••••••••••••" className="col-span-2">
                  <Button size="sm" variant={step === 2 ? 'brand' : 'white'} icon={Copy} className="border border-black/15" onClick={() => void copyPassword(domain)}>
                    Copier le mot de passe
                  </Button>
                </Value>
              </dl>
            </Step>
            <Step
              n={3}
              step={step}
              title="Enregistrez chez IONOS, puis revenez ici"
              text="Une boîte toute neuve met parfois quelques minutes à répondre."
              action={
                <Button variant={step === 3 ? 'brand' : 'ghost'} icon={Plug} loading={busy} disabled={!pending} onClick={() => void connect({ user: `*@${domain}` })}>
                  Connecter la boîte
                </Button>
              }
            />
          </ol>
        )}
        {error && (
          <div role="alert" ref={(el) => el?.scrollIntoView({ block: 'nearest' })} className="mt-4 rounded-[10px] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed">
            <p className="font-semibold">{error}</p>
            {!existing && isRefusal(error) && (
              <p className="mt-0.5 text-t2">Si vous venez de créer la boîte, attendez quelques minutes et réessayez. Sinon, copiez à nouveau le mot de passe et remplacez celui de la boîte chez IONOS.</p>
            )}
          </div>
        )}
        <button
          type="button"
          className="mt-7 text-[12px] text-t2 hover:text-t1 underline underline-offset-4 decoration-white/20"
          onClick={() => {
            setExisting(!existing)
            setError('')
          }}
        >
          {existing ? 'Créer une nouvelle boîte' : "J'ai déjà une boîte sur ce domaine"}
        </button>
      </div>
    </div>
  )
}

function Step({ n, step, title, text, action, children }: { n: number; step: number; title: string; text: string; action?: ReactNode; children?: ReactNode }) {
  const done = n < step
  return (
    <li className="flex gap-4" aria-current={n === step ? 'step' : undefined}>
      <span className={cx('size-6 shrink-0 rounded-full grid place-items-center text-[12px] font-semibold tnum', done ? 'bg-ok/15 text-ok' : n === step ? 'bg-brand text-white' : 'bg-white/8 text-t2')}>
        {done ? <Check size={13} strokeWidth={3} aria-label="Fait" /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-6">
          <div className="min-w-0 flex-1">
            <h3 className="text-[14px] leading-6 font-semibold">{title}</h3>
            <p className="mt-0.5 text-[13px] leading-relaxed text-t2">{text}</p>
          </div>
          {action}
        </div>
        {children}
      </div>
    </li>
  )
}

/** Un champ du formulaire IONOS, sur fond clair comme le site. */
function Value({ label, value, strong, className, children }: { label: string; value: string; strong?: boolean; className?: string; children?: ReactNode }) {
  return (
    <div className={cx('min-w-0', className)}>
      <dt className="text-[11px] text-black/55">{label}</dt>
      <dd className="mt-1 h-7 flex items-center gap-3">
        <span className={cx('min-w-0 flex-1 truncate select-text', strong ? 'text-[20px] font-bold leading-none translate-y-[3px]' : 'text-[14px] font-medium')}>{value}</span>
        {children}
      </dd>
    </div>
  )
}
