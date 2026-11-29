# Fournisseurs et sélection de modèles Alineo

**Vérification des offres Google : 23 novembre 2026 (UTC).** Les fournisseurs, identifiants de modèles, droits d’accès, prix et limites changent. Les statuts ci-dessous sont un instantané des pages officielles consultées à cette date, pas une promesse de disponibilité ou de quota pour un compte donné.

## Ordre et configuration serveur

Le sélecteur affiche exactement cet ordre préféré :

1. **Agnes AI** — identifiant modèle au format `agnes/<model-id>`; exemple documenté `agnes/agnes-3.0-flash`.
2. **OpenRouter** — `openrouter/<provider>/<model-id>`; le reste de l’identifiant peut contenir des `/`.
3. **Google Gemini** — `google/<model-id>`.
4. **Groq** — `groq/<model-id>`.
5. **ZenMux** — `zenmux/<provider>/<model-id>`.

Seul le nom de la variable d’environnement et un booléen de présence de clé sont envoyés au client. Les valeurs des clés ne quittent jamais le serveur. Les préférences de modèle sont conservées par propriétaire dans `model-settings`; elles s’appliquent au chat et aux tâches déléguées quand `AGENT_BACKEND=model`. Le modèle `MODEL` est utilisé tant que le compte n’a pas enregistré de préférence. Le mode `sample` ne contacte aucun fournisseur.

| Fournisseur | Clé serveur | Base URL par défaut | Base URL optionnelle |
| --- | --- | --- | --- |
| Agnes AI | `AGNES_API_KEY` | `https://apihub.agnes-ai.com/v1` | `AGNES_BASE_URL` |
| OpenRouter | `OPENROUTER_API_KEY` | `https://openrouter.ai/api/v1` | `OPENROUTER_BASE_URL` |
| Google Gemini | `GOOGLE_API_KEY` | endpoint Gemini API officiel | `GOOGLE_GENERATIVE_AI_BASE_URL` |
| Groq | `GROQ_API_KEY` | `https://api.groq.com/openai/v1` | `GROQ_BASE_URL` |
| ZenMux | `ZENMUX_API_KEY` | `https://zenmux.ai/api/v1` | `ZENMUX_BASE_URL` |

Les quatre fournisseurs non Google sont branchés sur l’adaptateur OpenAI-compatible de TanStack AI en format Chat Completions. Google utilise son adaptateur Gemini. OpenAI et Anthropic restent compatibles avec l’ancien préfixe `openai/` ou `anthropic/`, mais ne font pas partie des cinq choix ordonnés ci-dessus.

Alineo ne récupère pas automatiquement les catalogues distants : l’administrateur doit confirmer l’identifiant exact et l’accès au compte du fournisseur. « Clé présente » ne signifie pas que cette clé fonctionne, qu’un modèle précis est activé, ni qu’il est gratuit.

## Modèles Google observés gratuits dans AI Studio

La tarification officielle consultée indiquait une **entrée et une sortie à 0 USD par jeton pour le Free Tier** des identifiants suivants :

| Identifiant exact | État indiqué par la documentation modèle | Remarque |
| --- | --- | --- |
| `gemini-3.8-flash` | Stable | Flash récent |
| `gemini-3.6-flash` | Stable | Génération précédente |
| `gemini-3.5-flash-lite` | Stable | Faible latence / tâches légères |
| `gemini-3.1-flash-lite` | Stable | Faible latence / tâches légères |
| `gemini-3-flash-preview` | Preview | Accès aperçu; disponibilité susceptible de changer |

Les pages modèle et prix officielles mentionnées ici :

