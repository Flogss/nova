import { useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, ExternalLink, Loader2, Plug } from 'lucide-react'
import type { DomainSetup } from '../../../shared/types'
import { api, errMsg, run } from '../api'
import { Button, Field, cx, inputCls } from '../ui'
import { DomainForm, KeyForm, copyText } from './MailForms'

const openUrl = (url: string) => void run(api.openExternal(url))
const linkCls = 'text-[12px] text-t2 hover:text-t1 underline underline-offset-4 decoration-white/20'

/**
 * Mise en route d'un domaine : compte Resend, clé, puis réglages du domaine suivis jusqu'à leur validation.
 * `pending` : clé acceptée, domaine pas encore validé. `known` : la clé d'un autre domaine peut servir. `imap` : une boîte IONOS vient d'être déconnectée.
 */
export function MailSetup({ domain, pending, known, imap }: { domain: string; pending: boolean; known: boolean; imap: boolean }) {
  const [opened, setOpened] = useState(false)
  const [changing, setChanging] = useState(false)
  const [rekey, setRekey] = useState(false)
  const [ionos, setIonos] = useState(imap)
  const [user, setUser] = useState(`*@${domain}`)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const step = pending && !rekey ? 3 : opened || known || rekey ? 2 : 1

  async function connect(start: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await start()
    } catch (e) {
      setError(errMsg(e))
    }
    setBusy(false)
  }

  if (!domain)
    return (
      <div className="m-auto w-[420px] max-w-full px-6 py-10">
        <h2 className="text-[20px] font-[650] tracking-[-0.01em]">Quel est votre nom de domaine ?</h2>
        <p className="mt-1.5 mb-5 text-[13px] leading-relaxed text-t2">Toutes vos adresses mail seront créées dessus.</p>
        <DomainForm submit="Continuer" />
      </div>
    )
  return (
    <div className="flex-1 overflow-y-auto flex">
      <div className="m-auto w-[620px] max-w-full px-6 py-8">
        <div className="flex items-start gap-4">
          <h2 className="min-w-0 flex-1 text-[20px] leading-tight font-[650] tracking-[-0.01em] break-words">{ionos ? `Recevez ici les mails de ${domain}` : `Recevez et envoyez ici les mails de ${domain}`}</h2>
          <Button size="sm" onClick={() => setChanging(!changing)}>
            {changing ? 'Annuler' : 'Changer de domaine'}
          </Button>
        </div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-t2">
          {ionos ? 'Avec une boîte Email Basic ou Email Pro que vous payez déjà chez IONOS. Les réponses partent de son webmail.' : "À faire une seule fois. Ensuite, chaque nom que vous créez reçoit et envoie des mails tout de suite."}
        </p>
        {changing && (
          <div className="mt-4">
            <DomainForm initial={domain} submit="Continuer" onDone={() => setChanging(false)} />
          </div>
        )}

        {ionos ? (
          <form
            noValidate
            className="mt-7"
            onSubmit={(e) => {
              e.preventDefault()
              void connect(() => api.connectMailbox({ user, password }))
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
              title="Créez votre compte Resend"
              text="C'est le service qui reçoit et envoie vos mails. Gratuit jusqu'à 100 mails par jour."
              action={
                step === 1 && (
                  <Button
                    variant="brand"
                    icon={ExternalLink}
                    onClick={() => {
                      setOpened(true)
                      openUrl('https://resend.com/signup')
                    }}
                  >
                    Ouvrir Resend
                  </Button>
                )
              }
            >
              {step === 1 && (
                <button type="button" className={cx(linkCls, 'mt-2')} onClick={() => setOpened(true)}>
                  J'ai déjà un compte
                </button>
              )}
            </Step>
            {known && !rekey ? (
              <Step
                n={2}
                step={step}
                title="Utilisez votre compte Resend"
                text="La clé de votre autre domaine sert aussi pour celui-ci."
                action={step === 2 && <Button variant="brand" icon={Plug} loading={busy} onClick={() => void connect(() => api.connectResend(domain))}>Continuer</Button>}
              />
            ) : (
              <Step
                n={2}
                step={step}
                title="Collez votre clé"
                text={'Chez Resend, page «\u00a0API Keys\u00a0» : cliquez sur «\u00a0Create API Key\u00a0», laissez la permission «\u00a0Full access\u00a0», puis copiez la clé.'}
                action={
                  step === 2 ? (
                    <Button icon={ExternalLink} onClick={() => openUrl('https://resend.com/api-keys')}>Créer la clé</Button>
                  ) : (
                    step === 3 && <Button size="sm" onClick={() => setRekey(true)}>Changer de clé</Button>
                  )
                }
              >
                {step === 2 && (
                  <div className="mt-3">
                    <KeyForm domain={domain} submit="Continuer" onDone={() => setRekey(false)} />
                    {rekey && (
                      <button type="button" className={cx(linkCls, 'mt-2')} onClick={() => setRekey(false)}>
                        Garder la clé actuelle
                      </button>
                    )}
                  </div>
                )}
              </Step>
            )}
            <Step n={3} step={step} title={`Reliez ${domain} à Resend`} text="Ses mails arriveront alors ici. Une boîte ou une redirection déjà créée sur ce domaine n'en recevra plus.">
              {step === 3 && <Dns key={domain} domain={domain} />}
            </Step>
          </ol>
        )}
        {error && (
          <p role="alert" ref={(el) => el?.scrollIntoView({ block: 'nearest' })} className="mt-4 rounded-[10px] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed font-semibold">
            {error}
          </p>
        )}
        <button
          type="button"
          className={cx(linkCls, 'mt-7')}
          onClick={() => {
            setIonos(!ionos)
            setError('')
          }}
        >
          {ionos ? 'Utiliser Resend, gratuit' : "J'ai déjà une boîte payante chez IONOS"}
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
            <h3 className="text-[14px] leading-6 font-semibold break-words">{title}</h3>
            {!done && <p className="mt-0.5 text-[13px] leading-relaxed text-t2">{text}</p>}
          </div>
          {action}
        </div>
        {children}
      </div>
    </li>
  )
}

/** Réglages du domaine : en un clic quand son hébergeur le permet, sinon à recopier. Relus tout seuls jusqu'à leur validation. */
function Dns({ domain }: { domain: string }) {
  const [s, setS] = useState<DomainSetup>()
  const [byHand, setByHand] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function check(verify?: boolean) {
    setBusy(!!verify)
    try {
      setS(await api.checkResend(domain, verify))
      setError('')
    } catch (e) {
      setError(errMsg(e))
    }
    setBusy(false)
  }
  useEffect(() => {
    void check()
    const t = setInterval(() => {
      if (!document.hidden) void check()
    }, 15_000)
    return () => clearInterval(t)
  }, [])

  const table = !!s && (byHand || !s.link)
  const received = s?.records.some((r) => r.type === 'MX' && r.name === '@' && r.ok)
  return (
    <div className="mt-3">
      {s?.link && !byHand && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="brand" size="lg" icon={ExternalLink} onClick={() => openUrl(s.link!)}>
            Régler en un clic
          </Button>
          <button type="button" className={linkCls} onClick={() => setByHand(true)}>
            Le faire à la main
          </button>
          <p className="basis-full text-[12px] leading-relaxed text-t2">Connectez-vous à l'hébergeur de votre domaine, puis acceptez les réglages proposés.</p>
        </div>
      )}
      {table && (
        <>
          <p className="text-[13px] leading-relaxed text-t2">Chez l'hébergeur de votre domaine (IONOS, Cloudflare…), ouvrez les réglages DNS et ajoutez ces lignes. Un clic sur une valeur la copie.</p>
          <table className="mt-3 w-full table-fixed rounded-[10px] bg-t1 text-[13px] text-[#1c1f26]">
            <thead className="text-left text-[11px] text-black/55">
              <tr>
                <th className="w-[68px] h-8 pl-4 font-normal">Type</th>
                <th className="w-[150px] font-normal">Nom</th>
                <th className="font-normal">Valeur</th>
                <th className="w-[54px] font-normal">Priorité</th>
                <th className="w-[38px]">
                  <span className="sr-only">État</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {s.records.map((r) => (
                <tr key={`${r.type} ${r.name} ${r.value}`} className="border-t border-black/8">
                  <td className="h-9 pl-4 font-semibold">{r.type}</td>
                  <td>
                    <Copyable value={r.name} />
                  </td>
                  <td>
                    <Copyable value={r.value} />
                  </td>
                  <td className="tnum">{r.priority}</td>
                  <td>{r.ok ? <Check size={15} strokeWidth={3} className="text-[#15803d]" aria-label="Validé" /> : <span className="block ml-1 size-2 rounded-full bg-black/20" role="img" aria-label="En attente" title="En attente" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {!!s?.oldMx.length && (table || received) && (
        <p className="mt-3 rounded-[10px] border border-warn/30 bg-warn/10 px-3.5 py-2.5 text-[13px] leading-relaxed">
          Supprimez aussi les anciens serveurs mail (lignes MX) : <span className="font-semibold select-text">{s.oldMx.join(', ')}</span>. Tant qu'ils restent, des mails leur arrivent au lieu d'arriver ici.
        </p>
      )}
      <div className="mt-3.5 flex items-center gap-3 text-[12px] text-t2" role="status">
        <Loader2 size={14} className="shrink-0 animate-spin" />
        <span className="min-w-0 flex-1 leading-relaxed">{error || (s ? "En attente du réglage. L'app vérifie toute seule : comptez quelques minutes, parfois une heure." : 'Lecture des réglages…')}</span>
        <Button size="sm" loading={busy} onClick={() => void check(true)}>Vérifier maintenant</Button>
      </div>
    </div>
  )
}

function Copyable({ value }: { value: string }) {
  return (
    <button type="button" title={value} aria-label={`Copier ${value}`} className="max-w-full h-7 -ml-1.5 pl-1.5 pr-2 rounded-md inline-flex items-center gap-1.5 hover:bg-black/8" onClick={() => void copyText(value, 'Copié')}>
      <span className="truncate">{value}</span>
      <Copy size={12} className="shrink-0 text-black/45" />
    </button>
  )
}
