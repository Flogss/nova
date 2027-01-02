import type { z } from 'zod'
import type * as S from './schemas'

export type CountryCode = z.infer<typeof S.CountryCodeZ>
export type CardColor = z.infer<typeof S.CardColorZ>
export type ProxyType = z.infer<typeof S.ProxyTypeZ>
export type ProxyMode = z.infer<typeof S.ProxyModeZ>
export type ProxyProtocol = z.infer<typeof S.ProxyProtocolZ>
export type ProxyHealth = z.infer<typeof S.ProxyHealthZ>
export type FixAction = z.infer<typeof S.FixActionZ>
export type ProfileStatus = z.infer<typeof S.ProfileStatusZ>
export type ProxyTestResult = z.infer<typeof S.ProxyTestResultZ>
export type Proxy = z.infer<typeof S.ProxyZ>
export type Fingerprint = z.infer<typeof S.FingerprintZ>
export type LeakCheck = z.infer<typeof S.LeakCheckZ>
export type Profile = z.infer<typeof S.ProfileZ>
export type Group = z.infer<typeof S.GroupZ>
export type Session = z.infer<typeof S.SessionZ>
export type Settings = z.infer<typeof S.SettingsZ>
export type DbFile = z.infer<typeof S.DbFileZ>
export type NewProfileInput = z.infer<typeof S.NewProfileInputZ>
export type ProfilePatch = z.infer<typeof S.ProfilePatchZ>
export type ProxyInput = z.infer<typeof S.ProxyInputZ>
export type ProxyDefaults = z.infer<typeof S.ProxyDefaultsZ>
export type SettingsPatch = z.infer<typeof S.SettingsPatchZ>
export type GroupPatch = z.infer<typeof S.GroupPatchZ>
export type Manifest = z.infer<typeof S.ManifestZ>
export type Identity = z.infer<typeof S.IdentityZ>
export type Parcel = z.infer<typeof S.ParcelZ>
export type ParcelInput = z.infer<typeof S.ParcelInputZ>
export type MailAccount = z.infer<typeof S.MailAccountZ>
export type MailInput = z.infer<typeof S.MailInputZ>
export type Mailbox = z.infer<typeof S.MailboxZ>
export type MailboxInput = z.infer<typeof S.MailboxInputZ>
export type StoredMail = z.infer<typeof S.StoredMailZ>
export type MailDraft = z.infer<typeof S.MailDraftZ>
export type MailPatch = z.infer<typeof S.MailPatchZ>
export type MailRef = z.infer<typeof S.MailRefZ>
export type MailAction = z.infer<typeof S.MailActionZ>
export interface MailMessage extends MailRef { from: string; fromName?: string; to: string[]; subject: string; date: string; seen: boolean; spam: boolean; pdf: boolean; sent?: boolean }
export interface MailContent { html?: string; text?: string; attachments: string[]; replyTo?: string }
/** Validation du domaine par Resend. `link` : réglage en un clic ; sinon `records` à ajouter et `oldMx` à supprimer chez l'hébergeur du domaine. */
export interface DomainSetup { ready: boolean; link?: string; records: { type: string; name: string; value: string; priority?: number; ok: boolean }[]; oldMx: string[] }

/** Fichier du dossier « documents » d'un profil. */
export interface ProfileDocument { name: string; size: number; addedAt: string }

export type Os = 'windows' | 'macos' | 'linux'
export interface Size { width: number; height: number }

/** Ce que le renderer reçoit : jamais le mot de passe chiffré. */
export type PublicProxy = Omit<Proxy, 'passwordEnc'> & { hasPassword: boolean; assignedProfileId?: string }

export interface EngineInfo { found: boolean; path?: string; version?: string; major?: number; os: Os; osLabel: string }

export type LeakKey = 'ip' | 'timezone' | 'language' | 'webrtc' | 'fingerprint'
export interface LeakStep { key: LeakKey; label: string; value: string; status: 'pending' | 'ok' | 'fail' }
export interface LiveLeak { steps: LeakStep[]; done: boolean; ok: boolean; failed?: string }

