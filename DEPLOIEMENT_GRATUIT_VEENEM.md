# Guide de publication gratuite — VEENEM (BlocMonde TV 26)

Ce guide explique comment publier **VEENEM – BlocMonde TV 26** sur une **adresse HTTPS publique**, **sans carte bancaire**, **sans abonnement payant** et **sans activer la facturation Google Cloud**, tout en préservant l'intégralité du code, de Firebase, des fonctionnalités IA, de la radio et des API.

---

## Architecture gratuite retenue

| Couche | Service gratuit (sans carte bancaire) | Rôle |
|---|---|---|
| **Frontend (UI, PWA, Android/iPhone/PC)** | **Cloudflare Pages** (`*.pages.dev`) | Hébergement mondial HTTPS rapide + cache optimisé 3G/4G |
| **Proxy API même origine** | **Cloudflare Pages Functions** (`functions/api/[[path]].ts`) | Transmet les appels `/api/*` vers le backend sans CORS ni secret côté client |
| **Backend Node.js, IA, Radio, FFmpeg** | **Render Free Web Service** (`*.onrender.com`) | Exécute `dist/server.cjs` avec `ffmpeg` pour l'IA, les actualités, la traduction, la recherche et la radio |
| **Comptes & Base cloud persistante** | **Firebase Auth & Firestore** (plan existant `gen-lang-client-0743142625`) | Comptes utilisateurs et données cloud préservés intégralement |
| **Code source** | **GitHub** (dépôt **PRIVÉ** recommandé) | Déploiement automatique continu (`git push`) |

---

## Sauvegarde préalable déjà effectuée

Deux archives vérifiées ont été créées dans `.backups/` (exclues de GitHub par `.gitignore`) :
- `.backups/veenem-pre-deploy-2026-12-20.tar.gz` : sauvegarde complète du code source et des ressources publiques.
- `.backups/veenem-data-backup-2026-12-20.tar.gz` : instantané privé de `data/*.json` (conservez cette archive **hors de GitHub** dans un endroit sécurisé).

---

## Étape 1 : Créer et sécuriser le dépôt GitHub privé

