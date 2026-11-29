# Bibliothèque de connaissances privée (RAG)

Alineo branche la bibliothèque spirituelle déjà installée dans le projet Supabase choisi pour l’application. L’intégration ne crée pas de schéma alternatif et ne modifie ni les IDs ni les métadonnées des chunks.

## Configuration serveur

Dans l’environnement **serveur** Alineo, configurez `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` pour le même projet que la table privée `public.kb_chunks`. Ne copiez jamais la clé `service_role` dans `EXPO_PUBLIC_*`, le bundle web/mobile, le navigateur ou un fichier suivi par Git. `KNOWLEDGE_BASE_ENABLED=false` désactive le branchement sans supprimer les données.

Le service n’est considéré configuré que si l’option n’est pas désactivée et que les deux valeurs serveur sont présentes. La route authentifiée `GET /api/knowledge` ne renvoie que l’état et le catalogue déduit des métadonnées; elle ne renvoie pas la clé ni les contenus des livres. Les routes de recherche sont protégées par la session Alineo.

Le premier appel de recherche charge à la demande le port ONNX Xenova de `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`. Le serveur a besoin d’un accès réseau au dépôt de modèle lors du premier chargement, sauf si son cache Transformers est déjà peuplé. Le modèle reste côté serveur : le navigateur ne contacte ni Supabase ni un fournisseur d’embeddings.

## Recherche et réponses

- Embeddings de requête : modèle multilingue indiqué ci-dessus, mean pooling, normalisation activée, exactement 384 dimensions; le serveur rejette un vecteur qui ne respecte pas ces contraintes.
- Recherche : RPC existante `match_kb_chunks`, cinq résultats maximum, éventuellement filtrés par langue ou `metadata.doc_id`.
- Seuil : les résultats avec une similarité **inférieure à 0,45** sont écartés côté serveur.
- Citations : `(Titre, p. X–Y)`, tirées des métadonnées d’origine; une page identique au début et à la fin est affichée comme `p. X–X`.
- En l’absence de résultat admissible, l’interface et la compétence demandent explicitement de dire que l’information ne se trouve pas dans la bibliothèque.
- La compétence de bibliothèque peut être activée/désactivée par compte dans l’écran **Bibliothèque**. Cela contrôle son utilisation dans le chat; la recherche manuelle y reste disponible. Les extraits montrés dans l’écran restent courts et les réponses doivent paraphraser plutôt que reproduire de longs passages protégés.

## Vérification

1. Ouvrir **Bibliothèque** dans Alineo et vérifier que le catalogue privé affiche 12 sources et 3 378 chunks.
2. Rechercher « comment préparer son cœur avant de prier ? »; seuls les résultats à partir de 0,45 sont affichés avec leurs pages.
3. Activer la compétence puis sélectionner **Bibliothèque spirituelle privée** dans le bouton de recherche du chat; vérifier que la réponse reprend les citations des extraits.
4. Vérifier une question absente du corpus : l’agent doit indiquer explicitement que l’information ne s’y trouve pas.

Aucune API publique ou route de téléchargement en bloc n’est ajoutée. La table reste privée avec RLS et sans policy publique; l’accès privilégié est exclusivement côté serveur.