export interface AppState {
  profiles: Profile[]
  proxies: PublicProxy[]
  groups: Group[]
  settings: Settings
  running: string[]
  parcels: Parcel[]
  mails: MailAccount[]
  /** Domaines connectés, sans clé ni mot de passe. `resend` : peut aussi envoyer. */
  mailboxes: { user: string; domain: string; autoPdf: boolean; pending?: boolean; resend: boolean }[]
  hiddenSenders: string[]
  engine: EngineInfo
  /** Contrôles après lancement en cours/terminés, par profil lancé (toast natif). */
  leaks: Record<string, LiveLeak>
  dataDir: string
  version: string
}

export type ScoreLevel = 'FAIBLE' | 'MOYEN' | 'BON' | 'EXCELLENT'
export type ScoreKey = 'fingerprint' | 'proxy' | 'ipStable' | 'history' | 'age' | 'consistency'
export interface ScoreCriterion { key: ScoreKey; label: string; points: number; max: number; hints: string[]; fix?: FixAction }
export interface ScoreBreakdown { total: number; level: ScoreLevel; criteria: ScoreCriterion[] }

export type LaunchCheckKey = 'browser' | 'fingerprint' | 'proxy' | 'site' | 'timezone' | 'language' | 'webrtc' | 'dns'
export interface LaunchCheck {
  key: LaunchCheckKey
  label: string
  value: string
  status: 'pending' | 'running' | 'ok' | 'fail'
  detail?: string
  fix?: FixAction
}

export interface SiteResolution {
  domain: string
  presetId?: string
  label: string
  country?: CountryCode
  countryName?: string
  prep?: string
  requirements: string[]
  startUrl: string
}

export interface DashboardDay { date: string; label: string; count: number; today: boolean }
export interface DashboardRecent { id: string; name: string; initials: string; color: CardColor; status: string; score: number }
export interface DashboardData {
  kpis: { profiles: number; running: number; avgScore: number; cookies: number }
  days: DashboardDay[]
  recent: DashboardRecent[]
}

export type ProxyTestStep = 'geo' | 'type' | 'latency' | 'blacklists' | 'fraud' | 'verdict'

export type AppEvent =
  | { type: 'launch-check'; id: string; check: LaunchCheck }
  | { type: 'proxy-test-step'; proxyId: string; step: ProxyTestStep; status: 'running' | 'ok' | 'fail'; value?: string }
  | { type: 'toast'; level: 'success' | 'info' | 'error'; message: string }
  | { type: 'open-score'; id: string }
  | { type: 'open-edit'; id: string }
  | { type: 'open-export'; id: string }
  | { type: 'ask-delete'; id: string }
  | { type: 'open-sheet'; id: string }

export interface ImportProxiesResult { added: number; ids: string[]; errors: { line: number; reason: string }[] }

export interface Api {
  getState(): Promise<AppState>
  onState(cb: (s: AppState) => void): () => void
  onEvent(cb: (e: AppEvent) => void): () => void

  createProfile(input: NewProfileInput): Promise<Profile>
  updateProfile(id: string, patch: ProfilePatch): Promise<Profile>
  deleteProfile(id: string): Promise<void>
  regenerateFingerprint(id: string): Promise<Profile>
  launchProfile(id: string): Promise<{ launched: boolean; checks: LaunchCheck[] }>
  stopProfile(id: string): Promise<void>
  focusProfile(id: string): Promise<void>
  getScore(id: string): Promise<ScoreBreakdown>
  startWarmup(id: string): Promise<void>
  cancelWarmup(id: string): Promise<void>
  applyFix(id: string, fix: FixAction): Promise<void>
  exportProfile(id: string, opts: { password: string; includeProxy: boolean }): Promise<{ path: string } | null>
  importProfile(opts: { password: string }): Promise<Profile | null>

