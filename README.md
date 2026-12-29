# Feur AntiDetect

Navigateur multi-profils pour un usage personnel. Chaque profil a son propre dossier Chrome, son proxy, son fuseau horaire, sa langue et une empreinte (canvas, WebGL, audio) propre à cet appareil. L'application pilote le **Google Chrome installé** (via patchright) ; aucun navigateur n'est téléchargé.

- **Cookies réels** : un robot visite des sites populaires du pays du profil jusqu'à l'objectif de cookies.
- **Score de confiance** sur 100 : empreinte, proxy, stabilité de l'IP, historique, âge, cohérence, avec les corrections proposées.
- **Réchauffement automatique** : visites régulières dans une plage horaire, tant que l'application est ouverte.
- **Profil par site** (Amazon, etc.) : le site cible exige une IP du bon pays et s'ouvre au lancement.
- **Transfert de profils** : export / import chiffrés (`.feurprofile`, AES-256-GCM, mot de passe).
- **Zéro fuite** : 8 contrôles avant lancement, puis IP, WebRTC, fuseau, langue et empreinte vérifiés dans le navigateur ; le site n'est pas ouvert en cas de fuite.
- **Test de proxy** : pays, type (résidentiel, mobile, datacenter), latence, 4 listes noires DNS et score de fraude IPQualityScore.
- **Partage de connexion** : un profil peut se passer de proxy et sortir par le partage de connexion du téléphone. Il ne se lance que sur une IP mobile et ses connexions sont bloquées si l'ordinateur change de réseau.
- **Fiche et documents** : nom, prénom, date de naissance (âge calculé), lieu de naissance, adresse, mail, téléphone, et les documents (PDF, images…) de chaque profil. Boutons « Copier » ; la fiche peut rester ouverte dans sa propre fenêtre, au premier plan.
- **Mail** : autant d'adresses que voulu sur un domaine à soi (`arthur.dupont, carotte22` + `mondomaine.fr`), lues dans l'app : adresses à gauche, mails au milieu, lecture à droite. Une seule boîte IONOS, l'attrape-tout `*@mondomaine.fr`, reçoit tout ; elle se crée une fois chez IONOS, avec le mot de passe que l'app fabrique et garde chiffré.
- **Dans l'onglet Mail** : relier une adresse à un profil (ses liens s'ouvrent dans son Chrome, ses PDF vont dans ses documents), agir sur plusieurs mails à la fois (lus, PDF, corbeille), masquer un expéditeur, enregistrer les PDF automatiquement. Une adresse Outlook ou Gmail tapée en entier s'ouvre dans son webmail.
- **Suivi** : numéros DHL et UPS collés depuis les mails, un clic ouvre la page de suivi du transporteur.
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
- `profiles/<id>/documents` : les documents du profil. Un profil supprimé part dans la corbeille avec son dossier.
- `Partitions/mail-<id>` : la session de chaque boîte mail ajoutée sans profil (`mail-<domaine>` pour un domaine IONOS).
- `backups/<date>` : copie de `data/` faite par le script de mise à jour.

## Géolocalisation des proxys

Réglages → Test de proxy : ip-api.com (gratuit, usage non commercial, sans clé) ou ipapi.is (clé API nécessaire : sans clé, ip-api.com est utilisé).

Score de fraude : créez un compte gratuit sur ipqualityscore.com, puis collez la clé dans Réglages → Test de proxy → Clé IPQualityScore. Le score (0 à 100) apparaît au test suivant ; à partir de 75, le proxy est jugé à risque. Sans clé, la tuile affiche « sans clé ».

## Limites connues

- Le bruit d'empreinte est injecté en JavaScript : un script avancé peut le repérer. Écran, polices et workers restent ceux de la machine.
- Sur Mac, la langue des workers reste celle du système.
- Le transfert de profil emporte cookies, historique, favoris et Local Storage, pas IndexedDB.
- Le réchauffement ne tourne que lorsque l'application est ouverte.
- Boîte de réception : lecture et tri seulement, pas d'envoi. Les PDF automatiques demandent que l'app soit ouverte (passage toutes les 5 minutes, spam ignoré).
- Mail : créer une adresse l'ajoute à la liste, rien n'est créé chez IONOS (pas d'API pour ça). La boîte attrape-tout `*@mondomaine.fr`, elle, se crée à la main une fois ; toute adresse du domaine reçoit alors des mails de n'importe qui.
- Mail : l'app lit et trie, elle ne répond pas ; pour répondre ou voir les images, « Ouvrir le webmail » dans les réglages du mail. La lecture et le webmail d'une adresse sans profil utilisent la connexion de l'ordinateur, sans proxy.
- Partage de connexion : l'IP mobile est reconnue par le service de géolocalisation (drapeau « mobile ») ou par l'adresse du partage d'un iPhone (172.20.10.x, seul réseau actif). Un opérateur non reconnu comme mobile, sur un téléphone Android, empêche le lancement. Un seul profil à la fois sur le téléphone.
- Suivi : pas de statut de livraison dans l'application, le lien ouvre la page du transporteur.

La spécification complète est dans [PROMPT.md](PROMPT.md).
