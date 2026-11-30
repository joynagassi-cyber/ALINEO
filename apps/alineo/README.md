# Alineo

Application Expo/React Native de Alineo pour le web, iOS et Android. Le client, l’API Hono, le worker et les paquets partagés vivent sous ce dossier. L’ancienne application React/Vite est archivée dans [`../../archive/legacy-alineo-vite/`](../../archive/legacy-alineo-vite/) et n’est pas utilisée par les scripts de cette application.

Le mode `sample` reste le défaut local : données fictives et aucune clé de modèle nécessaire. Sans configuration, aucune connexion OAuth externe n’est activée. La télémétrie runtime CopilotKit est désactivée par défaut en modes `sample` et `live`; activez-la uniquement avec `COPILOTKIT_TELEMETRY_DISABLED=false`. Voir [`docs/TELEMETRY.md`](docs/TELEMETRY.md). Composio fournit un catalogue de services dynamique, avec une sélection de connecteurs vedettes et une recherche dans les toolkits retournés par le projet; la connexion reste conditionnée par la prise en charge d’une authentification Composio ou par un auth-config serveur. En mode modèle, l’assistant reçoit uniquement des outils Composio en lecture seule pour les comptes actifs du propriétaire.

## Démarrage

Prérequis : Node.js `>=22.22.3` et pnpm `11.19.0`.

```sh
npx --yes pnpm@11.19.0 install --frozen-lockfile
npx --yes pnpm@11.19.0 dev
```

Dans un second terminal, depuis ce répertoire :

```sh
npx --yes pnpm@11.19.0 dev:web
```

Ouvrir `http://localhost:8081`. L’API sample écoute en local sur `127.0.0.1:8787`; le web relaie `/api` sur la même origine. Le développement mobile utilise `npx --yes pnpm@11.19.0 dev:mobile` et nécessite un client Expo approprié ainsi que les toolchains natives.

## Modèles et clés

L’ordre du sélecteur Alineo est Agnes AI, OpenRouter, Google, Groq, ZenMux. Le choix de modèle est privé à chaque compte Alineo et peut être rétabli au modèle serveur. Les clés fournisseur ne sont jamais saisies dans l’application : configurez-les dans l’environnement serveur. Les identifiants, URL compatibles, modèles Google dont le niveau gratuit a été vérifié, limites et droits des marques sont décrits dans [`docs/PROVIDER-MODELS.md`](docs/PROVIDER-MODELS.md).

Le modèle sélectionné s’applique au chat et au travail délégué lorsque le serveur est lancé avec `AGENT_BACKEND=model`. Les catalogues et quotas des fournisseurs évoluent; Alineo ne promet ni gratuité permanente ni disponibilité d’un identifiant.

## Connexions Composio

Le serveur charge jusqu’à 1000 toolkits du projet Composio (cache de 10 minutes), met en avant 30 services courants — dont Slack, Microsoft Teams, Jira, Asana, Airtable et Salesforce — et permet de rechercher dans le catalogue chargé. Pour l’activer, définissez `COMPOSIO_API_KEY` dans l’environnement **serveur**; le blueprint Render demande cette variable. Composio gère l’authentification pour les toolkits où cette capacité est proposée. Certains nécessitent un auth-config propre au projet : dans ce cas, ajoutez son identifiant à `COMPOSIO_AUTH_CONFIGS_JSON` (format et exemple dans [`.env.example`](.env.example)); cette variable reste facultative. Alineo vérifie que chaque auth-config explicite appartient au toolkit demandé, utilise un identifiant utilisateur haché et ne renvoie ni clé Composio ni jeton fournisseur au client. Les toolkits sans méthode d’authentification prise en charge restent visibles dans le catalogue, mais ne peuvent pas lancer une connexion. Choisissez des permissions OAuth minimales dans Composio.

L’assistant ne reçoit des outils que si le compte Composio est actif, non désactivé, associé au propriétaire Alineo authentifié et associé à un toolkit du catalogue. Les connexions multiples actives d’un même toolkit ne sont pas utilisées tant que l’utilisateur n’en laisse qu’une seule active. Les schémas sont filtrés côté serveur : seuls les outils marqués en lecture seule sont proposés; les écritures Composio, le proxy, le sandbox et la gestion de connexions ne sont pas exposés. Le nombre de toolkits et d’outils par session ainsi que la taille des schémas et résultats sont bornés, et les champs sensibles sont retirés avant de retourner au modèle. Les actions externes prises en charge par Alineo continuent d’utiliser leur parcours de préparation et d’approbation dans l’application.

