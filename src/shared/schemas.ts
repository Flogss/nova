import { z } from 'zod'
import { CARD_COLORS, COUNTRY_CODES, FIX_ACTIONS, PROXY_MODES, PROXY_PROTOCOLS, PROXY_TYPES } from './constants'

export const CountryCodeZ = z.enum(COUNTRY_CODES)
export const CardColorZ = z.enum(CARD_COLORS)
export const ProxyTypeZ = z.enum(PROXY_TYPES)
export const ProxyModeZ = z.enum(PROXY_MODES)
export const ProxyProtocolZ = z.enum(PROXY_PROTOCOLS)
export const ProxyHealthZ = z.enum(['untested', 'healthy', 'risky', 'dead'])
export const FixActionZ = z.enum(FIX_ACTIONS)
export const ProfileStatusZ = z.enum(['ready', 'running', 'generating', 'warming', 'error'])

const SizeZ = z.object({ width: z.number().int().positive(), height: z.number().int().positive() })

export const ProxyTestResultZ = z.object({
  at: z.string(),
  ok: z.boolean(),
  health: ProxyHealthZ,
  latencyMs: z.number().optional(),
  exitIp: z.string().optional(),
  country: z.string().optional(),
  countryName: z.string().optional(),
  city: z.string().optional(),
  timezone: z.string().optional(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  asn: z.string().optional(),
  isp: z.string().optional(),
  detectedType: ProxyTypeZ.optional(),
  flaggedAsProxy: z.boolean().optional(),
  /** Score de fraude IPQualityScore (0–100), si une clé est enregistrée. */
  fraudScore: z.number().optional(),
  blacklists: z.array(z.object({ zone: z.string(), listed: z.boolean().nullable() })),
  reasons: z.array(z.string()),
})

export const ProxyZ = z.object({
  id: z.string(),
  protocol: ProxyProtocolZ,
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  username: z.string().optional(),
  passwordEnc: z.string().optional(),
  type: ProxyTypeZ,
  mode: ProxyModeZ,
  rotationUrl: z.string().optional(),
  label: z.string().optional(),
  lastTest: ProxyTestResultZ.optional(),
  ipHistory: z.array(z.object({ ip: z.string(), at: z.string() })),
  createdAt: z.string(),
})

export const FingerprintZ = z.object({
  seed: z.number().int().min(0).max(0xffffffff),
  noise: z.boolean(),
  os: z.enum(['windows', 'macos', 'linux']),
  osLabel: z.string(),
  browserMajor: z.number().int(),
  window: SizeZ,
  screen: SizeZ,
})

export const LeakCheckZ = z.object({
  at: z.string(),
  exitIp: z.string().optional(),
  webrtcLeak: z.boolean().nullable(),
  timezoneSeen: z.string().optional(),
  languageSeen: z.string().optional(),
  webdriver: z.boolean().optional(),
})

/** Fiche du profil : champs libres, tous facultatifs. */
export const IdentityZ = z.object({
  lastName: z.string().optional(),
  firstName: z.string().optional(),
  /** AAAA-MM-JJ */
  birthDate: z.string().optional(),
  birthPlace: z.string().optional(),
  address: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
})

/** Connexion d'un profil : un proxy dédié, ou le partage de connexion d'un téléphone (absent = proxy). */
export const NetworkZ = z.enum(['proxy', 'tethering'])

export const ProfileZ = z.object({
  id: z.string(),
  name: z.string().min(1).max(40),
  initials: z.string(),
  color: CardColorZ,
  groupId: z.string().optional(),
  targetSite: z.string().optional(),
  presetId: z.string().optional(),
  proxyId: z.string().optional(),
  network: NetworkZ.optional(),
  country: CountryCodeZ,
  timezone: z.string(),
  locale: z.string(),
  languages: z.array(z.string()).min(1),
  geolocation: z.object({ latitude: z.number(), longitude: z.number(), accuracy: z.number() }).optional(),
  auto: z.boolean(),
  fingerprint: FingerprintZ,
  cookies: z.object({ target: z.number().int(), count: z.number().int(), generateOnCreate: z.boolean() }),
  warmup: z.object({
    enabled: z.boolean(),
    sessions: z.number().int(),
    lastAt: z.string().optional(),
    mode: z.enum(['accelerated', 'normal']).optional(),
    finishedAt: z.string().optional(),
  }),
  visitedDomains: z.array(z.string()),
  status: ProfileStatusZ,
  statusDetail: z.string().optional(),
  lastLeakCheck: LeakCheckZ.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastLaunchedAt: z.string().optional(),
  lastActivityAt: z.string().optional(),
  score: z.number().optional(),
  identity: IdentityZ.optional(),
  /** Dernier test de la connexion du téléphone (profils en partage de connexion). */
  tetherTest: ProxyTestResultZ.optional(),
})

export const GroupZ = z.object({ id: z.string(), name: z.string().min(1).max(40), color: CardColorZ, createdAt: z.string() })

export const SessionZ = z.object({
  id: z.string(),
  profileId: z.string(),
  kind: z.enum(['manual', 'warmup', 'generation']),
  startedAt: z.string(),
  endedAt: z.string().optional(),
})

export const ParcelZ = z.object({
  id: z.string(),
  carrier: z.enum(['dhl', 'ups']),
  number: z.string(),
  profileId: z.string().optional(),
  note: z.string().optional(),
  createdAt: z.string(),
})

/** Boîte mail de l'onglet Mail, reliée ou non à un profil. */
export const MailAccountZ = z.object({
  id: z.string(),
  email: z.string(),
  profileId: z.string().optional(),
  note: z.string().optional(),
  createdAt: z.string(),
})

/** Mails d'un domaine : par Resend (`domainId`), ou par une boîte IONOS lue en IMAP. Une entrée par domaine. */
export const MailboxZ = z.object({
  /** `*@domaine` : toutes les adresses du domaine. */
  user: z.string(),
  /** Clé Resend, ou mot de passe de la boîte IONOS. */
  passwordEnc: z.string(),
  /** Enregistre tout seul les PDF des nouveaux mails. */
  autoPdf: z.boolean(),
  /** Identifiant du domaine chez Resend. */
  domainId: z.string().optional(),
  /** Domaine pas encore validé par Resend. */
  pending: z.boolean().optional(),
  cursor: z.object({ uidValidity: z.string(), lastUid: z.number() }).optional(),
})

/** Mail passé par Resend, copié sur l'ordinateur (Resend ne garde que 30 jours). */
export const StoredMailZ = z.object({
  uid: z.number().int().positive(),
  /** Identifiant chez Resend. */
  id: z.string(),
  from: z.string(),
  fromName: z.string().optional(),
  to: z.array(z.string()),
  subject: z.string(),
  date: z.string(),
  seen: z.boolean(),
  pdf: z.boolean(),
  sent: z.boolean().optional(),
  /** Original (.eml) dans le dossier `mail`. Absent : reçu au-delà de la limite gratuite. */
  file: z.string().optional(),
  /** Mis à la corbeille ; l'entrée reste pour ne pas le recopier. */
  gone: z.boolean().optional(),
})

export const SettingsZ = z.object({
  chromePath: z.string().optional(),
  noiseDefault: z.boolean(),
  cookieTargetDefault: z.number().int().min(50).max(2000),
  warmup: z.object({
    enabled: z.boolean(),
    intervalHours: z.number().int().min(1).max(168),
    windowStart: z.number().int().min(0).max(23),
    windowEnd: z.number().int().min(1).max(24),
    maxParallel: z.number().int().min(1).max(4),
  }),
  ipIntel: z.object({ provider: z.enum(['ip-api', 'ipapi.is']), apiKey: z.string().optional(), fraudKey: z.string().optional() }),
  latencyWarnMs: z.number().int().min(50).max(5000),
  /** Domaine affiché en premier dans l'onglet Mail. */
  mailDomain: z.string().optional(),
})

export const DbFileZ = z.object({
  version: z.literal(1),
  profiles: z.array(ProfileZ),
  proxies: z.array(ProxyZ),
  groups: z.array(GroupZ),
  sessions: z.array(SessionZ),
  settings: SettingsZ,
  // Ajouté après la v1 : les bases plus anciennes n'ont pas ce champ.
  parcels: z.array(ParcelZ).default([]),
  mails: z.array(MailAccountZ).default([]),
  mailboxes: z.array(MailboxZ).default([]),
  hiddenSenders: z.array(z.string()).default([]),
  messages: z.array(StoredMailZ).default([]),
  /** Bruit d'empreinte coupé une fois pour les profils d'avant, où il était activé d'office (voir loadDb). */
  noiseOff: z.boolean().optional(),
})

// ---------- Entrées IPC (frontière de confiance renderer → main) ----------

const Name40 = z.string().trim().min(1).max(40)
const HttpUrl = z.string().trim().regex(/^https?:\/\/\S+$/, 'URL http(s) attendue')

export const NewProfileInputZ = z.object({
  name: Name40,
  targetSite: z.string().trim().max(253).optional(),
  proxyId: z.string().optional(),
  network: NetworkZ.optional(),
  groupId: z.string().optional(),
  cookies: z.object({ target: z.number().int().min(50).max(2000), generateOnCreate: z.boolean() }),
})

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)

