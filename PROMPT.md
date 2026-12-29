# PROMPT DE DÉVELOPPEMENT — « Feur AntiDetect »
## Navigateur antidétection multi-profils — reproduction fonctionnelle de la démo vidéo « N-AntiDetect »

> **Document maître.** C'est à la fois le cahier des charges, la spécification UI au pixel près et le plan d'exécution.
> Toute IA ou tout dev qui code l'application suit ce document à la lettre.
> En cas de doute : la vidéo de référence (storyboard §3) fait foi pour l'interface, les tests (§18) font foi pour le moteur.

---

## 0. Rôle et règles de travail

Tu es ingénieur·e senior Electron / TypeScript / Chromium. Tu livres une application desktop **macOS + Windows** complète qui **fonctionne réellement** (pas une maquette), en suivant les phases du §19.

Règles non négociables :

1. **Interface en français.** Les textes sont ceux du §20.1, au mot près (accents, majuscules, points médians `·`, points de suspension `…`).
2. **TypeScript strict** partout (`strict: true`). Aucun `any` non justifié. Validation **zod** à chaque frontière : IPC, fichiers importés, réponses d'API externes, `db.json`.
3. **Le plus simple qui marche.** Pas de dépendance pour quelques lignes, pas d'abstraction « pour plus tard ». Seules les dépendances du §4.2 sont autorisées.
4. Chaque phase se termine par `npm run typecheck` + `npm test` + sa *Definition of Done* (§19). On ne passe pas à la phase suivante tant que ce n'est pas vert.
5. **Rien ne sort de la machine**, sauf le trafic des profils (via leur proxy), les tests de proxy (services du §9) et les sites de réchauffement (§11). Pas de télémétrie, pas d'analytics, pas de police ni de CDN distants dans l'UI (Inter est embarquée).
6. **L'isolement entre profils (§8.1) est la promesse du produit** : ne jamais partager un dossier, un proxy ou une empreinte entre deux profils.
7. Gestion d'erreur : aucune exception ne remonte brute à l'UI. Tout handler IPC renvoie `{ ok: true, data } | { ok: false, error: { code, message } }`, avec un `message` en français lisible.

---

## 1. Vision produit

- **Nom de travail : Feur AntiDetect.** Tout est centralisé dans `src/shared/brand.ts` (`APP_NAME = "Feur AntiDetect"`, `APP_SHORT = "Feur"`, `APP_LETTER = "F"`, `TAGLINE`, `SIGNATURE`). On **ne reprend pas** la marque « N-AntiDetect » ni son logo exact (marque d'un tiers) : on garde le style (lettre en néon rouge), pas l'identité.
- Mot-symbole : « **Feur** » en rouge `--brand` + « AntiDetect » en blanc, gras.
- Accroche : « Le navigateur antidétection multi-profils. » — Signature : « Chaque profil est quelqu'un d'autre. »

### Les 8 piliers (description officielle → où c'est spécifié)

| Pilier | Ce que ça veut dire concrètement | Section |
|---|---|---|
| Génération de cookies réels | À la création, un robot visite de vrais sites populaires du pays du profil jusqu'à N cookies (300 par défaut). | §11 |
| Score de confiance | Note /100 en 6 critères calculés sur des mesures réelles. Chaque point manquant dit quoi corriger. | §12 |
| Réchauffement automatique | Sessions de navigation planifiées en arrière-plan pour faire vieillir le profil. | §11.4 |
| Profil par site (Amazon…) | On tape le site cible → pays, type de proxy, fuseau, langue et écran se règlent tout seuls. | §10 |
| Transfert de profils | Export/import chiffré d'un profil complet (empreinte, cookies, stockage, historique). | §14 |
| Zéro fuite | IP, DNS, WebRTC, fuseau et langue cohérents avec le proxy, vérifiés avant **et** après chaque lancement. | §8, §13 |
| Test de proxy avancé | Pays, type, vitesse et listes noires, en direct. | §9 |
| Tableau de bord | Profils, lancés, score moyen, cookies, sessions par jour, profils récents. | §15 |

---

## 2. Cadre d'usage et hors périmètre

Usages visés : gérer plusieurs comptes légitimes (agences, e-commerçants multi-boutiques, marketing), protéger sa vie privée, faire des tests QA géolocalisés, vérifier des publicités.

**Hors périmètre — ne pas implémenter, même en option :**
- résolution ou contournement de CAPTCHA ;
- création automatique de comptes, saisie automatique d'identifiants ;
- automatisation de paiements, gestion de cartes bancaires ;
- automatisation d'avis, de votes ou de likes ;
- extraction des mots de passe ou cookies du Chrome personnel de l'utilisateur.

---

## 3. Storyboard de référence (vidéo de 41,9 s, 848×464, 30 i/s)

Chaque scène correspond à un écran ou une interaction à reproduire.

| t (s) | Scène | Ce qu'on voit — à reproduire |
|---|---|---|
| 0,0–4,0 | Intro | Fond noir, halo rouge diffus. Un « N » en **contour néon rouge** s'allume en scintillant. Une fine ligne lumineuse horizontale passe sous le N. Le mot-symbole s'écrit lettre par lettre, puis le sous-titre apparaît mot par mot : « Le navigateur antidétection multi-profils. » → **Splash §7.11** |
| 4,0–6,5 | Arrivée de l'app | Fond photo de montagnes sombre. La fenêtre arrive en 3D (perspective → face). Vue **Profils** avec 6 cartes. |
| 6,5–9,5 | ① Nommez le profil | Clic sur « Nouveau profil » (onde au clic) → modale « Nouveau profil ». Saisie de « Amazon FR 01 ». |
| 9,5–12,5 | ② Indiquez le site cible | Saisie de « amazon.fr » → un **encadré vert** s'ouvre, « Réglé automatiquement pour amazon.fr », puis 3 lignes cochées une à une. |
| 12,5–16,0 | ③ Choisissez un proxy | Menu déroulant : 3 proxys avec drapeau → « Résidentiel · Paris ». Bloc « Test du proxy » : 4 tuiles validées une par une (Pays, Type, Vitesse, Listes noires), puis badge « Proxy sain ». |
| 16,0–17,8 | ④ Cookies à la création | Ligne « Générer des cookies » surlignée (bord ambre), compteur « 300 », interrupteur activé. Clic sur « Créer le profil ». |
| 17,8–22,0 | Profil prêt | La modale se ferme. Une nouvelle carte orange « Amazon FR 01 » apparaît. Pastille « Cookies 13/300 » → « 299/300 », l'anneau de score monte (52 → 96) en même temps, badge « ACCÉLÉRÉ ». À la fin, pastille « Prêt ». |
| 22,0–25,5 | Score de confiance | Clic sur l'anneau → panneau latéral. Jauge 0 → 96 (rouge « FAIBLE » → vert « EXCELLENT »), 6 barres qui se remplissent. |
| 25,5–28,5 | Vérification avant lancement | Clic sur « Lancer » → popover de 8 lignes. Chaque ligne passe du spinner à la coche verte, dans l'ordre. |
| 28,5–31,3 | Le navigateur s'ouvre | Fenêtre Chrome (onglet « Amazon.fr », adresse « amazon.fr »). Carte flottante « Contrôle de l'empreinte » en haut à droite : 5 lignes cochées une à une, puis bandeau vert « Aucune fuite détectée ». |
| 31,3–36,0 | Tableau de bord | Clic sur « Tableau de bord ». Les KPI comptent (48, 12, 91, 18 420), histogramme sur 7 jours (dernière barre rouge), liste « Profils récents ». |
| 36,0–38,5 | Des centaines de profils | Plan marketing (nuée de cartes en 3D) — **non requis** dans l'app. |
| 38,5–41,9 | Outro | N néon + « Chaque profil est quelqu'un d'autre. » → texte réutilisé dans « À propos ». |

Les sous-titres en bas de la vidéo (« Créer un profil, en temps réel. », « Nommez le profil »…) sont du **montage** : ils ne vont **pas** dans l'app. Seule exception : l'état vide de la vue Profils reprend « ça prend moins de 20 secondes ».

---

## 4. Architecture technique

### 4.1 Vue d'ensemble

```
┌──────────────── Electron (une seule app) ─────────────────┐
│ Renderer (React, UI pure) ◄── preload (pont typé) ──► Main (Node) │
│                                                     │            │
│   Store JSON · Testeur de proxy · Moteur (Patchright) · Robot ·   │
│   Planificateur · Score · Transfert · Statistiques               │
└──────────────────────────────────────────────┬───────────────────┘
                                               │ 1 contexte persistant par profil
                    ┌──────────────────────────▼─────────────────────┐
                    │ Google Chrome (installé)  --user-data-dir dédié │
                    │ proxy = relais local 127.0.0.1:port (proxy-chain)│
                    └──────────────────────────┬─────────────────────┘
                                               ▼  proxy amont (HTTP/HTTPS/SOCKS5 + identifiants)
```

- **Main (Node)** porte tout le métier. **Renderer (React)** ne fait que l'UI. **Preload** expose une API typée via `contextBridge`.
- **Moteur = Google Chrome installé** sur la machine, piloté par **Patchright**. Patchright est un fork de Playwright qui supprime les fuites d'automatisation (`Runtime.enable`, `Console.enable`, `navigator.webdriver`). On utilise **un contexte persistant par profil**, donc un `user-data-dir` dédié. Recommandation officielle de Patchright, appliquée telle quelle : `channel: "chrome"`, `headless: false`, `viewport: null`, ni `userAgent` ni en-têtes personnalisés.
- **Relais proxy local** : à chaque lancement, proxy-chain ouvre un relais `http://127.0.0.1:<port>` **sans authentification** vers le proxy amont (HTTP, HTTPS ou SOCKS5, avec identifiants). Chrome ne voit que ce relais. Cela gère l'authentification SOCKS5, que Chrome ne sait pas faire, et permet de couper toute résolution DNS locale.
- **Données** : un fichier `db.json` écrit de façon atomique, plus un dossier par profil. Les secrets sont chiffrés avec `safeStorage` d'Electron.
- **Pourquoi pas un Chromium patché maison ?** Il faudrait plusieurs heures de compilation et 100 Go à chaque version de Chrome. La V1 utilise le vrai Chrome (identité 100 % authentique), des émulations natives et un bruit d'empreinte minimal. Le §8.9 décrit le passage à un moteur patché (V2) sans réécrire l'app.

### 4.2 Stack et dépendances autorisées (dernières versions stables)

| Rôle | Paquets |
|---|---|
| Runtime main | `electron`, `patchright`, `proxy-chain`, `undici`, `zod` |
| UI | `react`, `react-dom`, `motion` (import depuis `motion/react`), `lucide-react`, `country-flag-icons`, `@fontsource-variable/inter`, `tailwindcss`, `@tailwindcss/vite` |
| Build / test | `electron-vite`, `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`, `electron-builder`, `@types/node`, `@types/react`, `@types/react-dom` |

**Interdits** : bibliothèque de routing, d'état global, de graphiques (l'histogramme est en CSS), axios, jQuery, moment.

`patchright`, `proxy-chain` et `undici` restent **externes** au bundle du main (non bundlés par Vite, chargés depuis `node_modules`).

### 4.3 Arborescence

```
/ (racine du dépôt)
├─ PROMPT.md                  ← ce document
├─ README.md
├─ package.json
├─ electron.vite.config.ts    ← main + preload + renderer
├─ vite.web.config.ts         ← renderer seul + API simulée (npm run dev:web)
├─ electron-builder.yml
├─ tsconfig.json / tsconfig.node.json / tsconfig.web.json
├─ resources/                 ← icon.png 1024×1024 (F néon), icon.icns/.ico générés
├─ src/
│  ├─ shared/                 ← code pur, importable par main ET renderer
│  │  ├─ brand.ts  types.ts  schemas.ts  countries.ts  presets.ts
│  │  ├─ score.ts  derive.ts (initiales, couleurs, libellés)  format.ts
│  ├─ main/
│  │  ├─ index.ts            ← cycle de vie, fenêtre, enregistrement IPC
│  │  ├─ ipc.ts              ← handlers + diffusion de l'état
│  │  ├─ store/  db.ts  secrets.ts
│  │  ├─ engine/ chrome.ts  prefs.ts  launcher.ts  checks.ts  noise.js  toast.ts  sessions.ts
│  │  ├─ proxy/  parse.ts  relay.ts  tester.ts  ipintel.ts  dnsbl.ts
│  │  ├─ robot/  sites.ts  consent.ts  robot.ts  scheduler.ts
│  │  ├─ transfer/ crypto.ts  export.ts  import.ts
│  │  └─ stats.ts
│  ├─ preload/index.ts
│  └─ renderer/
│     ├─ index.html
│     └─ src/
│        ├─ main.tsx  App.tsx  styles.css
│        ├─ api/ index.ts (window.api réel, sinon mock)  mock.ts  demo-data.ts
│        ├─ store.ts          ← store maison (useSyncExternalStore)
│        ├─ components/       ← TitleBar, Sidebar, ProfileCard, ScoreRing,
│        │                       StatusPill, Chip, Button, Input, Select, Toggle, Modal,
│        │                       SidePanel, Popover, Toasts, KpiCard, BarChart, Flag, Spinner…
│        ├─ features/         ← NewProfileModal, ScorePanel, LaunchCheckPopover,
│        │                       ProxyFormModal, ImportProxiesModal, ExportModal, ConfirmDialog
│        └─ views/            ← Splash, Dashboard, Profiles, Proxies, Groups, Settings, FingerprintToast
└─ tests/
   ├─ unit/…                  ← vitest, pur Node
   └─ engine/…                ← vitest, vrai Chrome + serveurs locaux (npm run test:engine)
```

