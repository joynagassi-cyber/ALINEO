# Déploiement Free, APK Android et installateur Windows

## Architecture de production

Le blueprint [`../render.yaml`](../render.yaml) déclare deux services Render Free :

- `alineo-api`, l’API Node/Hono;
- `alineo-web`, l’export Expo Web statique.

Render Free ne fournit pas de disque persistant. L’API écrit donc ses enregistrements dans PostgreSQL Supabase (`DATABASE_URL`) et ses PDF dans le bucket Supabase Storage privé `alineo-files` (`FILE_STORAGE=supabase`). `/tmp/alineo` n’est qu’un espace de travail temporaire. La base PGlite locale et `FILE_STORAGE=local` conviennent au développement, pas à la conservation de données sur Render Free.

Le worker navigateur privé, son profil persistant et le bac à sable ordinateur ne sont volontairement pas déclarés dans ce blueprint. `COMPUTER_ENABLED=false`; sans `BROWSER_WORKER_URL` et `WORKER_TOKEN`, le backend présente ces capacités comme non configurées. Ne remplacez pas cela par un dossier local sur Render.

### Avant le premier déploiement

1. Dans le SQL Editor du projet Supabase, appliquer dans l’ordre les migrations `apps/alineo/supabase/migrations/20261127204944_create_private_records.sql`, puis `apps/alineo/supabase/migrations/20261128000000_create_private_file_bucket.sql`.
2. Vérifier dans Storage que `alineo-files` est privé, limité aux PDF et à 10 Mio par objet.
3. **Si un service Render Standard contient déjà des PDF, ne le rétrogradez pas et ne détachez pas son disque avant la migration.** Déployez d’abord le code de stockage sur le service actuel, gardez son ancien `DATA_DIR` monté et configurez-y `DATABASE_URL`, `FILE_STORAGE=supabase`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` et une `TOKEN_ENCRYPTION_KEY` valide. Dans un shell du service qui voit encore le disque, exécutez `pnpm migrate:files -- --dry-run`, puis `pnpm migrate:files`. Le script copie, compare et relit chaque PDF dans le bucket; il ne supprime jamais la copie source. Vérifiez le résultat et l’ouverture de fichiers avant de retirer le disque.
4. Créer ensuite les services Free depuis `apps/alineo/render.yaml`. Renseigner les variables marquées `sync: false` dans l’invite Render :
   - `DATABASE_URL` : URL PostgreSQL de Supabase. Garder le chiffrement TLS exigé par Supabase et utiliser le pooler si le mode de connexion du projet le recommande.
   - `SUPABASE_URL` et `SUPABASE_PUBLISHABLE_KEY` : paire publique nécessaire à Supabase Auth;
   - `SUPABASE_SERVICE_ROLE_KEY` : clé serveur uniquement, utilisée pour Storage privé;
   - `TOKEN_ENCRYPTION_KEY` : valeur persistante créée une fois avec `openssl rand -base64 32`; ne pas la régénérer entre redéploiements;
   - `CPK_INTELLIGENCE_API_KEY` et la clé du fournisseur de modèle sélectionné (`OPENAI_API_KEY` dans le blueprint initial);
   - les secrets Google/Composio facultatifs seulement si ces connecteurs doivent être activés.
5. Après création, vérifier `GET https://<API Render>/api/health`. Le champ `persistence` doit indiquer `records: "postgres"` et `files: "supabase"`. Ce contrôle est un diagnostic de configuration, pas un test complet de Storage ni de l’authentification.
6. Dans Supabase Auth et la console Google, ajouter les URL et redirect URI HTTPS réelles. Configurer un SMTP de production avant d’ouvrir les inscriptions.

La clé `service_role`, les identifiants PostgreSQL, le secret OAuth, la clé modèle et `TOKEN_ENCRYPTION_KEY` ne doivent jamais entrer dans `EXPO_PUBLIC_*`, le client, un binaire mobile/desktop ou le dépôt. Les identifiants de base et `service_role` déjà exposés dans des sorties antérieures doivent être renouvelés avant la mise en production.

### Limites du niveau gratuit