/** Champ facultatif nettoyé ; vide = effacé. */
const Opt = (max: number, ok?: (s: string) => boolean, message?: string) =>
  z.string().trim().max(max).refine((s) => !s || !ok || ok(s), message).optional()

export const IdentityInputZ = z.object({
  lastName: Opt(60),
  firstName: Opt(60),
  birthDate: Opt(10, (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)), 'Date de naissance invalide'),
  birthPlace: Opt(120),
  address: Opt(300),
  email: Opt(254, isEmail, 'Adresse mail invalide'),
  phone: Opt(30, (s) => /^\+?[0-9 ().-]{6,}$/.test(s), 'Numéro de téléphone invalide'),
})

export const ProfilePatchZ = z.object({
  name: Name40.optional(),
  targetSite: z.string().trim().max(253).nullable().optional(),
  proxyId: z.string().nullable().optional(),
  network: NetworkZ.optional(),
  groupId: z.string().nullable().optional(),
  timezone: z.string().min(1).optional(),
  locale: z.string().min(2).optional(),
  auto: z.boolean().optional(),
  noise: z.boolean().optional(),
  warmupEnabled: z.boolean().optional(),
  identity: IdentityInputZ.optional(),
})

export const ProxyInputZ = z.object({
  protocol: ProxyProtocolZ,
  host: z.string().trim().min(1).max(255).regex(/^[A-Za-z0-9.\-:[\]]+$/, 'Hôte invalide'),
  port: z.number().int().min(1).max(65535),
  username: z.string().max(255).optional(),
  password: z.string().max(1024).optional(),
  type: ProxyTypeZ,
  mode: ProxyModeZ,
  rotationUrl: z.union([HttpUrl, z.literal('')]).optional(),
  label: z.string().trim().max(40).optional(),
})

