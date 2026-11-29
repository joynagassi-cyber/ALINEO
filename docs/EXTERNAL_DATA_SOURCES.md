# Recherche web et sources de données externes

**État au 23 novembre 2026.** Cette note distingue les appels réellement intégrés, les tests sur des serveurs fictifs et les pistes documentées. Aucun appel API réel ni test de quotas n’a été effectué dans ce lot.

## Recherche web déjà intégrée

`search_web` reste un outil unique utilisé par la conversation native et les tâches déléguées. Il accepte 1 à 5 requêtes, normalise les URLs/extraits et traite les réponses externes comme des données non fiables.

| Fournisseur | État | Configuration / données envoyées |
|---|---|---|
| Parallel | **Intégré, fournisseur par défaut** | `WEB_SEARCH_PROVIDER=parallel`; utilise le MCP Parallel existant. L’objectif et les requêtes sont transmis au service. |
| Tavily | **Intégré en option** | `WEB_SEARCH_PROVIDER=tavily`. Sans `TAVILY_API_KEY`, l’appel utilise le mode keyless documenté par Tavily; avec une clé serveur, il envoie un Bearer token. Seules les requêtes sont envoyées, une requête HTTP par item, séquentiellement (maximum cinq). |
| Jina AI | **Icône uniquement** | Aucun appel de recherche Jina ni configuration de clé n’est intégré. |
| Exa | **Icône uniquement** | Aucun appel de recherche Exa ni configuration de clé n’est intégré. |

Parallel demeure le choix par défaut pour ne pas remplacer silencieusement le service déjà utilisé. Le choix Tavily est explicite et commun à l’API et au processus worker : configurez les mêmes variables dans les deux. Le mode keyless est annoncé comme gratuit mais limité; la page Tavily documente également une clé gratuite avec 1 000 crédits mensuels et un passage du keyless au Bearer sans changement de schéma. Ces conditions n’ont pas été vérifiées par appel live. Voir la [référence Search](https://docs.tavily.com/documentation/api-reference/endpoint/search) et la page [Keyless](https://docs.tavily.com/documentation/keyless).

Les tests de l’adaptateur Tavily utilisent un serveur HTTP local fictif : ils vérifient la normalisation des résultats, l’authentification, la limite de réponse, les erreurs et les redirections. Ils ne prouvent ni la disponibilité de l’API, ni les quotas, ni l’éligibilité commerciale du projet.

## Pistes à décider avant intégration

| Source | Accès et obligations documentés | Évaluation pour Alineo |
|---|---|---|
| Wikipedia / MediaWiki | L’API de recherche MediaWiki est disponible sans clé pour les recherches publiques. Wikimedia demande un User-Agent identifiant l’application et un contact, ainsi que le respect des limites et de `Retry-After`; ses recommandations 2026 demandent de limiter la concurrence. Le texte Wikipedia est principalement sous CC BY-SA 4.0 (et parfois GFDL) : une reprise d’extraits doit préserver l’attribution/lien et respecter le partage à l’identique si du texte est redistribué. Sources : [Action API search](https://www.mediawiki.org/wiki/API:Query), [limites](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits), [droits de réutilisation](https://en.wikipedia.org/wiki/Wikipedia:Copyrights). | **Candidat raisonnable**, à ajouter comme source spécialisée/complémentaire plutôt qu’à remplacer d’emblée la recherche générale. Limiter les requêtes, afficher le lien et la mention d’origine. Aucun connecteur ajouté. |
| Wikidata | Données publiques sous CC0; l’attribution est encouragée. Le service SPARQL a des limites de temps et de traitement, demande un User-Agent identifiable et peut répondre 429. Sources : [accès aux données](https://www.wikidata.org/wiki/Wikidata:Data_access), [manuel du service SPARQL](https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual). | **Candidat raisonnable pour des faits structurés**, mais le SPARQL nécessite des requêtes très ciblées et des limites strictes. À distinguer de la recherche d’articles Wikipedia. Non intégré. |
| Open-Meteo | La formule publique sans clé est réservée à un usage non commercial; les conditions publient des plafonds de 10 000 appels/jour, 5 000/heure et 600/minute, et demandent l’attribution CC BY 4.0. L’usage commercial requiert un plan payant. Source : [conditions et tarifs](https://open-meteo.com/en/terms). | **Bon candidat pour la météo**, sous réserve de confirmer le statut commercial du produit et le plan applicable. À exposer comme outil météo distinct de `search_web`, avec fuseau, unités et localisation clairement confirmés. Non intégré. |
| Alpha Vantage | Clé API requise. La page d’assistance annonce, pour la plupart des jeux de données gratuits, 25 requêtes/jour; les projets open source ou éducatifs vérifiés peuvent avoir d’autres conditions. Sources : [FAQ officielle](https://www.alphavantage.co/support/), [documentation](https://www.alphavantage.co/documentation/). | **Option finance à faible quota gratuit**; vérifier les droits de marché, la latence et les limites de redistribution avant d’afficher des cotations. Non intégré. |
| Finnhub | Clé API requise. Le tarif Free affiche 60 appels/minute et une licence « Personal Use »; les droits et la fraîcheur varient selon le marché et l’endpoint. Sources : [tarifs](https://finnhub.io/pricing), [limites](https://finnhub.io/docs/api/rate-limit). | **Option finance alternative**, potentiellement plus pratique pour un usage personnel à faible volume, mais le tarif gratuit ne signifie pas droit d’usage commercial ou de redistribution. Choix laissé ouvert. Non intégré. |
| Open Library | API JSON publique à faible volume; la documentation indique 1 requête/s par défaut et 3/s avec un User-Agent identifié et un contact. Elle précise que l’API n’est pas destinée à servir de backend à des services tiers à fort trafic. Source : [API et règles d’usage](https://openlibrary.org/developers/api). | **Option livre ouverte pour une recherche humaine à faible volume**, avec User-Agent de contact et cache prudent. À éviter comme backend de catalogue à fort trafic. Non intégré. |
| Google Books | L’API de volumes permet la recherche `GET /volumes?q=…`. Pour des données publiques, la documentation demande une clé API qui identifie le projet et son quota; les bibliothèques personnelles requièrent OAuth. Sources : [utilisation et identification](https://developers.google.com/books/docs/v1/using), [liste/recherche de volumes](https://developers.google.com/books/docs/v1/reference/volumes/list). | **Option livre alternative** si une clé Google et son quota sont acceptés; meilleure couverture potentielle à évaluer par requêtes réelles. Non intégré. |

### Choix encore ouverts

- Aucun choix n’est arrêté entre Alpha Vantage et Finnhub, ni entre Open Library et Google Books.
- Wikipedia/Wikidata et Open-Meteo sont des pistes, pas des intégrations livrées.
- Jina AI et Exa ont uniquement reçu des mappings d’icônes; leur API n’est pas utilisée.
- Ne pas considérer des quotas affichés comme permanents : les plans et conditions des fournisseurs évoluent. Avant une intégration live, vérifier les termes en vigueur, les licences des données, les règles de conservation/cache, le budget, le traitement des clés et le comportement sur 401/403/429.