### 4.4 Sécurité Electron

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`.
- CSP du renderer : `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'` (+ `ws://localhost:*` uniquement en dev).
- Fenêtre de l'app : `will-navigate` → `preventDefault`, `setWindowOpenHandler` → `deny`.
- Tous les handlers IPC valident leur entrée avec zod.
- Mots de passe de proxy : **jamais** en clair dans `db.json` (champ `passwordEnc` = base64 de `safeStorage.encryptString`) et **jamais** envoyés au renderer (qui reçoit seulement `hasPassword: true`).
- Les journaux (`logs/app.log`) ne contiennent jamais de mot de passe ni d'URL de proxy avec identifiants.

### 4.5 Fenêtre principale

- 1280×800 par défaut, minimum 1100×700. `backgroundColor: '#0B0E14'`, `show: false`, puis `show()` sur `ready-to-show`.
- **Windows** : `titleBarStyle: 'hidden'` + `titleBarOverlay: { color: '#0B0E14', symbolColor: '#8A909C', height: 36 }` → vrais boutons Windows (—, ☐, ✕) à droite, comme dans la vidéo.
- **macOS** : `titleBarStyle: 'hiddenInset'`, feux tricolores à gauche. La barre de titre maison décale son contenu de 78 px.
- Barre de titre maison : 36 px de haut, zone déplaçable (`-webkit-app-region: drag`). Mini-logo F (16 px) + « Feur AntiDetect » en 12 px, couleur `--text-3`.

---

## 5. Modèle de données (`src/shared/types.ts` + schémas zod dans `schemas.ts`)

```ts
export type CountryCode = 'FR'|'DE'|'GB'|'US'|'IT'|'ES'|'CA'|'CH'|'BE'|'NL'|'PT'|'PL'|'AT'|'IE'|'SE';
export type ProxyType = 'residential' | 'mobile' | 'isp' | 'datacenter';
export type ProxyMode = 'static' | 'rotating';            // UI : « fixe » | « rotatif »
export type ProxyProtocol = 'http' | 'https' | 'socks5';
export type ProxyHealth = 'untested' | 'healthy' | 'risky' | 'dead';
export type CardColor = 'blue'|'violet'|'green'|'amber'|'pink'|'cyan'|'orange'|'indigo'|'red'|'lime';
export type FixAction = 'testProxy' | 'changeProxy' | 'warmup' | 'alignSettings' | 'enableNoise' | 'regenerateFingerprint';

export interface ProxyTestResult {
  at: string;                      // ISO
  ok: boolean;                     // joignable
  health: ProxyHealth;
  latencyMs?: number;              // médiane de 3 mesures
  exitIp?: string;
  country?: string; countryName?: string; city?: string;
  timezone?: string;               // IANA, ex. "Europe/Paris"
  lat?: number; lon?: number;
  asn?: string; isp?: string;
  detectedType?: ProxyType;        // déduit du service d'IP (mobile / hébergeur)
  flaggedAsProxy?: boolean;        // réputation (champ « proxy » du service)
  blacklists: { zone: string; listed: boolean | null }[];  // null = non vérifiable
  reasons: string[];               // explications en français si risky/dead
}

export interface Proxy {
  id: string;                      // crypto.randomUUID()
  protocol: ProxyProtocol;
  host: string; port: number;
  username?: string;
  passwordEnc?: string;            // côté main uniquement
  type: ProxyType;                 // déclaré par l'utilisateur
  mode: ProxyMode;
  rotationUrl?: string;            // URL « changer d'IP » (proxys mobiles)
  label?: string;                  // ville affichée ; sinon ville détectée
  lastTest?: ProxyTestResult;
  ipHistory: { ip: string; at: string }[];   // 10 dernières IP de sortie
  createdAt: string;
}

export interface Fingerprint {
  seed: number;                    // uint32 aléatoire, UNIQUE parmi les profils
  noise: boolean;                  // bruit canvas/WebGL/audio actif
  os: 'windows' | 'macos' | 'linux';   // = OS réel de la machine (V1)
  osLabel: string;                 // « Windows 11 », « Windows 10 », « macOS », « Linux »
  browserMajor: number;            // version réelle de Chrome au dernier lancement
  window: { width: number; height: number };   // taille de la fenêtre du navigateur
  screen: { width: number; height: number };   // écran vu par les sites (V1 = écran réel)
}

export interface LeakCheck {
  at: string;
  exitIp?: string;
  webrtcLeak: boolean | null;      // null = non testé
  timezoneSeen?: string;
  languageSeen?: string;
  webdriver?: boolean;
}

export type ProfileStatus = 'ready' | 'running' | 'generating' | 'warming' | 'error';

export interface Profile {
  id: string;
  name: string;                    // 1–40 caractères
  initials: string;                // dérivé (§20.4)
  color: CardColor;
  groupId?: string;
  targetSite?: string;             // domaine normalisé, ex. "amazon.fr"
  presetId?: string;
  proxyId?: string;
  country: CountryCode;
  timezone: string;                // IANA
  locale: string;                  // BCP 47, ex. "fr-FR"
  languages: string[];             // ex. ["fr-FR","fr","en-US","en"]
  geolocation?: { latitude: number; longitude: number; accuracy: number };
  auto: boolean;                   // fuseau/langue/géoloc suivent le proxy automatiquement
  fingerprint: Fingerprint;
  cookies: { target: number; count: number; generateOnCreate: boolean };
  warmup: { enabled: boolean; sessions: number; lastAt?: string; mode?: 'accelerated' | 'normal'; finishedAt?: string };
  visitedDomains: string[];        // max 500, pour « Historique »
  status: ProfileStatus;
  statusDetail?: string;
  lastLeakCheck?: LeakCheck;
  createdAt: string; updatedAt: string; lastLaunchedAt?: string; lastActivityAt?: string;
  score?: number;                  // cache du dernier calcul (§12)
}

export interface Group { id: string; name: string; color: CardColor; createdAt: string }

export interface Session {
  id: string; profileId: string;
  kind: 'manual' | 'warmup' | 'generation';
  startedAt: string; endedAt?: string;
}

export interface Settings {
  chromePath?: string;             // vide = détection automatique
  noiseDefault: boolean;           // true
  cookieTargetDefault: number;     // 300
  warmup: { enabled: boolean; intervalHours: number; windowStart: number; windowEnd: number; maxParallel: number }; // true, 24, 9, 23, 2
  ipIntel: { provider: 'ip-api' | 'ipapi.is'; apiKey?: string };   // 'ip-api'
  latencyWarnMs: number;           // 400
}

export interface DbFile { version: 1; profiles: Profile[]; proxies: Proxy[]; groups: Group[]; sessions: Session[]; settings: Settings }

// --- Ce que le renderer reçoit ---
export type PublicProxy = Omit<Proxy, 'passwordEnc'> & { hasPassword: boolean; assignedProfileId?: string };
export interface EngineInfo { found: boolean; path?: string; version?: string; major?: number; osLabel: string }
export interface AppState {
  profiles: Profile[]; proxies: PublicProxy[]; groups: Group[]; settings: Settings;
  running: string[]; engine: EngineInfo;
}

export interface ScoreCriterion {
  key: 'fingerprint' | 'proxy' | 'ipStable' | 'history' | 'age' | 'consistency';
  label: string; points: number; max: number; hints: string[]; fix?: FixAction;
}
export interface ScoreBreakdown { total: number; level: 'FAIBLE' | 'MOYEN' | 'BON' | 'EXCELLENT'; criteria: ScoreCriterion[] }

export interface LaunchCheck {
  key: 'browser' | 'fingerprint' | 'proxy' | 'site' | 'timezone' | 'language' | 'webrtc' | 'dns';
  label: string; value: string;
  status: 'pending' | 'running' | 'ok' | 'fail';
  detail?: string; fix?: FixAction;
}
```

### 5.1 API IPC (preload → `window.api`)

```ts
interface Api {
  getState(): Promise<AppState>;
  onState(cb: (s: AppState) => void): () => void;          // état complet poussé (débounce 100 ms)
  onEvent(cb: (e: AppEvent) => void): () => void;          // événements en flux (ci-dessous)

  createProfile(input: NewProfileInput): Promise<Profile>;
  updateProfile(id: string, patch: ProfilePatch): Promise<Profile>;
  deleteProfile(id: string): Promise<void>;
  regenerateFingerprint(id: string): Promise<Profile>;
  launchProfile(id: string): Promise<{ launched: boolean; checks: LaunchCheck[] }>;
  stopProfile(id: string): Promise<void>;
  focusProfile(id: string): Promise<void>;
  getScore(id: string): Promise<ScoreBreakdown>;
  startWarmup(id: string): Promise<void>;
  cancelWarmup(id: string): Promise<void>;
  applyFix(id: string, fix: FixAction): Promise<void>;
  exportProfile(id: string, opts: { password: string; includeProxy: boolean }): Promise<{ path: string } | null>;
  importProfile(opts: { password: string }): Promise<Profile | null>;   // la boîte de dialogue est ouverte par le main

  addProxy(input: ProxyInput): Promise<PublicProxy>;
  updateProxy(id: string, patch: Partial<ProxyInput>): Promise<PublicProxy>;
  deleteProxy(id: string): Promise<void>;
  importProxies(text: string, defaults: ProxyDefaults): Promise<{ added: number; errors: { line: number; reason: string }[] }>;
  testProxy(id: string): Promise<ProxyTestResult>;
  rotateProxyIp(id: string): Promise<ProxyTestResult>;

  resolveSite(input: string): Promise<SiteResolution | null>;

  createGroup(name: string): Promise<Group>; updateGroup(id: string, patch: Partial<Group>): Promise<Group>; deleteGroup(id: string): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;
  redetectChrome(): Promise<EngineInfo>;
  chooseChromePath(): Promise<EngineInfo | null>;
  openDataFolder(): Promise<void>;
  getDashboard(): Promise<DashboardData>;
  showProfileMenu(id: string): Promise<void>;              // menu contextuel natif
}

type AppEvent =
  | { type: 'profile-progress'; id: string; mode: 'accelerated' | 'normal'; cookies: number; target: number; visits: number }
  | { type: 'launch-check'; id: string; check: LaunchCheck }
  | { type: 'proxy-test-step'; proxyId: string; step: 'latency' | 'geo' | 'type' | 'blacklists' | 'verdict'; status: 'running' | 'ok' | 'fail'; value?: string }
  | { type: 'toast'; level: 'success' | 'info' | 'error'; message: string }
  | { type: 'open-score'; id: string } | { type: 'open-edit'; id: string };
```

---

## 6. Design system

### 6.1 Couleurs (`:root` dans `styles.css`, utilisées via Tailwind `bg-[var(--…)]` ou `@theme`)

Valeurs relevées dans la vidéo.

| Jeton | Valeur | Usage |
|---|---|---|
| `--bg-0` | `#07090D` | splash, fond le plus sombre |
| `--bg-app` | `#0E121A` | fond de la zone de contenu (léger dégradé vers `#0B0E14` en bas) |
| `--bg-sidebar` | `#0A0C12` | barre latérale et barre de titre |
| `--bg-card` | `#16181E` | cartes, KPI, listes |
| `--bg-elevated` | `#1B1F27` | modale, panneau latéral, popover |
| `--bg-input` | `#121418` | champs |
| `--border` | `rgba(255,255,255,0.07)` | bordures fines |
| `--border-strong` | `rgba(255,255,255,0.12)` | survol |
| `--text-1` | `#F4F5F7` | texte principal |
| `--text-2` | `#A3A8B3` | texte secondaire |
| `--text-3` | `#6B717D` | méta, libellés |
| `--brand` | `#FF3B1F` | rouge-orangé de marque (boutons, actif, barre du jour) |
| `--brand-hover` | `#FF5236` | |
| `--brand-glow` | `rgba(255,59,31,0.45)` | halo des boutons de marque |
| `--success` | `#2DD45C` | coches, anneau « EXCELLENT », point « Lancé » |
| `--success-soft` | `rgba(45,212,92,0.12)` | fonds verts |
| `--success-border` | `rgba(45,212,92,0.30)` | |
| `--success-text` | `#7FE0A0` | texte sur fond vert |
| `--warning` | `#F5A524` | « ACCÉLÉRÉ », cookies, réchauffement |
| `--warning-soft` | `rgba(245,165,36,0.14)` | |
| `--danger` | `#FF4D4F` | erreurs |

### 6.2 Teintes des cartes de profil

Dégradé à 135° du clair vers le foncé, plus un reflet blanc à 8 % sur le haut. Les teintes sont attribuées **dans cet ordre, en boucle**, selon le rang de création (le 7ᵉ profil de la vidéo, « Amazon FR 01 », est bien orange).

| # | Nom | Début → Fin |
|---|---|---|
| 1 | blue | `#4F8BF0 → #2F62C4` |
| 2 | violet | `#8F63EA → #6A43C4` |
| 3 | green | `#37C46A → #1F9A50` |
| 4 | amber | `#F2B23A → #D9861A` |
| 5 | pink | `#E8579F → #B83A7B` |
| 6 | cyan | `#2BC0D8 → #1591AB` |
| 7 | orange | `#FF8A3D → #E5531A` |
| 8 | indigo | `#6E6CF0 → #4B48C6` |
| 9 | red | `#FF5A4E → #D23A2F` |
| 10 | lime | `#9BD645 → #6FAE22` |

### 6.3 Typographie

Police **Inter Variable** (paquet `@fontsource-variable/inter`, embarquée). `font-feature-settings: "cv11", "ss01"`, chiffres tabulaires (`tabular-nums`) pour tous les nombres.