export const ParcelInputZ = z.object({
  /** Un ou plusieurs numéros (lignes, espaces ou virgules). */
  numbers: z.string().max(5000),
  carrier: z.enum(['auto', 'dhl', 'ups']),
  profileId: z.string().optional(),
  note: z.string().trim().max(120).optional(),
})

export const DomainZ = z.string().trim().toLowerCase().max(253).regex(/^@?([a-z0-9-]+\.)+[a-z]{2,}$/, 'Domaine invalide').transform((d) => d.replace('@', ''))

export const MailInputZ = z.object({
  /** Une ou plusieurs adresses (lignes ou virgules) ; un nom sans « @ » prend `domain`. */
  emails: z.string().trim().min(1).max(20_000),
  domain: DomainZ.optional(),
  profileId: z.string().optional(),
  note: z.string().trim().max(120).optional(),
})

const Address = z.string().trim().toLowerCase().max(254).refine(isEmail, 'Adresse mail invalide')
export const MailboxInputZ = z.object({ user: Address, password: z.string().min(1).max(256) })
export const ResendKeyZ = z.string().trim().regex(/^re_[\w-]{8,200}$/, "Ce n'est pas une clé Resend complète : elle commence par « re_ »")
/** `profileId: null` délie l'adresse. */
export const MailPatchZ = z.object({ profileId: z.string().nullable().optional(), note: z.string().trim().max(120).optional() })
export const MailDomainZ = z.string().min(1).max(253)
export const MailAddressZ = Address
export const MailRefZ = z.object({ folder: z.string().min(1).max(200), uid: z.number().int().positive() })
export const MailRefsZ = z.array(MailRefZ).min(1).max(400)
export const MailActionZ = z.enum(['seen', 'trash', 'pdf'])
export const MailDraftZ = z.object({
  /** Le même pour un nouvel essai : le mail ne part qu'une fois. */
  id: z.uuid(),
  from: Address,
  to: z.array(Address).min(1, 'Indiquez un destinataire').max(10, '10 destinataires au plus'),
  subject: z.string().max(250, 'Objet trop long').transform((s) => s.replace(/\s+/g, ' ').trim()),
  text: z.string().trim().min(1, 'Le mail est vide').max(100_000, 'Mail trop long'),
  /** Mail auquel on répond. */
  reply: MailRefZ.optional(),
})

