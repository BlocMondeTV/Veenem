# GUIDE TECHNIQUE DE DÉPLOIEMENT GOOGLE PLAY STORE
## VEENEM — BLOC MONDE TV 26 (`com.blocmondetv26.veenem`)

Ce document récapitule les étapes exactes requises sur la console Google Play pour finaliser la publication publique de l'application Android.

---

### ÉTAPE 1 : PRÉREQUIS DU COMPTE DÉVELOPPEUR GOOGLE
1. Disposer d'un compte développeur Google Play Console actif (frais unique de 25 $ auprès de Google).
2. Valider l'identité de l'organisation ou du développeur (BlocMonde TV 26 / Ouedraogo Alassane).

---

### ÉTAPE 2 : GÉNÉRATION DU FICHIER AAB (ANDROID APP BUNDLE)
Dans votre environnement de développement local ou CI/CD :
```bash
# 1. Installer l'outil officiel Google Bubblewrap (si ce n'est pas déjà fait)
npm install -g @bubblewrap/cli

# 2. Générer le projet Android à partir du fichier twa-manifest.json configuré
bubblewrap build

# Le fichier de production généré : app-release-bundle.aab
```

---

### ÉTAPE 3 : SIGNATURE NUMÉRIQUE (KEYSTORE)
Pour garantir la sécurité et l'authenticité de l'application sur le Play Store :
- Conserver précieusement le fichier `android.keystore` généré lors du premier build.
- Ne jamais partager les mots de passe de clé en clair.
- Récupérer l'empreinte SHA-256 du certificat de signature Google Play pour l'associer au fichier `/.well-known/assetlinks.json`.

---

### ÉTAPE 4 : CRÉATION DE LA FICHE SUR GOOGLE PLAY CONSOLE
1. Cliquer sur **Créer une application**.
2. **Nom** : `VEENEM — BlocMonde TV 26`
3. **Langue par défaut** : Français (fr-FR).
4. **Type** : Application (Gratuite).
5. Remplir les sections obligatoires :
   - **Politique de confidentialité** : `https://ais-pre-wybs2rhcvv3t2k7himw26h-148251399741.europe-west2.run.app/privacy.html`
   - **Accès aux applications** : Toutes les fonctionnalités sont disponibles sans restriction spéciale.
   - **Annonces** : Déclarer "Non, mon application ne contient pas d'annonces".
   - **Contenu généré par l'IA** : Déclarer la conformité à la politique Google Play Generative AI (modération active et bouton de signalement citoyen).
   - **Sécurité des données (Data Safety)** : Remplir conformément à la section 4 de `PLAY_STORE_LISTING.md`.

---

### ÉTAPE 5 : IMPORT DU FICHIER AAB & PUBLICATION
1. Créer une version de production (Production Track).
2. Uploader le fichier `app-release-bundle.aab`.
3. Valider la publication et soumettre à l'examen de Google (délai moyen : 2 à 5 jours ouvrés).