L’API peut dormir puis démarrer à froid; le premier appel après une période inactive peut être lent. Les services Free n’offrent pas un worker privé permanent ni un disque local persistant. Le worker de tâches est exécuté dans le processus API et conserve son état dans PostgreSQL; son polling est ralenti à 5 secondes (`TASK_POLL_INTERVAL_MS`) pour limiter les requêtes de fond sur le niveau gratuit. Un arrêt pendant un effet externe peut demander une vérification manuelle; les actions Google restent soumises à leur étape de validation. La disponibilité, les quotas et les éventuelles règles de pause de Supabase sont distincts du plan Render.

## APK Android installable

L’application utilise l’identifiant `app.alineo.mobile`. `apps/alineo/apps/mobile/eas.json` fournit un profil EAS interne `apk`; il ne s’agit pas du profil Play Store (`app-bundle`). La valeur publique `EXPO_PUBLIC_API_URL` doit viser l’API Render, jamais un secret. La valeur par défaut du profil est `https://alineo-api.onrender.com`; si Render attribue une autre URL, la remplacer dans `apps/alineo/apps/mobile/eas.json`.

Après avoir lié l’app à un projet Expo/EAS et configuré les identifiants de signature Android EAS :

```sh
cd apps/alineo
corepack pnpm --dir apps/mobile build:apk
```

EAS CLI demande une session Expo et un projet EAS lié. Aucun identifiant EAS ni keystore de distribution n’est stocké dans ce dépôt.

Une alternative reproductible ne nécessitant pas de compte EAS est le workflow GitHub Actions [Android APK](../../../.github/workflows/android-apk.yml). Une exécution manuelle accepte l’URL de l’API; le job préconstruit le projet natif et produit un `app-debug.apk` signé avec la clé de debug, installable en sideload. Téléchargez `alineo-android-apk` dans les artefacts de l’exécution. Cette signature convient à l’installation de test, pas à Google Play ni aux mises à jour distribuées avec une clé de publication permanente.

## Installateur Electron Windows

`apps/alineo/desktop` est une coque Electron sécurisée qui ouvre l’application Web hébergée (pas un second backend local). Elle désactive l’intégration Node dans la page, active l’isolation de contexte et n’autorise la navigation intégrée que sur l’origine configurée. Le domaine par défaut est `https://alineo-web.onrender.com`; adaptez `DEFAULT_WEB_URL` dans `apps/alineo/desktop/main.cjs` si le domaine Render est différent. En développement, `ALINEO_WEB_URL` peut remplacer cette valeur.

Pour construire sur Windows :

```powershell
cd apps/alineo/desktop
npm ci
npm run build:win
```

Le fichier `apps/alineo/desktop/release/Alineo-Setup-0.1.0-x64.exe` est un installateur NSIS avec choix du dossier d’installation et raccourcis Bureau/Menu Démarrer. Le workflow [Windows installer](../../../.github/workflows/desktop-windows.yml) exécute le build sur un runner Windows et publie l’EXE en artefact GitHub Actions. Le binaire doit être signé avec un certificat de signature de code avant une distribution publique; sans cela Windows peut afficher SmartScreen.

## Vérifications backend

Les routes, services et adaptateurs existent déjà pour les sessions, l’espace de travail, les actions approuvées, Google, la recherche, les fichiers PDF, les tâches, le navigateur et l’ordinateur. Cette configuration ne signifie pas que les comptes fournisseurs sont connectés : utiliser `/api/health`, les tests et les paramètres serveur, sans exposer les secrets côté client.

```sh
cd apps/alineo
pnpm exec tsc --noEmit
pnpm exec tsx --import ./tests/setup.ts --test --test-concurrency=1 \
  tests/config.test.ts tests/auth-startup.test.ts tests/files-storage.test.ts tests/api.test.ts
pnpm exec biome check .
pnpm build:server
pnpm build:web
```

Les tests de stockage Supabase simulent l’API HTTP : ils valident l’isolation propriétaire, le chemin privé, l’idempotence et l’absence de fuite de la clé, mais ne remplacent pas un test avec le vrai projet Supabase après déploiement.