/** Nom d'un document de profil : un simple nom de fichier, jamais un chemin. */
export const DocNameZ = z.string().min(1).max(255).refine((n) => !/[\\/]/.test(n) && !n.startsWith('.'), 'Nom de document invalide')

export const ProxyDefaultsZ = z.object({ protocol: ProxyProtocolZ, type: ProxyTypeZ, mode: ProxyModeZ })
export const SettingsPatchZ = SettingsZ.partial().extend({ mailDomain: DomainZ.optional() })
export const GroupPatchZ = z.object({ name: Name40.optional(), color: CardColorZ.optional() })
export const ExportOptsZ = z.object({ password: z.string().min(8).max(256), includeProxy: z.boolean() })
export const ImportOptsZ = z.object({ password: z.string().min(1).max(256) })

// ---------- Fichier de transfert .feurprofile ----------

export const CookieZ = z.looseObject({
  name: z.string(),
  value: z.string(),
  domain: z.string(),
  path: z.string(),
  expires: z.number(),
  httpOnly: z.boolean(),
  secure: z.boolean(),
  sameSite: z.enum(['Strict', 'Lax', 'None']),
})

export const ManifestZ = z.object({
  format: z.literal('feur-profile'),
  version: z.literal(1),
  exportedAt: z.string(),
  app: z.string(),
  profile: ProfileZ.pick({
    name: true, color: true, targetSite: true, presetId: true, country: true, timezone: true, locale: true,
    languages: true, geolocation: true, auto: true, fingerprint: true, visitedDomains: true, createdAt: true, identity: true, network: true,
  }).extend({
    cookies: z.object({ target: z.number().int(), count: z.number().int() }),
    warmup: z.object({ sessions: z.number().int(), lastAt: z.string().optional() }),
  }),
  proxy: ProxyInputZ.extend({ rotationUrl: z.string().optional() }).optional(),
  cookies: z.array(CookieZ),
  /** Chemin relatif à `Default/` → contenu base64. */
  files: z.record(z.string(), z.string()),
  /** Documents du profil (base64). */
  documents: z.array(z.object({ name: DocNameZ, data: z.string() })).optional(),
})