Le SDK nécessite Node.js `>=22.22.3`; Render est configuré sur `22.22.3`. Les tests utilisent un fournisseur simulé : aucun compte réel, appel OAuth réel ou test d’exécution Composio fournisseur n’a été utilisé.

## Recherche web

`search_web` est activé pour l’agent modèle et ses tâches déléguées; Parallel reste le fournisseur par défaut. Pour utiliser Tavily, définissez `WEB_SEARCH_PROVIDER=tavily` sur l’API et le worker. Sans `TAVILY_API_KEY`, l’adaptateur envoie l’en-tête keyless documenté par Tavily; avec une clé, elle reste côté serveur. Une invocation envoie uniquement les requêtes à Tavily, jusqu’à cinq requêtes séquentielles. Les requêtes de recherche sont des données externes et peuvent révéler le sujet recherché au fournisseur. `WEB_SEARCH_ENABLED=false` désactive l’outil. Jina AI et Exa sont seulement des icônes, pas des adaptateurs intégrés. Voir [`docs/EXTERNAL_DATA_SOURCES.md`](../../docs/EXTERNAL_DATA_SOURCES.md) pour les pistes non intégrées et leurs conditions.

## Supabase et Render Free

Le projet Supabase Alineo distinct est sur le plan Free, en région `eu-west-2`. Le schéma `public.records` utilise RLS et les identifiants utilisateurs comme propriétaire. Le blueprint [`render.yaml`](render.yaml) déclare une API Node et un site statique **Free**; il n’est pas encore déployé. Render Free n’a pas de disque persistant : le blueprint place donc les enregistrements dans PostgreSQL et les PDF dans le bucket privé Supabase Storage. PGlite et les fichiers locaux restent les valeurs de développement, pas une solution de persistance Render.

Avant de créer les services, réconcilier l’historique de migrations distant avec les fichiers suivis et n’appliquer que les versions confirmées manquantes; la divergence constatée est détaillée dans [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). Dans les invites Render, configurer `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, la clé `SUPABASE_SERVICE_ROLE_KEY` réservée au serveur, `CPK_INTELLIGENCE_API_KEY`, une clé modèle comme `OPENAI_API_KEY`, puis une clé stable `TOKEN_ENCRYPTION_KEY` générée avec `openssl rand -base64 32`. Le blueprint utilise `RENDER_EXTERNAL_URL` pour former l’URL de l’API; ses origines et l’URL publique du site sont liées entre services. Ne mettez jamais la clé `service_role`, la clé modèle ou la clé de chiffrement dans `EXPO_PUBLIC_*`, l’APK ou l’installateur Electron.

Le stockage PDF Render se sélectionne avec `FILE_STORAGE=supabase`; le bucket privé `alineo-files` limite chaque PDF à 10 Mio. La clé de signature des liens est dérivée de la clé de chiffrement stable, ce qui évite de perdre les liens à chaque redémarrage. Les volumes de navigateur et ordinateur ne sont pas inclus dans l’offre Free : le blueprint laisse ces capacités indisponibles plutôt que de stocker leurs profils sur le disque éphémère. Les services Free peuvent démarrer à froid; les premières requêtes peuvent être lentes. Les quotas, l’éventuelle mise en pause et la disponibilité du projet Supabase sont indépendants de Render.

Le blueprint Render n’est pas déployé. Avant la mise en production, vérifier les migrations, les redirect URI, l’URL publique, les permissions et le SMTP. Voir [le guide de déploiement et de builds natifs](docs/DEPLOYMENT.md).

## Vérifications

```sh
npx --yes pnpm@11.19.0 exec tsc --noEmit
npx --yes pnpm@11.19.0 --dir apps/mobile run typecheck
npx --yes pnpm@11.19.0 exec biome check .
npx --yes pnpm@11.19.0 test
npx --yes pnpm@11.19.0 build:server
npx --yes pnpm@11.19.0 build:web
```

Les tests et builds automatisés utilisent des services simulés; ils ne prouvent ni l’état d’un déploiement, ni l’accès réel aux comptes fournisseurs, ni une certification de sécurité.

## Provenance et identité de marque

Alineo est la seule marque produit. Le code conserve des identifiants de compatibilité nécessaires aux anciennes installations et aux données déjà chiffrées; ils ne sont pas des marques de l’interface. Les attributions et la licence MIT du socle source sont consignées dans [`../../docs/SECURITY_REVIEW.md`](../../docs/SECURITY_REVIEW.md), et les licences de composants mobiles dans `apps/mobile/third-party-licenses/`.