- [Tarification Gemini AI Studio](https://aistudio.google.com/docs/pricing)
- [Gemini 3.8 Flash](https://aistudio.google.com/docs/models/gemini-3.8-flash)
- [Gemini 3.6 Flash](https://aistudio.google.com/docs/models/gemini-3.6-flash)
- [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)
- [Gemini 3.1 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite)
- [Gemini 3 Flash Preview](https://aistudio.google.com/docs/models/gemini-3-flash-preview)
- [Limites de débit Gemini](https://ai.google.dev/gemini-api/docs/rate-limits)

**Gratuit ne signifie ni illimité, ni garanti pour chaque région/projet, ni adapté à des données sensibles.** Google applique des limites variables par projet. La page indique que les données de l’offre gratuite peuvent être utilisées pour améliorer les produits Google; les conditions de l’offre payante sont différentes. Vérifier dans Google AI Studio les modèles réellement visibles, l’éligibilité et les conditions avant chaque usage. Les fonctions de grounding et d’autres outils peuvent avoir une disponibilité ou une facturation distincte. La grille tarifaire payante prévoit aussi des changements au 1er janvier 2027 : reconsulter les pages officielles.

L’interface préremplit Google sur `gemini-3.8-flash` et offre ces identifiants comme suggestions; l’utilisateur peut saisir un autre modèle Gemini. Alineo ne mémorise ni quota ni prix fixe.

## Agnes AI : ne pas confondre essai et gratuité générale

La documentation Agnes publie `agnes-3.0-flash` et les prix catalogue de **$0.05 / 1M tokens d’entrée**, **$0.15 / 1M tokens de sortie**, avec **$0.005 / 1M tokens d’entrée en cache**. Le tarif « Angel User Trial » à zéro dépend de l’éligibilité et n’est pas une offre gratuite universelle.

- [Documentation Agnes 3.0 Flash](https://agnes-ai.com/en/docs/agnes-30-flash)
- [Tarification Agnes](https://agnes-ai.com/en/docs/agnes-30-flash#pricing)
- [Assets du modèle Agnes publiés sur Hugging Face](https://huggingface.co/Agnes-AI/Agnes-3.0-Flash/tree/main/assets)

## Logos, marques et limites d’usage

Les logos identifient uniquement le fournisseur ciblé; ils ne signifient ni partenariat, ni certification, ni parrainage. Les marques restent la propriété de leurs détenteurs. Les licences de code ou métadonnées CC0 des paquets d’icônes ne constituent pas automatiquement une licence de marque.

| Fournisseur | Asset affiché | Source / règle vérifiée |
| --- | --- | --- |
| Agnes AI | SVG thème clair/sombre depuis `@zenmux/icons@0.1.4` | Le [dépôt officiel d’icônes ZenMux](https://github.com/ZenMux/zenmux-icons) inclut le mark Agnes et ses variantes. L’asset et le NOTICE sont conservés avec les attributions; le MIT du paquet ne concède pas les droits de marque d’Agnes. Le sélecteur l’affiche uniquement pour reconnaître le fournisseur. |
| OpenRouter | Glyphe officiel en variantes claires/sombres | [Page officielle des assets OpenRouter](https://openrouter.ai/brand) : ne pas étirer, recolorer ou remixer. Alineo conserve les formes et coloris publiés, sans suggérer d’affiliation. |
| Google Gemini | Mark multicolore Gemini depuis `thesvg@4.0.16` | [Google Brand Resource Center](https://about.google/brand-resource-center/brand-elements/) et [règles de marque](https://about.google/brand-resource-center/rules/): le mark sert à identifier le fournisseur et ne suggère ni soutien ni affiliation. Vérifier les conditions en vigueur avant publication commerciale. |
| Groq | Mark depuis `thesvg@4.0.16` | [Politique de marque Groq](https://groq.com/trademark-policy) : elle demande une autorisation écrite préalable pour afficher son logo dans une UI. Le mark est présent dans le sélecteur à la demande de l’utilisateur pour reconnaître Groq; aucune autorisation n’est documentée ici et aucune conformité juridique n’est revendiquée. |
| ZenMux | SVG thème clair/sombre depuis `@zenmux/icons@0.1.4` | Le [dépôt officiel ZenMux Icons](https://github.com/ZenMux/zenmux-icons) publie les variantes utilisées. Son [`NOTICE`](https://github.com/ZenMux/zenmux-icons/blob/main/NOTICE) précise que le MIT ne concède pas les droits de marque des tiers. L’icône identifie seulement le fournisseur, sans suggérer d’affiliation. |

Les cinq logos sont affichés près des noms dans le sélecteur pour faciliter la reconnaissance des fournisseurs; ils ne représentent ni partenariat, ni certification, ni approbation. Les licences d’assets ne valent pas autorisation de marque et aucun audit juridique n’est revendiqué.