1. Connectez-vous sur [github.com](https://github.com) et créez un nouveau dépôt **Privé** (ex. `veenem-bmt26`).
2. Depuis la racine du projet (en local après export du code), initialisez Git et vérifiez qu'aucun secret ni dossier `data/` n'est suivi :
   ```bash
   git init
   git add .
   git status
   ```
   **Contrôle obligatoire** : vérifiez que `.env`, `data/`, `.backups/`, `*.tar.gz` et `*.key` **n'apparaissent pas** dans `git status`.
3. Publiez le code sur GitHub :
   ```bash
   git commit -m "Preparation publication gratuite Cloudflare Pages + Render Free (VEENEM v2.7.0)"
   git branch -M main
   git remote add origin https://github.com/<votre-compte>/veenem-bmt26.git
   git push -u origin main
   ```

---

## Étape 2 : Déployer le backend gratuit sur Render (sans carte bancaire)

1. Créez un compte gratuit sur [render.com](https://render.com) (connexion via GitHub).
2. Cliquez sur **New + → Blueprint** et sélectionnez votre dépôt privé `veenem-bmt26`.
   - Render détecte automatiquement `render.yaml` et `Dockerfile` (avec **Node 22** et **FFmpeg**, plan **`free`**, vérification `/api/health`).
3. Dans l'écran des variables d'environnement Render, renseignez **sans jamais les commiter dans Git** :
   - `GEMINI_API_KEY` : votre clé Google Gemini AI Studio.
   - `ADMIN_PIN` et `ADMIN_SECRET_KEY` : vos codes/secrets d'administration.
   - `BDI_ENCRYPTION_KEY` : votre clé de chiffrement serveur BDI.
   - `APP_URL` et `PUBLIC_APP_URL` : l'URL Cloudflare Pages (à compléter après l'Étape 3, ex. `https://veenem-blocmondetv26.pages.dev`).
   - `ALLOWED_CORS_ORIGINS` : `https://veenem-blocmondetv26.pages.dev`.
   - *(Optionnel selon vos comptes)* : clés CinetPay, LigdiCash, serveur TURN WebRTC, APIs sociales.
4. Lancez le déploiement et notez l'adresse HTTPS générée, par exemple :
   `https://veenem-bmt26-api.onrender.com`
5. Testez directement dans le navigateur :
   `https://veenem-bmt26-api.onrender.com/api/health` → doit retourner `"status":"ok","version":"2.7.0-veenem"`.

---

## Étape 3 : Déployer le frontend sur Cloudflare Pages (sans carte bancaire)

1. Créez un compte gratuit sur [dash.cloudflare.com](https://dash.cloudflare.com).
2. Ouvrez **Workers & Pages → Create → Pages → Connect to Git**.
3. Sélectionnez votre dépôt privé `veenem-bmt26` et configurez :
   - **Framework preset** : `Vite`
   - **Build command** : `npm run build`
   - **Build output directory** : `dist`
4. Avant ou juste après le premier build, ouvrez **Settings → Environment variables (Production)** et ajoutez :
   - `BACKEND_ORIGIN` = `https://veenem-bmt26-api.onrender.com` *(sans slash final — variable serveur lue uniquement par `functions/api/[[path]].ts`, jamais exposée au navigateur)*.
   - `VITE_BACKEND_WS_ORIGIN` = `wss://veenem-bmt26-api.onrender.com` *(uniquement l'hôte WebSocket public pour la radio en direct ; aucun secret)*.
5. Cliquez sur **Retry deployment** (ou **Deploy**) pour activer les variables.
6. Revenez dans Render et vérifiez que `APP_URL`, `PUBLIC_APP_URL` et `ALLOWED_CORS_ORIGINS` correspondent exactement à votre URL HTTPS Cloudflare Pages (ex. `https://veenem-blocmondetv26.pages.dev`).

---

## Étape 4 : Autoriser le domaine dans Firebase (zéro perte de données)

1. Ouvrez la [console Firebase](https://console.firebase.google.com) → projet `gen-lang-client-0743142625`.
2. Allez dans **Authentication → Settings → Authorized domains**.
3. Ajoutez votre domaine public Cloudflare Pages (ex. `veenem-blocmondetv26.pages.dev`) et, si besoin, votre domaine personnalisé.
4. **Ne modifiez aucune base Firestore** : la base `ai-studio-blocmindfastbloc-a1abd7ca-4186-4296-83ef-5b4d725c1ee4`, les règles `firestore.rules` et tous les comptes existants restent intacts.

---

## Étape 5 : Vérifications réelles après déploiement

1. **Accueil & PWA** : ouvrir `https://<votre-projet>.pages.dev` sur ordinateur, Android et iPhone (vérifier chargement, menu et installation PWA).
2. **Santé & version** : ouvrir `https://<votre-projet>.pages.dev/api/health` et `/api/version` (`2.7.0-veenem`).
3. **IA Gemini** : poser une question dans le chat et vérifier une réponse réelle en français.
4. **Recherche & Actualités** : ouvrir les actualités, vérifier l'affichage rapide et les sources vérifiées.
5. **Traduction 12 langues** : tester Français → Anglais et Français → Mooré / Gulmancema.
6. **Sécurité admin** : vérifier qu'un accès non authentifié à `/api/admin/users` renvoie bien HTTP `401`.
7. **Export PDF** : générer et ouvrir un rapport PDF officiel BMT26.
8. **Radio en direct** : ouvrir l'écran Direct et vérifier la connexion WebSocket au backend (`wss://.../ws/radio-status`).

---

## Limitations honnêtes des offres gratuites

1. **Veille automatique Render Free** : après 15 minutes sans visite, le backend gratuit se met en veille ; le premier chargement après veille prend environ **30 à 60 secondes** pour se réveiller (le proxy Cloudflare Pages renvoie un message clair en français si le réveil dépasse le délai).
2. **Disque local éphémère sur Render Free** : les écritures sur `data/bmt26_database.json` ou les enregistrements locaux dans `data/radio-recordings/` sont réinitialisés lors d'un redémarrage ou redéploiement Render Free. Les comptes **Firebase Auth** et les données **Firestore** restent **totalement persistants**. Pour une persistance permanente des archives locales sans payer, il faut les synchroniser dans Firestore ou un stockage objet externe gratuit.
3. **Quotas gratuits** :
   - Cloudflare Pages : bande passante statique illimitée, quota quotidien de requêtes Functions (100 000 req/jour).
   - Render Free : 750 heures/mois, 512 Mo de RAM (suffisant pour démarrer, mais le transcodage vidéo/audio intensif simultané peut saturer la RAM).
4. **Google Cloud & clés externes** : Gemini, CinetPay/LigdiCash live, TURN WebRTC et connecteurs sociaux restent soumis à leurs propres clés et quotas gratuits/marchands.