| Élément | Taille / graisse |
|---|---|
| Surtitre (« Espace de travail », « Vue d'ensemble ») | 11 px / 500, `--text-3` |
| Titre de page | 28 px / 700, interlettrage −0,02 em |
| Nom de carte | 15 px / 650 |
| Méta de carte, libellés | 12 px / 400, `--text-3` |
| Puces (chips) | 11 px / 500 |
| Boutons | 13 px / 600 |
| KPI | 34 px / 700 |
| Score du panneau | 44 px / 800 |
| Mot-symbole (barre latérale) | 15 px / 700 |

### 6.4 Rayons, espacements, ombres

- Rayons : cartes 16 px, modale 18 px, panneau 18 px, popover 16 px, boutons 10 px, champs 10 px, puces 7 px, pastilles `9999px`.
- Grille de 4 px. Espacement des cartes : 14 px. Marges du contenu : 28 px.
- Ombre de carte : `inset 0 1px 0 rgba(255,255,255,0.04), 0 10px 30px rgba(0,0,0,0.35)`.
- Ombre de modale : `0 30px 80px rgba(0,0,0,0.6)`. Bouton de marque : `0 6px 20px var(--brand-glow)`.
- Fond de modale : `rgba(5,7,10,0.55)` + `backdrop-filter: blur(6px)`.

### 6.5 Icônes (lucide-react, trait 1,75)

Tableau de bord `BarChart3` · Profils `Users` · Proxys `Globe` · Groupes `Folder` · Réglages `Settings` · Recherche `Search` · Nouveau `Plus` · Lancer `Play` (plein) · Site cible `Target` · Encadré vert / aucune fuite `ShieldCheck` · Cookies `Cookie` · Score `Gauge` · Coche `Check` · Spinner `Loader2` · Déroulant `ChevronDown` · Test du proxy `Globe` · Échec `X` · Alerte `TriangleAlert`.

### 6.6 Animations (motion)

- Courbe par défaut `[0.22, 1, 0.36, 1]`. Ressort pour les réagencements : `{ type: 'spring', stiffness: 380, damping: 32 }`.
- `prefers-reduced-motion` : durées à 0, pas de splash, pas de comptage animé (valeur finale directe).
- Le détail par composant est dans le §7.

---

## 7. Écrans et composants

### 7.1 Coque (shell)

**Barre latérale (220 px, `--bg-sidebar`, bordure droite `--border`) :**
- En haut : logo (carré 28 px, rayon 8, fond `#2A0E0A`, « F » en contour néon rouge) + mot-symbole « **Feur** AntiDetect ».
- Navigation, éléments de 36 px de haut, rayon 10, icône 16 px + libellé 13 px / 500 :
  « Tableau de bord », « Profils », « Proxys », « Groupes », « Réglages ».
  - Actif : fond `rgba(255,255,255,0.06)`, icône `--brand`, texte blanc.
  - Inactif : texte `--text-2`, survol fond `rgba(255,255,255,0.03)`.
  - Compteur aligné à droite (11 px, `--text-3`) : Profils = nombre de profils, Proxys = nombre de proxys.
- En bas : rien. Usage personnel : ni licence ni limite de profils.

**Contenu :** fond `--bg-app`, défilement vertical, marges de 28 px, en-tête de page = surtitre + titre + actions à droite.

### 7.2 Vue Profils

- En-tête : surtitre « Espace de travail », titre « Profils ».
- À droite :
  - recherche (220×34, icône `Search`, texte d'aide « Rechercher un profil »), qui filtre en direct sur le nom, le site, le pays et le libellé du proxy ;
  - bouton de marque « + Nouveau profil » (34 px de haut).
- Si un filtre de groupe est actif : puce « Groupe : Amazon ✕ » sous le titre.
- **Grille** : `grid-template-columns: repeat(auto-fill, minmax(232px, 1fr))`, espacement 14 px, ordre de création (le nouveau profil arrive en dernier). `content-visibility: auto` sur chaque carte.
- **État vide** : petit F néon, « Aucun profil pour l'instant », « Créez votre premier profil : ça prend moins de 20 secondes. », bouton « Créer un profil ».

**Anatomie d'une carte** (≈ 232 × 205 px, fond `--bg-card`, rayon 16, bordure `--border`, ombre de carte) :

1. **Bandeau** de 64 px, dégradé de la teinte du profil :
   - à gauche, tuile d'initiales 28×28 (rayon 8, fond `rgba(255,255,255,0.22)`, texte 11 px / 700 blanc) ;
   - à droite, pastille d'état puis **anneau de score** (Ø 28, trait 2,5 px, piste `rgba(255,255,255,0.35)`, arc blanc proportionnel au score, nombre 10 px / 700 blanc au centre, curseur pointeur → ouvre le panneau Score).
2. **Corps** (marge interne 14 px) :
   - ligne 1 : nom (15 px / 650), et à droite le badge « ACCÉLÉRÉ » pendant une génération accélérée ;
   - ligne 2 : « Windows 11 · Chrome 150 » (= `osLabel · Chrome {browserMajor}`, 12 px, `--text-3`) ;
   - ligne 3 : puces « 🌐 FR » (icône `Globe` 10 px + code pays) et « 1920×1080 » (= `fingerprint.screen`). Puce : fond `rgba(255,255,255,0.05)`, rayon 7, 11 px, `--text-2`.
3. **Pied** (collé en bas) : à gauche le libellé du proxy « Résidentiel · Paris » (11 px, `--text-3` ; « Aucun proxy » s'il n'y en a pas) ; à droite le bouton « ▶ Lancer » (fond `#FFFFFF`, texte `#0B0E14`, 26 px de haut, rayon 8, 12 px / 600, icône `Play` pleine de 10 px).

**Pastille d'état** (18 px de haut, marge interne 0×8, fond `rgba(255,255,255,0.22)`, flou d'arrière-plan, 10 px / 600, blanc) :

| État | Rendu |
|---|---|
| `ready` | point blanc 6 px + « Prêt » |
| `running` | point `--success` + « Lancé » |
| `generating` | icône `Cookie` 10 px + « Cookies 13/300 » (compteur en direct) |
| `warming` | point `--warning` qui pulse + « Réchauffement… » |
| `error` | point `--danger` + « Erreur » (info-bulle = `statusDetail`) |

**Badge « ACCÉLÉRÉ »** : 9 px / 700, interlettrage 0,08 em, couleur `--warning`, bordure 1 px `rgba(245,165,36,0.5)`, fond `rgba(245,165,36,0.08)`, rayon 5, marge interne 2×6.

**Interactions :**
- clic sur l'anneau → panneau Score (§7.4) ;
- « Lancer » → popover de vérification (§7.5). Si le profil est déjà lancé → la fenêtre Chrome passe au premier plan (info-bulle « Déjà lancé — afficher la fenêtre »). Si une génération ou un réchauffement est en cours → le robot s'arrête (progression conservée), puis la vérification démarre ;
- double-clic sur le corps → « Modifier le profil » ;
- clic droit → **menu contextuel natif** : « Modifier », « Réchauffer maintenant », « Régénérer l'empreinte », « Déplacer vers le groupe ▸ » (liste + « Aucun groupe »), « Exporter (transfert)… », séparateur, « Arrêter » (si lancé), « Supprimer… ».

**Animations :**
- apparition d'une nouvelle carte : `{opacity:0, scale:0.92, y:8} → {1, 1, 0}` en 420 ms, avec un halo bref de la teinte ; les autres cartes se réagencent avec `layout` ;
- anneau : transition du `stroke-dashoffset` en 300 ms à chaque changement de score ;
- pastille Cookies : le nombre change sans saut de largeur (`tabular-nums`).

### 7.3 Modale « Nouveau profil » (et « Modifier le profil »)

- Largeur 440 px, centrée dans la zone de contenu, fond `--bg-elevated`, bordure `--border`, rayon 18, marge interne 18 px.
- Entrée : `{opacity:0, scale:0.96, y:8}` → 220 ms. Sortie : 160 ms.
- **En-tête** : tuile 26×26 (rayon 8, fond `rgba(255,59,31,0.15)`, icône `Plus` `--brand`) + titre « Nouveau profil » (17 px / 650).
- Libellés de champs : 11 px / 500, `--text-2`, 6 px au-dessus du champ. Champs de 40 px, fond `--bg-input`, bordure `--border`, rayon 10, texte 13 px. Focus : bordure 1,5 px `--brand` + halo `0 0 0 3px rgba(255,59,31,0.18)`.

**① « Nom du profil »** — texte d'aide « ex. Boutique FR 02 ». Focus automatique. Obligatoire, 1 à 40 caractères. Si le nom existe déjà : avertissement « Un profil porte déjà ce nom » (sans blocage).

**② « Site cible »** — icône `Target` dans le champ, texte d'aide « ex. amazon.fr, vinted.fr… ».
- Pendant la saisie (debounce 250 ms) : normalisation (§10.2) puis `resolveSite()`.
- Si c'est un domaine valide, l'**encadré vert** s'ouvre (hauteur animée, 220 ms) : fond `--success-soft`, bordure `--success-border`, rayon 10, marge interne 10×12.
  - En-tête : `ShieldCheck` + « Réglé automatiquement pour amazon.fr » (12 px / 600, `--success-text`).
  - Puis 3 lignes qui apparaissent une à une (décalage de 120 ms), `Check` vert + texte 12 px `--text-1` :
    1. « IP en France exigée » — préposition du §20.3 (« au Royaume-Uni », « aux États-Unis »…). Sans pays exigé (.com générique) : « IP du pays du proxy ».
    2. « Proxy dédié, jamais partagé »
    3. « Fuseau, langue, écran : automatiques »
- Champ vide ou invalide → l'encadré se referme.

**③ « Proxy »** — sélecteur maison, texte d'aide « Choisir un proxy… » + `ChevronDown`.
- La liste s'ouvre sous le champ (fond `--bg-elevated`, bordure, rayon 12). Hauteur visible max : 3 lignes de 36 px, puis défilement.
- Chaque ligne : drapeau 18×12 (rayon 2) + « Résidentiel · Paris » (13 px / 500) + à droite « FR · fixe » (11 px, `--text-3`).
- On ne liste **que les proxys libres** (dédiés : un proxy déjà attribué n'apparaît pas). Tri : pays exigé d'abord, puis nom du pays (collation fr), puis libellé. Un proxy dont le pays diffère du pays exigé affiche « pays ≠ FR » en ambre.
- Dernière ligne : « + Ajouter un proxy… » → modale d'ajout (§7.8). Après enregistrement, le proxy est sélectionné et testé.
- Aucun proxy libre : la liste affiche « Aucun proxy libre » + « + Ajouter un proxy… ».

**Bloc « Test du proxy »** — apparaît dès la sélection (hauteur animée). Fond `rgba(255,255,255,0.03)`, rayon 12, marge interne 10×12.
- En-tête : `Globe` + « Test du proxy » (12 px / 600) + `Loader2` qui tourne pendant le test.
- 4 tuiles (grille de 4 colonnes, espacement 6 px ; tuile : fond `rgba(255,255,255,0.04)`, rayon 8, marge interne 6×8). Chaque tuile apparaît **quand son étape réelle se termine** (événements `proxy-test-step`). Petite ligne `Check` vert 10 px + libellé 10 px `--text-3`, puis valeur 12 px / 650 :
  | Libellé | Exemple |
  |---|---|
  | « Pays » | « France · Paris » |
  | « Type » | « Résidentielle » |
  | « Vitesse » | « 84 ms » |
  | « Listes noires » | « 0 / 4 » |
- À la fin, badge à droite de l'en-tête :
  - « ✓ Proxy sain » (fond `--success-soft`, bordure `--success-border`, texte `--success-text`, 11 px / 600) ;
  - ou « ⚠ Proxy à risque » (ambre) ;
  - ou « ✕ Proxy injoignable » (rouge). Pour ces deux cas, les raisons s'affichent sous les tuiles (11 px).
- Le résultat **règle automatiquement** fuseau, langue et géolocalisation du futur profil (§10.3).

**④ Ligne « Générer des cookies »** — conteneur fond `rgba(255,255,255,0.03)`, rayon 12, marge interne 10×12, bordure 1 px transparente. Au survol ou au focus : bordure `rgba(245,165,36,0.6)` + halo ambre (le surlignage de la vidéo).
- À gauche : tuile 28×28 (rayon 8, fond `rgba(245,165,36,0.15)`, `Cookie` ambre) + « Générer des cookies » (13 px / 600) + « Visites réelles à la création » (11 px, `--text-3`).
- À droite :
  - champ numérique « 300 » (52×28, fond `--bg-input`, rayon 7, min 50, max 2000, pas de 50) ;
  - interrupteur 36×20 (actif = `--brand`, bouton blanc, ressort).

**Pied de la modale :**
- « Annuler » (bouton fantôme, fond `rgba(255,255,255,0.05)`, largeur 120) ;
- « + Créer le profil » (marque, prend le reste de la largeur, halo `--brand-glow`), désactivé tant que le nom est invalide.
- Entrée valide le formulaire, Échap ferme la modale.

**À la validation :** le main crée le profil (statut `generating` si les cookies sont activés, sinon `ready`), la modale se ferme, la carte apparaît, puis la génération accélérée démarre (§11.3).

**Mode « Modifier le profil »** : même modale, titre « Modifier le profil », bouton « Enregistrer », champs pré-remplis, avec un champ supplémentaire « Groupe » (sélecteur). La ligne cookies est masquée (on utilise « Réchauffer maintenant »). Si un filtre de groupe est actif à la création, le profil est créé dans ce groupe.

### 7.4 Panneau « Score de confiance »

- Panneau latéral ancré à droite de la zone de contenu : largeur 300, hauteur = contenu − 2 × 16 px, fond `--bg-elevated`, rayon 18. Entrée `{x:24, opacity:0}` → 260 ms.
- Fermeture : `X` en haut à droite, Échap ou clic à l'extérieur.
- **En-tête** : `Gauge` + « Score de confiance » (15 px / 650) ; sous-titre « Amazon FR 01 · ce qu'un site anti-fraude peut juger » (11 px, `--text-3`).
- **Grande jauge** :
  - Ø 170, trait 12, piste `rgba(255,255,255,0.06)`, arc coloré avec lueur (`drop-shadow(0 0 12px <couleur à 50 %>)`), petit espace en haut (départ à 12 h) ;
  - au centre, le nombre (44 px / 800, blanc) et le niveau (10 px / 700, interlettrage 0,14 em, couleur de l'arc) ;
  - animation de 0 au total en 1 200 ms (ease-out). La couleur est **interpolée en continu** sur la valeur courante : `hsl(1.4 × v, 80 %, 52 %)` (0 = rouge, 100 = vert). Le libellé change aux seuils (§12).
- **6 lignes de critères** :
  - libellé (12 px / 600) + « 35 / 35 » à droite (11 px, `--text-3`, tabulaire) ;
  - barre de 4 px (rayon 2, piste `rgba(255,255,255,0.06)`), verte si pleine, ambre si ≥ 50 %, rouge sinon ;
  - remplissage décalé de 110 ms après le départ de la jauge.
  - Une ligne incomplète est cliquable : elle déplie ses `hints` (11 px, `--text-2`) et un lien « Corriger » si une `fix` existe (→ `applyFix`).
- **Pied** : bouton de marque pleine largeur « ▶ Lancer » (désactivé si déjà lancé), qui ouvre la vérification avant lancement.

### 7.5 Popover « Vérification avant lancement »

- Largeur 330, ancré près de la carte cliquée (au-dessus de la grille, côté gauche de la carte, repositionné pour rester visible). Fond `--bg-elevated`, rayon 16, marge interne 16.
- Titre « Vérification avant lancement » (15 px / 650). Sous-titre « Amazon FR 01 · rien ne part tant que tout n'est pas vert » (11 px, `--text-3`).
- **8 lignes** de 30 px (séparateur `rgba(255,255,255,0.05)`) :
  - libellé 12 px / 600 blanc (colonne de 110 px) + valeur 12 px `--text-2` + pastille d'état à droite (cercle de 20 px) ;
  - pastille : en attente = cercle vide à 30 % ; en cours = `Loader2` ; ok = cercle `rgba(45,212,92,0.15)` + `Check` `--success` ; échec = cercle rouge + `X` ;
  - la valeur reste estompée (35 % d'opacité) tant que la ligne n'est pas validée (comme dans la vidéo).
- Les vérifications sont **réelles** et **séquentielles** (§13), avec au moins 180 ms d'affichage par ligne.
- Tout vert → le popover reste 500 ms puis se ferme, Chrome s'ouvre et la carte passe à « Lancé ».
- Un échec → ligne rouge + `detail` dessous + boutons « Corriger » (`applyFix`, puis relance de la vérification) et « Fermer ». **Pas** de « Lancer quand même ».

### 7.6 Toast « Contrôle de l'empreinte » (fenêtre native séparée, jamais dans la page)

- C'est une `BrowserWindow` Electron sans cadre, transparente, `alwaysOnTop: 'floating'`, `skipTaskbar`, `focusable: false`, 300×236.
- Position : en haut à droite de la fenêtre Chrome (`x = chromeX + chromeW − 300 − 24`, `y = chromeY + 96`).
- Elle charge le renderer avec `?view=toast&profile=<id>` : on réutilise le même bundle, pas de deuxième point d'entrée.
- **Pourquoi pas dans la page ?** Tout ce qu'on injecte dans le DOM d'un site est détectable par ce site.
- Contenu : carte fond `#151922`, rayon 14, ombre.
  - En-tête : logo F 18 px + « Contrôle de l'empreinte » (13 px / 650).
  - 5 lignes (11 px ; libellé `--text-3`, valeur blanche 600, `Check` vert à droite), cochées au fur et à mesure des contrôles réels (§8.7) :

    | Libellé | Valeur |
    |---|---|
    | « Adresse IP » | « France · Paris » |
    | « Fuseau » | « Europe/Paris » |
    | « Langue » | « fr-FR » |
    | « WebRTC » | « protégé » |
    | « Empreinte » | « unique » |

  - Bandeau final :
    - vert pleine largeur (fond `--success-soft`, bordure `--success-border`, rayon 10) : `ShieldCheck` + « Aucune fuite détectée » (12 px / 650, `--success-text`) ;
    - ou rouge : « Fuite détectée : WebRTC » (ou la ligne fautive) + bouton « Fermer le profil ».
- Masquage automatique 6 s après un succès (fondu de 300 ms). En cas d'échec, le toast reste. Un clic le masque.

### 7.7 Tableau de bord

- Surtitre « Vue d'ensemble », titre « Tableau de bord ».
- **4 cartes KPI** (grille de 4, espacement 12, hauteur 84, rayon 14, fond `--bg-card`, marge interne 14) :
  - en haut, icône 14 px `--text-3` + libellé 11 px ; en bas, le nombre (34 px / 700, tabulaire) ;
  - comptage animé de 0 à la valeur en 900 ms au montage.
  - KPI : « Profils » (`Users`), « Lancés » (`Play`), « Score moyen » (`Gauge`), « Cookies » (`Cookie`). Format fr-FR (« 18 420 » avec espace insécable fine).
- **Deux colonnes** (1,65 fr / 1 fr, espacement 12) :
  - **« Sessions par jour »** (`BarChart3` + titre 13 px / 600 ; à droite « 7 derniers jours », 11 px `--text-3`) :
    - zone de ≈ 260 px avec 7 barres CSS (70 % de la colonne, rayon 3 en haut) ;
    - couleur `#E9EAEE`, **sauf la barre d'aujourd'hui** en `--brand` avec halo ;
    - libellés « lun » … « dim » (11 px, `--text-3`) pour les 7 derniers jours, aujourd'hui en dernier ;
    - montée depuis 0, décalage de 60 ms ;
    - info-bulle au survol : « jeu. 12 déc. · 34 sessions ».
  - **« Profils récents »** (`Users` ; à droite « score », 11 px `--text-3`), 8 lignes de 44 px max :
    - tuile 26×26 (rayon 7, dégradé du profil, initiales) ;
    - nom (12 px / 600) + état (10 px `--text-3` : « Cookies prêts » si la génération s'est terminée il y a moins de 24 h, sinon « Lancé » / « Prêt » / « Réchauffement… » / « Cookies 120/300 » / « Erreur ») ;
    - score à droite (13 px / 700) coloré par niveau ;
    - apparition décalée de 50 ms ;
    - clic → vue Profils + panneau Score de ce profil.

### 7.8 Vue Proxys (absente de la vidéo — même langage visuel)

- Surtitre « Espace de travail », titre « Proxys ».
- Actions : recherche « Rechercher un proxy », « Importer » (`Upload`), « Tout tester » (`RefreshCw`), bouton de marque « + Ajouter un proxy ».
- **Liste** dans une carte, lignes de 52 px :

  | Colonne | Contenu |
  |---|---|
  | Proxy | drapeau + « Résidentiel · Paris » ; dessous « FR · fixe · SOCKS5 · 51.15.12.34:1080 » (jamais d'identifiants) |
  | Statut | pastille « Sain » / « À risque » / « Injoignable » / « Non testé » |
  | Vitesse | « 84 ms » |
  | Listes noires | « 0 / 4 » |
  | IP de sortie | IP de sortie |
  | Profil | puce du profil attribué ou « Libre » |
  | Actions | `RefreshCw` Tester, `Pencil` Modifier, `Trash2` Supprimer |

- Clic sur une ligne → détail déplié : dernier test complet (ASN, FAI, fuseau, raisons), 10 dernières IP, bouton « Changer d'IP » si `rotationUrl`.
- Un test en cours affiche les 4 tuiles en direct dans la ligne.
- **Modale « Ajouter un proxy » / « Modifier le proxy »** :
  - Protocole (segmenté HTTP | HTTPS | SOCKS5), Hôte, Port, Utilisateur, Mot de passe (avec œil) ;
  - Type (segmenté Résidentiel | Mobile | ISP | Datacenter), Mode (segmenté Fixe | Rotatif) ;
  - Ville / libellé (facultatif, rempli après test), URL de rotation (visible si Rotatif) ;
  - boutons « Annuler », « Tester » (teste sans enregistrer) et « Enregistrer ».
- **Modale « Importer des proxys »** :
  - zone de texte, un proxy par ligne. Formats acceptés : `hôte:port`, `hôte:port:utilisateur:motdepasse`, `utilisateur:motdepasse@hôte:port`, `socks5://utilisateur:motdepasse@hôte:port`, `http://…`, `https://…` ;
  - valeurs par défaut (protocole, type, mode) quand la ligne ne les précise pas ;
  - aperçu en direct : « 14 proxys détectés · 1 ligne invalide (ligne 7) » ;
  - bouton « Importer et tester ».
- Suppression → confirmation « Supprimer ce proxy ? Le profil « X » n'aura plus de proxy. »

### 7.9 Vue Groupes

- Surtitre « Espace de travail », titre « Groupes », bouton « + Nouveau groupe ».
- Grille de cartes de 96 px :
  - liseré gauche de 4 px dans la teinte du groupe, nom, « 12 profils », pile des 5 premiers avatars ;
  - au survol : « Renommer », « Supprimer » (les profils deviennent sans groupe).
- Clic sur une carte → vue Profils filtrée, avec la puce « Groupe : X ✕ ».

### 7.10 Vue Réglages

Surtitre « Espace de travail », titre « Réglages ». Sections en cartes ; chaque ligne = libellé + description 11 px + contrôle.

| Section | Contenu |
|---|---|
| **Navigateur** | « Google Chrome détecté » → « Chrome 159 · /Applications/Google Chrome.app » + bouton « Re-détecter » ; « Chemin personnalisé » + « Parcourir… » (§8.9). Introuvable : alerte rouge + lien « Télécharger Chrome » (ouvre `https://www.google.com/chrome/` dans le navigateur système). |
| **Empreinte** | « Bruit d'empreinte (canvas, WebGL, audio) » — interrupteur, activé par défaut — « Rend chaque profil unique sur cette machine. » |
| **Cookies** | « Cookies générés à la création » (champ numérique, 300). |
| **Réchauffement automatique** | interrupteur ; « Fréquence » (toutes les 12 h / 24 h / 48 h) ; « Plage horaire » (9 h – 23 h, heure locale du profil) ; « Profils en parallèle » (1 à 4) ; note « L'application doit rester ouverte. » |
| **Test de proxy** | « Service de géolocalisation IP » (ip-api.com — gratuit, usage non commercial / ipapi.is) ; « Clé API » (facultative pour ip-api.com, indispensable pour ipapi.is) ; « Seuil de latence » (400 ms). |
| **Données** | « Dossier des données » (chemin) + « Ouvrir ». |
| **À propos** | version, accroche, signature « Chaque profil est quelqu'un d'autre. » |

### 7.11 Splash (intro de la vidéo)

Au démarrage, plein écran de l'app, fond `--bg-0`, **1,8 s au total** :
1. Halo radial `rgba(255,59,31,0.18)` → transparent derrière la lettre.
2. « F » en SVG (contour seul, trait `--brand` de 3 px, `drop-shadow(0 0 6px #FF3B1F) drop-shadow(0 0 22px rgba(255,59,31,0.6))`). Allumage néon : opacité `[0, 1, 0.3, 1, 0.6, 1]` sur 600 ms.
3. Ligne lumineuse sous le F : 1 px, dégradé transparent → `rgba(255,90,60,0.6)` → transparent, largeur 0 → 420 px.
4. Mot-symbole « **Feur** AntiDetect » lettre par lettre (40 ms par lettre, entrée floue → nette).
5. Accroche « Le navigateur antidétection multi-profils. » mot par mot (80 ms de décalage).
6. Fondu enchaîné vers l'app.

Un clic ou une touche passe le splash. Désactivé avec `prefers-reduced-motion`.

### 7.12 Retours et confirmations

- **Toasts in-app** en pile en bas à droite (320 px, 4 s) : succès, info, erreur. Exemples : « Profil exporté », « Proxy injoignable : délai dépassé ».
- **Dialogues de confirmation** (modale maison) pour les actions destructrices. Ex. : « Supprimer « X » ? Son dossier, ses cookies et son historique seront supprimés définitivement. » → « Annuler » / « Supprimer » (rouge).

### 7.13 Mode démo web (`npm run dev:web`)

- Le renderer tourne seul dans un navigateur avec `api/mock.ts`, qui implémente **exactement** l'interface `Api` en mémoire, avec des délais simulés. `api/index.ts` choisit `window.api` s'il existe, sinon le mock.
- Données initiales = celles de la vidéo (§20.2).
- Le mock rejoue fidèlement la démo :
  - test de proxy : « France · Paris », « Résidentielle », « 84 ms », « 0 / 4 », « Proxy sain », une étape toutes les 350 ms ;
  - génération de cookies : de 0 à 300 en ≈ 6,5 s ;
  - score final : 35 / 19 / 10 / 15 / 7 / 10 = **96**, calculé par le **vrai** `computeScore`. Pour y arriver, le mock donne au profil créé `createdAt = maintenant − 4 j` et `warmup.sessions = 3`.
- Le mock sert à la vérification visuelle et aux captures. Il n'est **jamais** inclus dans le build Electron.

---

## 8. Moteur navigateur (`src/main/engine/`)

### 8.1 Isolement — règles d'or
- 1 profil = 1 dossier `<userData>/profiles/<id>/chrome`, utilisé comme `user-data-dir` et jamais partagé.
- 1 profil = 1 proxy **dédié**. Un proxy attribué n'est proposable à aucun autre profil. Pas de lancement sans proxy.
- Un profil ne peut pas être lancé deux fois : verrou en mémoire, plus détection du `SingletonLock` de Chrome.
- Les Chrome des profils sont totalement indépendants du Chrome personnel de l'utilisateur.

### 8.2 Détection de Chrome (`chrome.ts`)
- Ordre de recherche : `settings.chromePath`, puis les chemins standards.
  - macOS : `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, `~/Applications/…`.
  - Windows : `%ProgramFiles%`, `%ProgramFiles(x86)%`, `%LocalAppData%` + `\Google\Chrome\Application\chrome.exe`.
  - Linux : `google-chrome`, `google-chrome-stable`.
- Version :
  - macOS : `CFBundleShortVersionString` de `Info.plist` (`plutil -extract CFBundleShortVersionString raw …`) ;
  - Windows : nom du dossier de version voisin de `chrome.exe` (`^\d+\.\d+\.\d+\.\d+$`) ;
  - Linux : `--version`.
- `osLabel` :
  - macOS → « macOS » ;
  - Windows → « Windows 11 » si le build de `os.release()` est ≥ 22000, sinon « Windows 10 » ;
  - Linux → « Linux ».
- Les cartes affichent `osLabel · Chrome {major}`. On n'invente **jamais** une version : c'est celle du Chrome réel, sinon tout le JavaScript serait incohérent.
- Le vrai Google Chrome est obligatoire, pas Chromium : Chromium n'a pas les codecs propriétaires (H.264/AAC), un signal de détection connu.

### 8.3 Préparation du dossier profil (`prefs.ts`) — avant chaque lancement, Chrome fermé

Fusionner dans `chrome/Default/Preferences` (créer si absent ; ne jamais écraser les autres clés) :

```json
{
  "intl": { "accept_languages": "fr-FR,fr,en-US,en" },
  "webrtc": { "ip_handling_policy": "disable_non_proxied_udp", "multiple_routes_enabled": false, "nonproxied_udp_enabled": false },
  "profile": { "name": "Amazon FR 01", "exit_type": "Normal", "exited_cleanly": true },
  "browser": { "check_default_browser": false },
  "session": { "restore_on_startup": 1 }
}
```

- `exit_type: Normal` évite la bulle « Restaurer les pages ? » après un arrêt forcé. `restore_on_startup: 1` rouvre les onglets précédents, comme un vrai utilisateur.
- Vérifier après un premier lancement que Chrome a gardé ces clés (relire le fichier) ; corriger le nom de clé si besoin.

### 8.4 Relais proxy local (`relay.ts`)
- `anonymizeProxy({ url: upstreamUrl, port: 0 })` (proxy-chain) → `http://127.0.0.1:<port>`.
- `upstreamUrl = ${scheme}://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${port}`.
- En SOCKS5, utiliser le schéma qui garantit la **résolution DNS par le proxy** (`socks5h://` si proxy-chain l'accepte ; sinon vérifier par test que `socks5://` envoie bien le nom d'hôte).
- Fermeture : `closeAnonymizedProxy(url, true)` à la fin de la session.
- Un relais par profil lancé. Les tests de proxy ouvrent des relais éphémères.

### 8.5 Lancement (`launcher.ts`)

```ts
import { chromium } from 'patchright';

const ctx = await chromium.launchPersistentContext(userDataDir, {
  executablePath: engine.path,              // Chrome réel détecté
  headless: false,
  viewport: null,                           // vraie fenêtre, pas d'émulation de viewport
  proxy: { server: relayUrl },              // relais local sans authentification
  timezoneId: profile.timezone,             // émulation native (CDP Emulation.setTimezoneOverride)
  geolocation: profile.geolocation,         // permission NON accordée d'office
  acceptDownloads: true,                    // false pour le robot
  env: { ...process.env, TZ: profile.timezone },
  args: [
    `--window-size=${w},${h}`, `--window-position=${x},${y}`,
    `--lang=${profile.locale}`, `--accept-lang=${profile.languages.join(',')}`,
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost',
  ],
});
```

**Interdits** : `userAgent`, `extraHTTPHeaders`, `deviceScaleFactor`, `screen`, `viewport`, `isMobile` (recommandation Patchright).

**Langue.** Par défaut, on **n'utilise pas** l'option `locale` de Playwright. La langue vient des préférences, de `--lang` et de `--accept-lang`.
- Si un test montre que `Intl.DateTimeFormat().resolvedOptions().locale` ne correspond pas (macOS ignore `--lang`), appliquer `Emulation.setLocaleOverride({ locale })` via `ctx.newCDPSession(page)` sur chaque page, y compris les futures (`ctx.on('page')`).
- Condition : le test du §18 doit prouver que `navigator.userAgentData.brands` reste rempli et que l'en-tête `Sec-CH-UA` est toujours envoyé.

**Fenêtre.** Taille = `fingerprint.window`, limitée à la zone utile de l'écran. Placement en cascade (+32/+32 à partir de 80,60).

**Bruit.** `ctx.addInitScript({ content: noiseScript(seed) })` si `fingerprint.noise` (§8.6). Un test prouve qu'il s'exécute dans le **monde principal**, avant les scripts de la page, iframes comprises.

**Premier onglet.** Si Chrome a restauré des onglets, on les garde. Sinon : `https://www.<targetSite>/` (le `startUrl` du préréglage), ou un nouvel onglet s'il n'y a pas de site.

**Suivi pendant la session :**
- `framenavigated` sur la frame principale de chaque page, y compris les futures → ajouter le domaine enregistrable (eTLD+1 simplifié : 2 derniers labels, 3 pour `co.uk`, `com.au`, `co.jp`, `com.br`…) à `visitedDomains` (sans doublons, max 500). Mettre à jour `lastActivityAt`.
- Toutes les 60 s : `ctx.cookies()` → `cookies.count`.
- `ctx.on('close')` : fermer le relais, clôturer la session, statut `ready`, sauvegarde.
- Arrêt depuis l'app : `ctx.close()`.
- Premier plan : CDP `Browser.getWindowForTarget` + `Browser.setWindowBounds({ windowState: 'normal' })`, puis `page.bringToFront()`.
- Crash (sortie anormale) : statut `error` (« Le navigateur s'est fermé de façon inattendue »), remis à `ready` au lancement suivant.
- À la fermeture de l'app : fermer tous les contextes (5 s max), puis les relais.

### 8.6 Bruit d'empreinte (`noise.js`, ≈ 150 lignes, JS pur, sans dépendance)

- PRNG `mulberry32(seed)`. Même graine → mêmes sorties (empreinte stable d'une session à l'autre) ; graines différentes → hash différents.
- **Canvas 2D** : envelopper `HTMLCanvasElement.prototype.toDataURL`, `toBlob`, `CanvasRenderingContext2D.prototype.getImageData` et `OffscreenCanvas.prototype.convertToBlob`.
  - À la lecture, on travaille sur une **copie** des pixels, sans jamais toucher au canevas visible.
  - On choisit `min(10, pixels/50)` positions avec le PRNG (graine ⊕ hash(largeur, hauteur)) et on modifie de ±1 le bit faible d'un canal.
  - Les canevas de moins de 16×16 px sont ignorés (tests d'emoji ou de fonctionnalités).
- **WebGL / WebGL2** : envelopper `readPixels`, même méthode sur le tampon de sortie. **Ne pas** modifier `getParameter` : fabricant et renderer restent réels, cohérents avec la machine.
- **Audio** : envelopper `AudioBuffer.prototype.getChannelData`, `copyFromChannel` et `AnalyserNode.prototype.getFloatFrequencyData`. Bruit déterministe d'amplitude 1e-7 sur ≈ 0,1 % des échantillons, dans une copie mise en cache (deux appels renvoient la même chose).
- **Discrétion** :
  - chaque enveloppe garde `name`, `length` et ses descripteurs ;
  - `Function.prototype.toString` est enveloppé par un `Proxy` pour que les fonctions remplacées (et `toString` lui-même) renvoient `function X() { [native code] }` ;
  - aucune variable globale, aucun `Symbol` visible, aucun `console` ; le tout dans une IIFE `'use strict'`.
- **Non couvert en V1** (limite documentée) : workers / OffscreenCanvas en worker, polices, écran, `hardwareConcurrency`, `deviceMemory`. Ces valeurs restent réelles, donc cohérentes avec la machine.
- Si `noise === false` : pas d'injection ; la vérification « Empreinte » affiche « réelle (partagée) » et le score est pénalisé (§12).

### 8.7 Contrôles après lancement (toast §7.6 + `lastLeakCheck`)

Exécutés sur le premier onglet dans le **monde isolé** de Patchright (`page.evaluate`), donc invisibles pour la page :

1. **Adresse IP** : IP de sortie via le relais (test de proxy mis en cache s'il a moins de 10 min, sinon appel au service d'IP via le relais) → « France · Paris ».
2. **Fuseau** : `Intl.DateTimeFormat().resolvedOptions().timeZone === profile.timezone`.
3. **Langue** : `navigator.language === profile.locale`.
4. **WebRTC** : `new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })` + canal de données + offre, puis collecte des candidats pendant 2,5 s. Fuite = un candidat porte une IP publique différente de l'IP de sortie (les candidats `host` sont en mDNS `.local`) → sinon « protégé ».
5. **Empreinte** : graine unique et bruit actif → « unique ».
6. **Automatisation** (non affiché) : `navigator.webdriver === false`, sinon bandeau rouge « Trace d'automatisation détectée ».

Les résultats sont enregistrés dans `profile.lastLeakCheck` et alimentent le score.

### 8.8 Sessions
Une `Session` est créée à chaque lancement manuel et à chaque passage du robot (`generation` / `warmup`), puis clôturée à la fermeture. On garde 120 jours.

### 8.9 Évolution du moteur (V2 — texte seulement, ne pas coder maintenant)
- Le champ « Chemin personnalisé » accepte n'importe quel build compatible Chromium.
- Un Chromium patché qui lit son empreinte depuis des options de ligne de commande sera branché dans une seule fonction `engineArgs(profile)` de `launcher.ts`. Cela permettra d'émuler écran, polices, workers et autres OS **sans mensonge JavaScript**.
- Alternative : Camoufox (Firefox patché, open source), si l'identité Firefox est acceptable.

---

## 9. Test de proxy avancé (`src/main/proxy/tester.ts`)

Chaque étape émet `proxy-test-step` et a un délai de 8 s max ; 20 s max au total.

1. **Relais** : relais éphémère proxy-chain. Échec → `dead` « Proxy injoignable ».
2. **Vitesse** : 3 × `GET https://www.gstatic.com/generate_204` via le relais (undici `ProxyAgent`) → médiane en ms (« 84 ms »). Les 3 échouent → `dead`.
3. **Pays** : service d'IP appelé via le relais, réponse validée par zod.
   - **ip-api** (par défaut) : `http://ip-api.com/json/?fields=status,message,country,countryCode,city,lat,lon,timezone,isp,org,as,mobile,proxy,hosting,query`. Gratuit, HTTP seulement, 45 requêtes/min, usage non commercial. Avec une clé : `https://pro.ip-api.com/json/?key=…&fields=…`.
   - **ipapi.is** : `https://api.ipapi.is/`. Mapper IP, pays, ville, fuseau, coordonnées, ASN et indicateurs mobile / datacenter / proxy. **Vérifier les noms de champs par un appel réel** avant d'écrire le schéma zod. Sans clé, l’API répond en format anonyme réduit (12 champs, ni code pays ni drapeaux mobile / datacenter) : dans ce cas, passer par ip-api.
   - Affichage : « France · Paris » (nom du pays en français, §20.3, + ville).
4. **Type** :
   - `mobile` → « Mobile » ; `hosting` → « Datacenter » ; sinon « ISP » si c'est le type déclaré ; sinon « Résidentielle » (féminin dans la tuile, masculin ailleurs).
   - Type déclaré ≠ type détecté → raison : « Annoncé résidentiel mais détecté datacenter ».
5. **Listes noires** : DNSBL sur l'IPv4 de sortie avec `dns.promises`. Zones : `zen.spamhaus.org`, `bl.spamcop.net`, `dnsbl.dronebl.org`, `dnsbl-1.uceprotect.net`.
   - Requête : octets inversés + `.` + zone.
   - `ENOTFOUND` / `NXDOMAIN` → non listé. Réponse `127.0.0.x` → listé.
   - Spamhaus renvoie `127.255.255.x` quand il refuse les résolveurs publics → `null` (« non vérifiable », compté comme propre, signalé dans le détail).
   - IPv6 → « — ».
   - Affichage « listées / vérifiées » (« 0 / 4 »).
6. **Verdict** :
   - `dead` si injoignable ;
   - `risky` si au moins une liste noire, une latence > `latencyWarnMs`, un datacenter alors que le préréglage exige résidentiel/mobile/ISP, ou un pays ≠ pays exigé ;
   - sinon `healthy` (« Proxy sain »).
7. **Enregistrement** : `lastTest` + ajout de l'IP de sortie à `ipHistory` (sans doublons consécutifs), puis fermeture du relais.

- **Proxy rotatif** : « Changer d'IP » appelle `rotationUrl` (en direct, sans le proxy), puis relance le test.
- **Cache** : un test de moins de 10 min est réutilisé par la vérification avant lancement.

---

## 10. Profil par site (`src/shared/presets.ts`)

### 10.1 Préréglages

```ts
interface SitePreset {
  id: string; label: string;
  domains: string[];                       // domaines exacts
  country: CountryCode | 'tld' | 'proxy';  // 'tld' = déduit du domaine ; 'proxy' = pays du proxy
  proxyTypes: ProxyType[];                 // toujours ['residential','mobile','isp'] en V1
  startUrl: (domain: string) => string;    // ex. d => `https://www.${d}/`
  cookieTarget?: number;
  warmupExtra: string[];
}
```

Liste minimale :

| Préréglage | Domaines | Pays |
|---|---|---|
| Amazon | amazon.fr / de / co.uk / com / it / es / ca / nl / com.be | `tld` (`.com` → US) |
| Vinted | vinted.fr / de / it / es / co.uk / be / nl / pl | `tld` |
| eBay | ebay.fr / de / co.uk / com / it / es | `tld` (`.com` → US) |
| Zalando | zalando.fr / de / it / es / co.uk | `tld` |
| Leboncoin, Cdiscount, Fnac, Rakuten | leboncoin.fr, cdiscount.com, fnac.com, rakuten.fr | FR |
| Etsy, Facebook, Instagram, TikTok, Google Ads, Shopify | etsy.com, facebook.com, instagram.com, tiktok.com, ads.google.com, shopify.com | `proxy` |

### 10.2 Résolution (`resolveSite`)
1. Normaliser : `trim`, minuscules, retirer `https?://`, `www.`, le chemin, la requête et le port. Valider avec `^[a-z0-9-]+(\.[a-z0-9-]+)+$`.
2. Correspondance exacte d'un domaine de préréglage → ce préréglage.
3. Sinon, correspondance par marque (label principal, ex. `amazon.com.mx` → Amazon), pays déduit du TLD.
4. Sinon, générique : pays du ccTLD (§20.3), ou `proxy` pour `.com`, `.net`, `.org`, `.io`…
5. Renvoie `{ domain, presetId?, label, country?, countryName?, prep?, requirements: string[3], startUrl }`.

### 10.3 Réglages automatiques (`auto = true`)
- `country` = pays exigé par le site, sinon pays du proxy (dernier test), sinon FR.
- `timezone` = fuseau du dernier test du proxy, sinon fuseau par défaut du pays (§20.3).
- `locale` = langue par défaut du pays. `languages` = `[locale, langue, 'en-US', 'en']` (pour `en-*` : `[locale, 'en']`).
- `geolocation` = latitude/longitude du test ± 0,01° (dérivé de la graine), précision de 100 à 200 m.
- `fingerprint.seed` = uint32 aléatoire **absent** des autres profils.
- `fingerprint.window` = tirée parmi 1280×800, 1366×768, 1440×900, 1536×864, 1600×900, 1680×1050 et 1920×1080 (pondérées vers 1920×1080 et 1536×864), en restant ≤ la zone utile de l'écran.
- `fingerprint.screen` = taille réelle de l'écran principal (`screen.getPrimaryDisplay().size`).
- Quand le proxy change, ces valeurs se réalignent (le profil reste en `auto`).

---

## 11. Génération de cookies et réchauffement (`src/main/robot/`)

### 11.1 Listes de sites (`sites.ts`)
- Par pays : **au moins 40 sites** pour FR, DE, GB, US, IT, ES ; au moins 25 pour CA, CH, BE, NL.
- Sites populaires, sûrs et sans connexion : actualités, météo, encyclopédies, recettes, sport, pages d'accueil d'enseignes, services publics (pages d'info).
- Exemple FR : lemonde.fr, lefigaro.fr, francetvinfo.fr, 20minutes.fr, leparisien.fr, ouest-france.fr, liberation.fr, lequipe.fr, meteofrance.com, marmiton.org, allocine.fr, fr.wikipedia.org, cdiscount.com, fnac.com, darty.com, boulanger.com, carrefour.fr, leroymerlin.fr, decathlon.fr, sncf-connect.com, pagesjaunes.fr, seloger.com, doctissimo.fr, 01net.com, numerama.com, jeuxvideo.com, lesechos.fr, bfmtv.com, rtl.fr, france24.com, linternaute.com, larousse.fr, service-public.fr, laposte.fr, journaldesfemmes.fr, 750g.com, programme-tv.net, ladepeche.fr, sudouest.fr, la-croix.com.
- Exclure : adultes, jeux d'argent, piratage, cryptomonnaies, raccourcisseurs d'URL.

### 11.2 Consentement (`consent.ts`)
Après le chargement, pendant 3 s max, cliquer le premier élément **visible** trouvé (frame principale, puis iframes jusqu'à 2 niveaux), avec `click({ timeout: 1500 })`.

1. Sélecteurs connus : `#didomi-notice-agree-button`, `#onetrust-accept-btn-handler`, `#axeptio_btn_acceptAll`, `#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll`, `[data-testid="uc-accept-all-button"]`, `.fc-cta-consent`, `#truste-consent-button`, `.qc-cmp2-summary-buttons button[mode="primary"]`, `#sp-cc-accept`.
2. Repli sur un bouton dont le texte (sans espaces superflus, casse ignorée) vaut : « Tout accepter », « Accepter et fermer », « Accepter », « J'accepte », « OK pour moi », « Accept all », « Accept », « I agree », « Agree », « Alle akzeptieren », « Akzeptieren », « Accetta tutto », « Accetta », « Aceptar todo », « Aceptar », « Alles accepteren ».

### 11.3 Passage du robot (`robot.ts`)
- Lancement du profil avec **tout** le pipeline du §8.5 (même proxy, même empreinte), puis fenêtre **réduite** juste après l'ouverture (CDP `Browser.getWindowForTarget` + `Browser.setWindowBounds({ windowState: 'minimized' })`).
- **Jamais en mode headless** : il est détectable et contaminerait le profil.
- Options : `acceptDownloads: false`, `--mute-audio`, popups fermées aussitôt, dialogues refusés.
- **Mode accéléré** (création, badge « ACCÉLÉRÉ ») :
  - 3 onglets en parallèle ;
  - par visite : `goto` (`domcontentloaded`, 20 s max), consentement, 3 à 8 s de lecture avec 2 à 4 défilements humains (`mouse.wheel` de 120 à 600 px, pauses de 300 à 1 200 ms) ;
  - 30 % de chances de cliquer un lien interne visible, puis 3 à 6 s de lecture ;
  - après chaque visite, `ctx.cookies().length` → progression ;
  - arrêt quand les cookies atteignent la cible, que la liste est épuisée, après 12 min, 150 visites, ou sur annulation.
- **Mode normal** (réchauffement) :
  - 1 onglet, 6 à 15 visites (60 % liste du pays, 40 % domaines déjà visités) ;
  - 15 à 60 s de lecture, défilements, 40 % de liens internes ;
  - 15 min max.
- **Site cible** : au plus une visite par passage, **à la fin**, page d'accueil seulement, sans autre interaction que le consentement et le défilement.
- **Robustesse** : chaque erreur de site est journalisée puis ignorée ; le robot ne lève jamais d'erreur vers l'UI ; statut final `ready`.
- **Lancement par l'utilisateur pendant un passage** : annulation en moins de 2 s (fermeture du contexte), progression conservée, puis lancement normal.
- **Progression** : `profile-progress` au plus toutes les 500 ms. Le main recalcule le score et pousse l'état (pastille + anneau en direct).
- **Fin de passage** : mise à jour de `cookies.count`, `visitedDomains`, `warmup.sessions += 1`, `warmup.lastAt`, `warmup.finishedAt`, et d'une `Session` (`generation` ou `warmup`).

### 11.4 Planificateur (`scheduler.ts`) — réchauffement automatique
Un tour toutes les 60 s. Profils éligibles :
- réchauffement actif (global **et** profil) ;
- statut `ready`, non lancé ;
- `maintenant − (warmup.lastAt ?? createdAt) ≥ intervalHours`, avec une variation aléatoire de 0 à 20 % ;
- heure actuelle **dans le fuseau du profil** comprise dans `[windowStart, windowEnd)`.

On démarre au plus `maxParallel − robots en cours` passages, en commençant par le `lastAt` le plus ancien. Pas de démon en V1 : le réchauffement ne tourne que tant que l'app est ouverte.

---

## 12. Score de confiance (`src/shared/score.ts` — fonction pure, testée)

`computeScore(profile, proxy | undefined, ctx: { seedUnique: boolean; installedMajor?: number; now: Date }): ScoreBreakdown`

| Critère (libellé UI) | Max | Règles |
|---|---|---|
| **Empreinte sans fuite** | 35 | **WebRTC** : 10 si `lastLeakCheck.webrtcLeak === false`, 7 si jamais testé, 0 si fuite. **DNS via le proxy** : 7 (relais + règles de résolution toujours actifs). **Pas de trace d'automatisation** : 6 si `webdriver === false` ou jamais testé, 0 sinon. **Empreinte unique** : 7 si bruit actif et graine unique, 3 si bruit désactivé, 0 si graine en double. **Identité authentique** : 5 (Chrome et OS réels) ; 3 si `browserMajor` < version installée − 2. |
| **Qualité du proxy** | 20 | Pas de proxy → 0 (« Aucun proxy », correction `changeProxy`). Jamais testé → 0 (« Proxy jamais testé », `testProxy`). Injoignable → 0. Sinon : **type** (`detectedType ?? type`) résidentiel/mobile 8, ISP 7, datacenter 2 ; **listes noires** 6 − 2 × listées (min 0) ; **vitesse** ≤ 150 ms 3, ≤ 400 ms 2, ≤ 1 000 ms 1, sinon 0 ; **réputation** 3 si non signalé, 2 si signalé mais résidentiel/mobile (fréquent sur les pools), 0 si signalé et datacenter. |
| **IP stable** | 10 | Pas de proxy → 0. Fixe : 3 dernières IP identiques (au moins 2 mesures) → 10 ; une seule mesure → 8 ; IP changée → 3 (« L'IP de sortie a changé : risque de déconnexion »). Rotatif → 6 (« Proxy rotatif : préférez une IP fixe pour ce site »). |
| **Historique et cookies** | 15 | Cookies : `min(10, round(10 × count / target))`. Historique : `min(5, floor(visitedDomains.length / 6))`. |
| **Ancienneté** | 10 | `2 + min(4, floor(âgeJours / 2)) + min(4, warmup.sessions)`, plafonné à 10 (« Profil récent : le réchauffement automatique le fera vieillir », correction `warmup`). |
| **Réglages cohérents** | 10 | Fuseau = fuseau du proxy → 3 (même pays, fuseau différent → 2 ; sinon 0). Pays de la langue = pays du proxy → 3. Pays du proxy = pays exigé par le site → 2 (2 si aucune exigence). Proxy dédié → 2. Toute incohérence → correction `alignSettings`. |

- **Total** = somme (0–100). **Niveaux** : ≥ 85 « EXCELLENT », ≥ 70 « BON », ≥ 50 « MOYEN », sinon « FAIBLE ».
- **Couleur** : `hsl(round(1.4 × total), 80%, 52%)`.
- Recalculé à chaque changement d'état et mis en cache dans `profile.score`.
- Chaque critère incomplet porte des `hints` en français qui disent quoi corriger.
- **Fixture de test obligatoire** (reproduit la vidéo, total **96**) : fuite WebRTC testée négative, webdriver faux, bruit actif, graine unique, Chrome à jour ; proxy résidentiel signalé, 0 liste noire, 84 ms, 3 IP identiques ; 300/300 cookies, 30 domaines ; `createdAt` = il y a 4 jours, 3 sessions de réchauffement ; fuseau, langue et pays cohérents, proxy dédié → **35 / 19 / 10 / 15 / 7 / 10**.

---

## 13. Vérification avant lancement (`src/main/engine/checks.ts`)

Séquentielle, en flux (`launch-check`), au moins 180 ms par ligne.

| # | Libellé | Valeur si OK | Échec |
|---|---|---|---|
| 1 | Navigateur | « Chrome 159 » | « Introuvable » — installer Chrome ou indiquer son chemin |
| 2 | Empreinte | « unique sur cet appareil » (bruit désactivé : « réelle (partagée) », toujours OK) | graine en double → `regenerateFingerprint` |
| 3 | Proxy | « France · Résidentielle » (test < 10 min réutilisé, sinon test complet) | aucun proxy (`changeProxy`), injoignable, en liste noire ou partagé |
| 4 | Site cible | « amazon.fr · IP France » (sans site : « aucun ») | « Le site exige une IP en France (proxy : Allemagne) » → `changeProxy` |
| 5 | Fuseau horaire | « Europe/Paris » | différent du fuseau du proxy : si `auto`, correction automatique puis OK ; sinon échec → `alignSettings` |
| 6 | Langue | « fr-FR » | pays de la langue ≠ pays du proxy : même règle que le fuseau |
| 7 | WebRTC | « IP du proxy uniquement » (politique imposée au lancement) | échec seulement si `lastLeakCheck.webrtcLeak === true` (« Fuite détectée au dernier lancement ») |
| 8 | DNS | « via le proxy » (relais + règles de résolution) | — |

Tout est vert → lancement (§8.5), puis contrôles après lancement (§8.7) et toast (§7.6).

---

## 14. Transfert de profils (`src/main/transfer/`)

**Fichier `.feurprofile`** : `"FEURP1"` (6 octets) + sel (16) + IV (12) + tag (16) + texte chiffré.
- Chiffrement AES-256-GCM. Clé = `scrypt(motDePasse, sel, 32, { N: 2**15, r: 8, p: 1 })`.
- Contenu = `gzip(JSON du manifeste)`.

**Manifeste** (validé par zod à l'import) :

```ts
{ format: 'feur-profile', version: 1, exportedAt, app: `${APP_NAME} ${version}`,
  profile: { name, color, targetSite, presetId, country, timezone, locale, languages, geolocation, auto,
             fingerprint, cookies: { target, count }, warmup: { sessions, lastAt }, visitedDomains, createdAt },
  proxy?: { protocol, host, port, username, password, type, mode, rotationUrl, label },   // seulement si « Inclure le proxy »
  storage: { cookies: Cookie[], origins: { origin: string; localStorage: { name: string; value: string }[] }[] },
  files: { History?: string /* base64 */, Bookmarks?: string } }
```

**Export :**
1. Le profil doit être arrêté (sinon : « Arrêtez le profil avant de l'exporter »).
2. Ouverture du contexte réduit avec son relais, **sans aucune navigation** → `ctx.storageState()` (cookies + localStorage) → fermeture.
3. Copie de `Default/History` et `Default/Bookmarks` s'ils existent.
4. Modale « Exporter le profil » : mot de passe (8 caractères min, saisi deux fois) + case « Inclure le proxy (identifiants compris) ».
5. Boîte d'enregistrement, nom par défaut `{nom}.feurprofile`.

**Import :**
1. Boîte d'ouverture → mot de passe. Erreur : « Mot de passe incorrect ou fichier corrompu ».
2. Validation.
3. Nouveau profil : nouvel id. Suffixe « (importé) » si le nom existe déjà. La graine est conservée si elle est unique ; sinon nouvelle graine + avertissement « Empreinte régénérée ».
4. Proxy inclus → ajout, ou réutilisation d'un proxy identique (même hôte:port:utilisateur). Sinon, pas de proxy.
5. Écriture de History et Bookmarks dans `Default/`.
6. Ouverture réduite :
   - `ctx.addCookies(cookies)` ;
   - pour le localStorage, `page.route('**/*', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }))` : **aucun trafic réseau** ;
   - `page.goto(origin)` puis `localStorage.setItem` pour chaque origine ;
   - `unroute`, fermeture.
7. IndexedDB : non transféré en V1 (limite documentée).

---

## 15. Tableau de bord — calculs (`src/main/stats.ts`)

- **Profils** = nombre de profils. **Lancés** = profils en cours. **Score moyen** = moyenne arrondie de `profile.score` (0 si aucun profil). **Cookies** = somme des `cookies.count`.
- **Sessions par jour** : 7 derniers jours locaux (aujourd'hui en dernier), sessions comptées sur `startedAt`, tous types confondus. Libellés via `Intl.DateTimeFormat('fr-FR', { weekday: 'short' })`, point final retiré (« lun »).
- **Profils récents** : 8 profils triés par `lastActivityAt ?? updatedAt` décroissant, état selon le §7.7.

---

## 16. Persistance (`src/main/store/db.ts`)

- Emplacements, sous `app.getPath('userData')` : `data/db.json`, `profiles/<id>/chrome/`, `logs/app.log` (rotation 5 × 1 Mo, aucun secret).
- **Chargement** : parse + validation zod. En cas d'échec, renommer en `db.corrupt-<horodatage>.json`, repartir à vide et afficher un toast d'erreur. Migrations selon `version`.
- **Sauvegarde** : debounce de 300 ms. Écriture dans `db.json.tmp` puis `rename` (atomique). La version précédente est gardée dans `db.json.bak`.
- **Au démarrage** : tout profil `running`, `generating` ou `warming` repasse en `ready` (le processus est mort).
- **Suppression d'un profil** : arrêt s'il tourne, confirmation, `fs.rm` récursif du dossier, libération du proxy.

---

## 17. Performance

- État poussé avec un debounce de 100 ms. Événements de progression limités à un toutes les 500 ms. Cartes mémoïsées sur `profile.updatedAt` et `score`.
- Au-delà de 15 navigateurs ouverts : toast « Beaucoup de profils ouverts : surveillez la mémoire ».
- Le robot ne garde jamais plus de 3 onglets par profil.

---

## 18. Tests et critères d'acceptation

### 18.1 Tests unitaires (`tests/unit`, vitest, `npm test`)
- **score** : la fixture « 96 » du §12 ; un profil sans proxy ; un proxy datacenter en liste noire ; les seuils de niveau.
- **presets** : `amazon.fr` → FR ; `https://www.amazon.co.uk/gp/x` → GB ; `vinted.de` → DE ; `monsite.com` → pays du proxy ; `pas un domaine` → `null`.
- **parse (proxys)** : les 6 formats + lignes invalides (numéro de ligne).
- **dnsbl** : construction de la requête (`1.2.3.4` → `4.3.2.1.zen.spamhaus.org`) ; interprétation des réponses (listé, non listé, `127.255.255.254` → `null`).
- **derive** : `Amazon FR 01` → `AF`, `perso` → `PE` ; cycle des teintes ; libellés « Résidentiel · Paris » / « FR · fixe ».
- **crypto** : aller-retour de chiffrement ; mauvais mot de passe → erreur ; fichier tronqué → erreur.
- **stats** : 7 compartiments de jours, autour de minuit.
- **db** : sauvegarde atomique, récupération d'un fichier corrompu.

### 18.2 Tests moteur (`tests/engine`, vrai Chrome, **100 % local**, `npm run test:engine`, ignorés si Chrome est absent)
- **Serveur HTTP local** qui sert `/fp.html`. La page écrit dans `document.body.dataset` :
  - `navigator.webdriver`, `navigator.languages`, le fuseau (page **et** worker dédié), `navigator.userAgentData.brands.length` ;
  - le hash SHA-256 de `toDataURL()` d'un dessin fixe et un hash audio (`OfflineAudioContext`) ;
  - les candidats WebRTC.
- **Proxy amont local avec identifiants** (`proxy-chain` `Server` sur un port aléatoire), qui journalise les requêtes. Il prouve que tout le trafic passe par le proxy et que l'authentification fonctionne.
- **Assertions** :
  - `webdriver === false` ;
  - profil DE → `languages[0] === 'de-DE'` et fuseau `Europe/Berlin` dans la page **et** dans le worker ;
  - `brands.length > 0` et en-tête `Sec-CH-UA` non vide reçu par le serveur ;
  - hash canvas : graine A ≠ graine B, et graine A identique d'un lancement à l'autre ;
  - le bruit est visible depuis le monde principal (le hash diffère de celui obtenu sans bruit) ;
  - aucun candidat WebRTC avec IP non-mDNS ;
  - la requête a bien traversé le proxy amont.
- **Robot** : le serveur local expose 30 pages `/site/N` qui posent chacune 10 cookies. Passage accéléré avec une cible de 50 → `count ≥ 50`, événements de progression émis, annulation fonctionnelle.
- **Transfert** : le serveur pose un cookie et un localStorage → export → import en nouveau profil → lancement sur le serveur → cookie et localStorage présents.

### 18.3 Interface (mode démo web)
- Chaque scène du §3 est reproduite. Captures de : Profils, Nouveau profil (4 étapes), carte en génération, panneau Score, vérification avant lancement, Tableau de bord, Proxys, Groupes, Réglages, Splash.
- Tous les textes du §20.1 sont présents à l'identique.

### 18.4 Recette manuelle (avec un vrai proxy résidentiel — par l'utilisateur)
- browserleaks.com/ip : IP du proxy, bon pays.
- browserleaks.com/webrtc : pas de fuite.
- dnsleaktest.com : uniquement des DNS côté proxy.
- bot.sannysoft.com : tout vert.
- CreepJS : pas de « headless », relever le nombre de « lies ».
- pixelscan.net : cohérent.
- browserscan.net : authenticité élevée.
- Démo fingerprint.com : `visitorId` différent pour 2 profils.

---

## 19. Plan de livraison (phases + Definition of Done)

| Phase | Contenu | Definition of Done |
|---|---|---|
| **P1 — Socle et UI complète (mode démo)** | Projet electron-vite + React + TS + Tailwind v4 ; `shared/*` complet (types, schémas, pays, préréglages, score, dérivations) ; **toute** l'UI du §7 avec animations ; `api/mock.ts` + données démo ; fenêtre Electron (barre de titre, sécurité) ; preload typé. | `typecheck` + tests unitaires (score, préréglages, dérivations) verts ; `npm run dev:web` reproduit les scènes du §3 ; `npm run dev` ouvre la fenêtre Electron sans erreur. |
| **P2 — Données et proxys réels** | `db.ts` (atomique, migrations, récupération), `secrets.ts`, IPC complet + diffusion de l'état ; parsing et import des proxys ; relais ; testeur (vitesse, service d'IP, type, DNSBL, verdict) ; CRUD profils / groupes / réglages ; `resolveSite`. | Tests unitaires (parse, dnsbl, db) verts ; test d'intégration du testeur contre un proxy-chain `Server` local ; l'UI Electron fonctionne sur de vraies données. |
| **P3 — Moteur navigateur** | `chrome.ts`, `prefs.ts`, `launcher.ts` (Patchright), `noise.js`, `checks.ts` (en flux), contrôles après lancement + toast natif, sessions, arrêt, premier plan, crash, fermeture propre. | `npm run test:engine` vert (§18.2 hors robot et transfert) ; lancement réel d'un profil depuis l'app. |
| **P4 — Robot, réchauffement, score, tableau de bord** | `sites.ts`, `consent.ts`, `robot.ts` (accéléré/normal, annulation), `scheduler.ts`, score réel branché partout, `stats.ts` + Tableau de bord réel. | Test robot local vert ; progression en direct sur la carte ; KPI et histogramme justes. |
| **P5 — Transfert, finitions, packaging** | Export / import chiffrés + modales ; Réglages complets ; menus contextuels ; états vides ; toasts ; splash ; icônes (`resources/icon.png` 1024 px généré depuis le SVG du F) ; `electron-builder.yml` (mac dmg/zip arm64+x64, win nsis x64) ; README (installation, scripts, limites V1). | Test de transfert vert ; `npm run build` OK ; `npm run dist:mac` produit une app qui démarre. |

**Scripts `package.json`** :
`dev` (electron-vite dev) · `dev:web` (vite --config vite.web.config.ts) · `build` · `typecheck` (tsc --noEmit sur node + web) · `test` (vitest run tests/unit) · `test:engine` (vitest run tests/engine) · `dist:mac` · `dist:win`.

---

## 20. Annexes

### 20.1 Textes exacts de l'interface

| Où | Textes |
|---|---|
| Coque | « Feur AntiDetect » · « Tableau de bord » · « Profils » · « Proxys » · « Groupes » · « Réglages » |
| Profils | « Espace de travail » · « Profils » · « Rechercher un profil » · « Nouveau profil » · « Lancé » · « Prêt » · « Réchauffement… » · « Erreur » · « Cookies 13/300 » · « ACCÉLÉRÉ » · « Windows 11 · Chrome 150 » · « Lancer » · « Aucun proxy » · « Aucun profil pour l'instant » · « Créez votre premier profil : ça prend moins de 20 secondes. » · « Créer un profil » |
| Nouveau profil | « Nouveau profil » · « Nom du profil » · « ex. Boutique FR 02 » · « Site cible » · « ex. amazon.fr, vinted.fr… » · « Réglé automatiquement pour amazon.fr » · « IP en France exigée » · « Proxy dédié, jamais partagé » · « Fuseau, langue, écran : automatiques » · « Proxy » · « Choisir un proxy… » · « Résidentiel · Paris » · « FR · fixe » · « Test du proxy » · « Pays » · « Type » · « Vitesse » · « Listes noires » · « France · Paris » · « Résidentielle » · « 84 ms » · « 0 / 4 » · « Proxy sain » · « Proxy à risque » · « Proxy injoignable » · « Générer des cookies » · « Visites réelles à la création » · « Annuler » · « Créer le profil » · « Modifier le profil » · « Enregistrer » · « Groupe » · « Aucun proxy libre » · « + Ajouter un proxy… » |
| Score | « Score de confiance » · « Amazon FR 01 · ce qu'un site anti-fraude peut juger » · « FAIBLE » · « MOYEN » · « BON » · « EXCELLENT » · « Empreinte sans fuite » · « Qualité du proxy » · « IP stable » · « Historique et cookies » · « Ancienneté » · « Réglages cohérents » · « Corriger » · « Lancer » |
| Vérification | « Vérification avant lancement » · « Amazon FR 01 · rien ne part tant que tout n'est pas vert » · « Navigateur » · « Chrome 150 » · « Empreinte » · « unique sur cet appareil » · « Proxy » · « France · Résidentielle » · « Site cible » · « amazon.fr · IP France » · « Fuseau horaire » · « Europe/Paris » · « Langue » · « fr-FR » · « WebRTC » · « IP du proxy uniquement » · « DNS » · « via le proxy » · « Corriger » · « Fermer » |
| Toast | « Contrôle de l'empreinte » · « Adresse IP » · « Fuseau » · « Langue » · « WebRTC » · « Empreinte » · « protégé » · « unique » · « Aucune fuite détectée » · « Fuite détectée » · « Fermer le profil » |
| Tableau de bord | « Vue d'ensemble » · « Tableau de bord » · « Profils » · « Lancés » · « Score moyen » · « Cookies » · « Sessions par jour » · « 7 derniers jours » · « Profils récents » · « score » · « Cookies prêts » · « lun mar mer jeu ven sam dim » |
| Menu contextuel | « Modifier » · « Réchauffer maintenant » · « Régénérer l'empreinte » · « Déplacer vers le groupe » · « Aucun groupe » · « Exporter (transfert)… » · « Arrêter » · « Supprimer… » |
| Splash / À propos | « Le navigateur antidétection multi-profils. » · « Chaque profil est quelqu'un d'autre. » |

### 20.2 Données de démo (mode web) — valeurs exactes de la vidéo

| Init. | Nom | Teinte | OS | Chrome | Pays | Écran | Proxy | État | Score |
|---|---|---|---|---|---|---|---|---|---|
| BF | Boutique FR 01 | blue | Windows 11 | 150 | FR | 1920×1080 | Résidentiel · Paris | Lancé | 94 |
| CU | Compte US 02 | violet | Windows 10 | 150 | US | 1536×864 | Mobile · Dallas (rotatif) | Prêt | 91 |
| MD | Marketplace DE | green | Windows 11 | 150 | DE | 2560×1440 | Résidentiel · Berlin | Lancé | 88 |
| AU | Ads UK 03 | amber | Windows 11 | 150 | GB | 1366×768 | ISP · Londres | Prêt | 93 |
| RI | Revente IT | pink | Windows 10 | 150 | IT | 1920×1200 | Résidentiel · Milan | Prêt | 90 |
| PE | Perso ES 01 | cyan | Windows 11 | 150 | ES | 1680×1050 | Mobile · Madrid | Prêt | 92 |

- Profil créé pendant la démo : **AF · Amazon FR 01 · orange · Windows 11 · Chrome 150 · FR · 1920×1080 · Résidentiel · Paris**, score final 96.
- **Proxys de démo : 14 au total**, 6 attribués ci-dessus et 8 libres. Les 3 premiers libres (ordre d'affichage pour amazon.fr) sont :
  - « Résidentiel · Paris » — « FR · fixe » ;
  - « Résidentiel · Berlin » — « DE · fixe » ;
  - « Mobile · Dallas » — « US · rotatif ».

  Les 5 autres libres ont des pays dont le nom se trie après « États-Unis » (Italie, Pays-Bas, Royaume-Uni, Suède, Suisse).
- **Sessions des 7 derniers jours** (de lun à dim), proportions de la vidéo : 21, 26, 23, 31, 29, 36, 42.

### 20.3 Pays

| Code | Nom | Prép. | Locale | Fuseau par défaut | ccTLD |
|---|---|---|---|---|---|
| FR | France | en | fr-FR | Europe/Paris | .fr |
| DE | Allemagne | en | de-DE | Europe/Berlin | .de |
| GB | Royaume-Uni | au | en-GB | Europe/London | .co.uk, .uk |
| US | États-Unis | aux | en-US | America/New_York | .us |
| IT | Italie | en | it-IT | Europe/Rome | .it |
| ES | Espagne | en | es-ES | Europe/Madrid | .es |
| CA | Canada | au | en-CA | America/Toronto | .ca |
| CH | Suisse | en | de-CH | Europe/Zurich | .ch |
| BE | Belgique | en | fr-BE | Europe/Brussels | .be |
| NL | Pays-Bas | aux | nl-NL | Europe/Amsterdam | .nl |
| PT | Portugal | au | pt-PT | Europe/Lisbon | .pt |
| PL | Pologne | en | pl-PL | Europe/Warsaw | .pl |
| AT | Autriche | en | de-AT | Europe/Vienna | .at |
| IE | Irlande | en | en-IE | Europe/Dublin | .ie |
| SE | Suède | en | sv-SE | Europe/Stockholm | .se |

### 20.4 Règles de dérivation
- **Initiales** : premières lettres (majuscules) des 2 premiers mots alphanumériques. Avec un seul mot : ses 2 premières lettres (« Amazon FR 01 » → « AF », « perso » → « PE »).
- **Teinte** : `CARD_COLORS[rangDeCréation % 10]` (§6.2).
- **Libellé de type** (proxy) : Résidentiel / Mobile / ISP / Datacenter. Tuile de test : Résidentielle / Mobile / ISP / Datacenter.
- **Mode** : « fixe » / « rotatif ».
- **Libellé de proxy** : `{Type} · {label ?? ville du test ?? hôte}`. **Méta** : `{CC} · {mode}`.
- **Nombres** : `Intl.NumberFormat('fr-FR')`. Latence : `${ms} ms`.

### 20.5 Récapitulatif moteur
- **Arguments Chrome** : `--window-size`, `--window-position`, `--lang`, `--accept-lang`, `--force-webrtc-ip-handling-policy=disable_non_proxied_udp`, `--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost` (+ `--mute-audio` pour le robot).
- **Préférences** : §8.3.
- **Options Patchright** : `executablePath`, `headless: false`, `viewport: null`, `proxy.server = relais`, `timezoneId`, `geolocation`, `env.TZ`. Rien d'autre.
- **Zones DNSBL** : `zen.spamhaus.org`, `bl.spamcop.net`, `dnsbl.dronebl.org`, `dnsbl-1.uceprotect.net`.

## 21. Ajouts après la vidéo

### 21.1 Fiche et documents par profil
- **Fiche** (`Profile.identity`, facultative) : nom, prénom, date de naissance `AAAA-MM-JJ` (âge révolu calculé par `ageOn`), lieu de naissance, adresse, mail, téléphone. Validée côté main par `IdentityInputZ` (mail, téléphone, date) ; un champ vidé est retiré, une fiche vide disparaît. Simple stockage : rien n'est rempli automatiquement sur les sites.
- **Documents** : copiés dans `profiles/<id>/documents` (dialogue natif, sélection multiple), jamais écrasés (« nom (2).ext »), ouverts avec l'application par défaut, retirés vers la corbeille. Noms validés (`DocNameZ` : pas de `/`, `\`, ni point initial).
- Accès : bouton fiche sur chaque carte, menu du profil « Fiche et documents », onglet Mail.
- Export / import : la fiche et les documents voyagent dans le fichier chiffré.
- Suppression d'un profil : son dossier part dans la corbeille (`shell.trashItem`).

### 21.2 Onglet Mail
**But** : la boîte mail d'un domaine à soi chez IONOS, lisible sans quitter l'app. L'onglet s'ouvre sur `settings.mailDomain` (sinon la première boîte connectée, sinon il demande le domaine). Aucun domaine réel dans le code ni dans la démo.

- **Adresses** : celles des fiches, plus celles ajoutées ici (`db.mails` : `MailAccount { id, email, profileId?, note?, createdAt }`). « Nouvelle adresse » prend un nom ou une liste (lignes, virgules) ; le domaine est ajouté tout seul et l'aperçu montre exactement ce qui sera créé (`newMails`, la même règle que l'enregistrement). Une entrée invalide refuse toute la liste ; une adresse connue est écartée. `updateMail` relie à un profil ou change la note.
- **Mise en route** (`MailSetup`) : IONOS n'a pas d'API pour créer une boîte. Trois étapes : ouvrir IONOS, recopier les valeurs (nom `*`, domaine, mot de passe), connecter. L'action du moment est la seule en couleur. Pas de nouvel essai automatique : le blocage d'IONOS après des échecs n'est pas documenté. « J'ai déjà une boîte » demande l'adresse et le mot de passe ; c'est l'écran affiché juste après une déconnexion, la boîte existant toujours chez IONOS.
- **Mot de passe** : `copyMailboxPassword` le crée (20 caractères, `randomInt`), l'enregistre chiffré avec `pending: true`, écrit la base sur le disque, puis le copie depuis le main. Il n'arrive jamais au renderer. `connectMailbox({ user })` l'utilise et retire `pending`. Le même est recopié tant que la boîte n'est pas déconnectée.
- **Écran connecté** : trois volets dans une carte, adresses (non lus, couleur du profil), liste, lecture. `useInbox` relit chaque minute si la fenêtre est visible ; un changement fait pendant une relecture est réappliqué à son résultat. Cocher un mail (ou Maj + clic pour plusieurs) remplace la lecture par les actions groupées. Les adresses d'autres domaines sont à part et s'ouvrent dans leur webmail.
- **Boîte IONOS** (`src/main/mail/imap.ts`, `db.mailboxes`, une par domaine) : `connectMailbox` vérifie la connexion IMAP (`imap.ionos.fr:993`) avant d'enregistrer. `listMessages` lit réception et spam, avec filtre exact sur l'adresse. `mailAction` agit sur plusieurs mails : lus, corbeille (jamais de suppression définitive), PDF. Mot de passe refusé : plus d'essai automatique (relecture, PDF) avant une lecture réussie, demandée à la main ; panne réseau : nouvel essai au passage suivant.
- **PDF automatiques** : toutes les 5 min, seulement les mails arrivés après l'activation (`cursor` : UIDVALIDITY + dernier UID). Rangés dans les documents du profil destinataire, sinon `mail-pdf/<adresse>`. Expéditeurs masqués (`db.hiddenSenders`) et spam ignorés.
- **Affichage d'un mail** : iframe `sandbox="allow-same-origin"` sans script, contenu distant bloqué par la CSP de la page (l'iframe `srcdoc` en hérite), `<link>` neutralisé à la lecture (la pré-résolution DNS échappe à la CSP) ; un mail trop large est réduit pour tenir dans le volet. Un lien https s'ouvre dans le Chrome du profil destinataire, sinon dans le navigateur par défaut.
- **Webmail** (`openMail`, `openWebmail`) : avec un profil, `openInProfile(id, url)` lance le profil si besoin (contrôles §13), attend les contrôles anti-fuite et n'ouvre l'onglet que s'ils passent ; refusé si un robot ou un transfert utilise le profil. Sans profil, `openMailWindow` ouvre une fenêtre de l'app avec une session persistante (`persist:mail-<id>`, ou `persist:mail-<domaine>` commune à un domaine IONOS, reconnu par ses serveurs MX), sans preload, permissions refusées, UA de Chrome ordinaire, https uniquement, avec la connexion de l'ordinateur, sans proxy. Gmail ouvre Gmail ; le reste ouvre Outlook.
- Suppression d'un profil : ses adresses restent, déliées.

### 21.3 Onglet Suivi
- Numéros collés (lignes, virgules, espaces) : `parseTrackingNumbers` (8 à 35 caractères, au moins un chiffre, sans doublon ; une ligne « 1Z 999 AA1 … » compte pour un seul numéro UPS).
- Transporteur : « Auto » (`1Z` + 16 caractères = UPS, sinon DHL), DHL ou UPS. Profil et note facultatifs. Un numéro déjà suivi est ignoré.
- « Suivre » ouvre la page du transporteur dans le navigateur par défaut (`trackingUrl`). Pas de statut ni de clé d'API.

### 21.4 Score de fraude de l'IP
- Étape « fraud » du test de proxy (§9), après les listes noires : IPQualityScore (`/api/json/ip/<clé>/<ip>?strictness=1&allow_public_access_points=true`), interrogé à travers le relais du proxy testé.
- Clé gratuite dans Réglages → Test de proxy → « Clé IPQualityScore ». Sans clé : tuile « sans clé ». Clé refusée ou quota épuisé : tuile « indisponible », verdict inchangé.
- Score ≥ `FRAUD_RISKY` (75) : raison « Score de fraude élevé », proxy « à risque ». Affiché en tuile, dans la colonne « Fraude » des proxys (rouge au-delà du seuil) et dans le détail.

### 21.5 Partage de connexion (profil sans proxy)
- `Profile.network = 'tethering'` (absent = proxy). Choix « Connexion : Proxy / Partage de connexion » dans la modale du profil ; passer au partage libère le proxy, choisir un proxy quitte le partage (`applyProfilePatch`).
- Test de la connexion (`testConnection`, `runProxyTest(null, …)` : agent direct, mêmes étapes que §9). IP mobile = drapeau `mobile` du service IP, ou ordinateur relié **seulement** au partage d'un iPhone (`onIphoneHotspot` : toutes les IPv4 en 172.20.10.2–14). Sinon raison « IP non mobile » et verdict « IP non mobile ». Résultat gardé dans `Profile.tetherTest` et réutilisé 10 min tant que `networkSignature()` (IPv4 des interfaces réelles, VPN compris) ne change pas.
- Lancement (§13), contrôle « Connexion » : refusé sans internet, sans IP mobile, si l'IP est en liste noire (conseil : mode avion), ou si un autre profil en partage est ouvert (un seul à la fois : même IP). Pas de comparaison avec l'IP réelle après lancement (c'est la même).
- Relais local sans amont (`openRelay(null, allow)`) : chaque nouvelle connexion vérifie que la signature réseau n'a pas changé ; sinon `RequestError` 503 et toast « partage de connexion perdu, connexions du profil bloquées ».
- Robot : réchauffement seulement si l'ordinateur semble sur le partage ; génération à la création refusée avec un toast sinon. Score : critère « Qualité de la connexion », IP stable 10/10 dès le premier test (une IP mobile change à chaque reconnexion).

### 21.6 Fiche dans une fenêtre à part
- Bouton « Fenêtre à part » de la fiche (enregistre d'abord les modifications) : `openSheetWindow(id)` ouvre `?view=sheet&profile=<id>` (400×640, au premier plan, une seule fenêtre par profil). Même éditeur que la modale : boutons « Copier » par champ (date au format jj/mm/aaaa), documents, « Enregistrer ».
- Synchronisation : la fiche suit l'état tant qu'elle n'est pas modifiée ; documents relus au retour du focus. Profil supprimé : « Ce profil a été supprimé. »
- Pages de l'app : seule la permission `clipboard-sanitized-write` est accordée (copie), tout le reste est refusé.
