# Feur AntiDetect

Navigateur multi-profils pour un usage personnel. Chaque profil a son propre dossier Chrome, son proxy, son fuseau horaire, sa langue et une empreinte (canvas, WebGL, audio) propre à cet appareil. L'application pilote le **Google Chrome installé** (via patchright) ; aucun navigateur n'est téléchargé.

- **Cookies réels** : un robot visite des sites populaires du pays du profil jusqu'à l'objectif de cookies.
- **Score de confiance** sur 100 : empreinte, proxy, stabilité de l'IP, historique, âge, cohérence, avec les corrections proposées.
- **Réchauffement automatique** : visites régulières dans une plage horaire, tant que l'application est ouverte.
- **Profil par site** (Amazon, etc.) : le site cible exige une IP du bon pays et s'ouvre au lancement.
- **Transfert de profils** : export / import chiffrés (`.feurprofile`, AES-256-GCM, mot de passe).
- **Zéro fuite** : 8 contrôles avant lancement, puis IP, WebRTC, fuseau, langue et empreinte vérifiés dans le navigateur ; le site n'est pas ouvert en cas de fuite.
- **Test de proxy** : pays, type (résidentiel, mobile, datacenter), latence, 4 listes noires DNS.
- **Tableau de bord** : profils, profils lancés, score moyen, cookies, activité des derniers jours et profils récents.

## Prérequis

- Node.js 22 ou plus récent.
- Google Chrome installé (version stable), sur macOS ou Windows.

## Démarrer

```bash
npm install
```

```bash
npm run dev
```

Pour voir l'interface sans Chrome ni données réelles (API simulée, dans le navigateur) :

```bash
npm run dev:web
```

## Vérifier

```bash
npm run typecheck
```

```bash
npm test
```

Les tests moteur lancent le vrai Chrome sur un serveur local (sans Internet) :

```bash
npm run test:engine
```

## Construire l'application

```bash
npm run dist:mac
```

```bash
npm run dist:win
```

Les installeurs arrivent dans `dist/`. Sur Mac, electron-builder signe avec le certificat trouvé dans le trousseau ; à défaut, les builds Apple Silicon reçoivent une signature ad hoc. L'icône `resources/icon.png` se régénère avec `node scripts/make-icon.mjs`.

## Installer et mettre à jour (Mac)

```bash
sh scripts/install-mac.sh
```

Construit l'app, la ferme proprement si elle tourne, copie la base dans `backups/<date>`, remplace `/Applications/Feur AntiDetect.app`, retire puis remet son icône dans le Dock au même endroit et la relance si elle était ouverte. Les profils et les données ne sont jamais touchés ; l'ancienne version reste dans un dossier temporaire (chemin affiché à la fin).

## Données

Tout reste sur la machine, dans le dossier de l'application (`~/Library/Application Support/Feur AntiDetect` sur Mac, `%APPDATA%\Feur AntiDetect` sous Windows) :

- `data/db.json` (+ copie `.bak`) : profils, proxys, groupes, réglages, sessions. Les mots de passe des proxys sont chiffrés par le système (Trousseau, DPAPI).
- `profiles/<id>/chrome` : le dossier Chrome de chaque profil.

## Géolocalisation des proxys

Réglages → Test de proxy : ip-api.com (gratuit, usage non commercial, sans clé) ou ipapi.is (clé API nécessaire : sans clé, ip-api.com est utilisé).

## Limites connues

- Le bruit d'empreinte est injecté en JavaScript : un script avancé peut le repérer. Écran, polices et workers restent ceux de la machine.
- Sur Mac, la langue des workers reste celle du système.
- Le transfert de profil emporte cookies, historique, favoris et Local Storage, pas IndexedDB.
- Le réchauffement ne tourne que lorsque l'application est ouverte.

La spécification complète est dans [PROMPT.md](PROMPT.md).
