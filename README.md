# Alineo

**Alineo est le produit de ce dépôt.** L’application active Expo/React Native (web, iOS et Android) se trouve dans [`apps/alineo/`](apps/alineo/). L’ancienne application React/Vite est conservée séparément dans [`archive/legacy-alineo-vite/`](archive/legacy-alineo-vite/) et n’est pas active. La provenance et les obligations de licence du socle open source sont documentées dans la [revue de sécurité](docs/SECURITY_REVIEW.md).

## Application active

Alineo rassemble le chat, l’activité, les idées, les objectifs, les apps et les espaces de travail. Le mode local `sample` utilise des exemples fictifs; il ne se connecte pas à vos comptes externes et ne contacte aucun fournisseur de modèles. Les intégrations marquées « à venir » sont des interfaces de préparation, pas des connexions OAuth actives.

En mode `model`, le sélecteur de l’espace prend en charge, dans cet ordre, **Agnes AI, OpenRouter, Google, Groq et ZenMux**. Les clés restent dans l’environnement serveur, jamais dans le client ou les préférences. Les identifiants suivent le catalogue de chaque fournisseur; les modèles Google auxquels AI Studio indiquait un tarif Free Tier nul ont été vérifiés le 23 novembre 2026, comme instantané seulement. Les limites, l’éligibilité, les prix et la disponibilité peuvent varier. Voir [`apps/alineo/docs/PROVIDER-MODELS.md`](apps/alineo/docs/PROVIDER-MODELS.md).

## Lancer le web local

Prérequis : Node.js `>=22` et pnpm `11.19.0`. Depuis la racine du dépôt :

```sh
cd apps/alineo
npx --yes pnpm@11.19.0 install --frozen-lockfile
npx --yes pnpm@11.19.0 dev
```

Dans un autre terminal, depuis le même répertoire :

```sh
npx --yes pnpm@11.19.0 dev:web
```

Le web local est servi sur le port 8081 et l’API sample sur `127.0.0.1:8787`; le web utilise le proxy de même origine `/api`. Les données du mode `sample` sont fictives. Le développement natif requiert les toolchains iOS/Android et le client Expo configuré.

Contrôles depuis `apps/alineo/` :

```sh
npx --yes pnpm@11.19.0 exec tsc --noEmit
npx --yes pnpm@11.19.0 --dir apps/mobile run typecheck
npx --yes pnpm@11.19.0 lint
npx --yes pnpm@11.19.0 build:server
npx --yes pnpm@11.19.0 build:web
```

## Identité et déploiement

[`docs/ALINEO_IMPLEMENTATION.md`](docs/ALINEO_IMPLEMENTATION.md) est l’unique source opérationnelle pour l’état courant et les prochaines étapes; les documents PAOS listés plus bas restent des exigences de sûreté et un historique, pas un statut concurrent. Le projet Supabase Alineo (`eu-west-2`, Free) est actif et le blueprint Render existe, mais il n’est **pas déployé**. `apps/alineo/render.yaml` indique un service API Free; il ne s’agit pas d’un plan `standard`.

Le blueprint Render n’est pas déployé. Avant la production, vérifier l’URL publique, l’isolation, les permissions, les migrations et les limites des fournisseurs.

- [État d’implémentation Alineo](docs/ALINEO_IMPLEMENTATION.md)
- [Modèles et fournisseurs](apps/alineo/docs/PROVIDER-MODELS.md)
- [Direction fonctionnelle du hub](docs/AGENT_HUB_DIRECTION.md)
- [Décisions et garde-fous](docs/DECISIONS.md)
- [Sécurité et provenance du socle](docs/SECURITY_REVIEW.md)
- [Cahier PAOS historique](docs/PERSONAL_AGENTIC_OS_SPEC.md)
- [Architecture PAOS historique](docs/TECHNICAL_DESIGN.md)
- [Backlog Lot 1 historique](docs/LOT_1.md)
- [Méthode UX/UI](docs/UX_UI_PLAYBOOK_CROSSWALK.md)

Les spécifications PAOS restent des sources d’exigences et d’historique pour Alineo, pas des applications distinctes. Les prototypes sous `prototype/` sont historiques et ne constituent ni une intégration active, ni un déploiement de production.