  addProxy(input: ProxyInput): Promise<PublicProxy>
  updateProxy(id: string, input: ProxyInput): Promise<PublicProxy>
  deleteProxy(id: string): Promise<void>
  importProxies(text: string, defaults: ProxyDefaults): Promise<ImportProxiesResult>
  testProxy(id: string): Promise<ProxyTestResult>
  testProxyDraft(input: ProxyInput): Promise<ProxyTestResult>
  rotateProxyIp(id: string): Promise<ProxyTestResult>

  resolveSite(input: string): Promise<SiteResolution | null>

  createGroup(name: string): Promise<Group>
  updateGroup(id: string, patch: GroupPatch): Promise<Group>
  deleteGroup(id: string): Promise<void>
  updateSettings(patch: SettingsPatch): Promise<Settings>
  redetectChrome(): Promise<EngineInfo>
  chooseChromePath(): Promise<EngineInfo | null>
  openDataFolder(): Promise<void>
  openExternal(url: string): Promise<void>
  getDashboard(): Promise<DashboardData>
  showProfileMenu(id: string): Promise<void>

  listDocuments(id: string): Promise<ProfileDocument[]>
  addDocuments(id: string): Promise<ProfileDocument[]>
  openDocument(id: string, name: string): Promise<void>
  trashDocument(id: string, name: string): Promise<ProfileDocument[]>
  openDocumentsFolder(id: string): Promise<void>
  /** Ouvre une page https dans le Chrome du profil (lancé si besoin, jamais en cas de fuite). */
  openInProfile(id: string, url: string): Promise<void>
  addParcels(input: ParcelInput): Promise<number>
  deleteParcel(id: string): Promise<void>
  /** Test de la connexion directe (partage de connexion du téléphone) : IP mobile exigée. */
  testConnection(): Promise<ProxyTestResult>
  /** Fiche du profil dans une fenêtre à part, toujours au premier plan. */
  openSheetWindow(id: string): Promise<void>
  /** Ajoute une ou plusieurs adresses ; renvoie le nombre d'ajouts. */
  addMails(input: MailInput): Promise<number>
  updateMail(id: string, patch: MailPatch): Promise<void>
  deleteMail(id: string): Promise<void>
  /** `id` : mail de la liste, ou profil (mail de sa fiche). Domaine IONOS : fenêtre commune au domaine ; sinon profil relié, ou fenêtre à part. */
  openMail(id: string): Promise<void>
  /** Ajoute le domaine au compte Resend ; il reste à le valider (`checkResend`). Sans clé : celle d'un domaine déjà relié. */
  connectResend(domain: string, key?: string): Promise<void>
  /** Où en est la validation du domaine ; le connecte dès qu'elle est finie. `verify` : demander une vérification tout de suite. */
  checkResend(domain: string, verify?: boolean): Promise<DomainSetup>
  /** Envoie depuis une adresse du domaine (Resend seulement) et garde une copie. */
  sendMail(domain: string, draft: MailDraft): Promise<void>
  /** Boîte IONOS : vérifie la connexion IMAP puis garde le mot de passe chiffré. */
  connectMailbox(input: MailboxInput): Promise<void>
  /** Copie le mot de passe de la boîte IONOS, pour son webmail. Jamais envoyé à l'écran. */
  copyMailboxPassword(domain: string): Promise<void>
  disconnectMailbox(domain: string): Promise<void>
  setAutoPdf(domain: string, on: boolean): Promise<void>
  /** Derniers mails du domaine, ou d'une seule adresse ; sans les expéditeurs masqués. */
  listMessages(domain: string, address?: string): Promise<{ list: MailMessage[]; error?: string }>
  readMessage(domain: string, ref: MailRef): Promise<MailContent>
  /** Action groupée ; renvoie le nombre de mails traités, ou de PDF enregistrés. */
  mailAction(domain: string, action: MailAction, refs: MailRef[]): Promise<number>
  hideSender(address: string, hidden: boolean): Promise<void>
  /** Webmail IONOS du domaine, dans une fenêtre de l'app. */
  openWebmail(domain: string): Promise<void>
  /** Dossier des PDF reçus par les adresses sans profil. */
  openMailPdfFolder(): Promise<void>
}
