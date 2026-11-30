# Audit UX/UI global d’Alineo — 23 novembre 2026

## Synthèse

**Verdict :** les bases de conception sont solides (composants communs, thèmes à tokens, navigation responsive, libellés de champs, états vides/erreurs et réduction du mouvement), et le logo Alineo est bien intégré. La revue statique a cependant relevé **cinq corrections directement étayées par le code**, ainsi que plusieurs risques structurels et d’accessibilité à confirmer au rendu. Ce document est un **plan priorisé**, pas une autorisation de modifier les écrans ni une déclaration de conformité WCAG.

**Périmètre parcouru :** shell Expo mobile/web, routes et navigation, composants partagés, Chat/Activité, Vision, Prière/Intercession, Focus, Portefeuille, Applications/connexions, Bibliothèque, Courrier, Calendrier, Navigateur, Fichiers et dialogues/détails représentatifs. Référentiel : les deux PDF fournis — *UX/UI Playbook* (171 pages dans le fichier fourni) et *Bonus Kit* (26 pages) — notamment les principes de charge cognitive et d’action primaire (pp. 13–18), le mobile (p. 32), les 40 contrôles (Bonus Kit, p. 2) et la checklist web/mobile (pp. 163–170).

**Limites de preuve :** inspection du code et des tests ciblés; aucune navigation visuelle exhaustive sur un navigateur/appareil réel, aucun test NVDA/VoiceOver/TalkBack, aucune mesure de toutes les paires de contraste, aucun test utilisateur. L’export Web/typecheck ne remplacent pas ces contrôles.

## Ce qui est déjà bien engagé

- **Marque :** `BrandLogo` est appelé sur l’accueil/connexion, la barre latérale desktop et le drawer mobile; les petites tailles affichent le symbole, les tailles plus grandes ajoutent le wordmark adapté au thème. Les variantes de tailles, lockups, icône et favicons sont présentes dans `apps/alineo/apps/mobile/assets/brand/`.
- **Système visuel :** `design-tokens.ts` fournit des palettes claire et sombre, des alias partagés et des dimensions cohérentes. Les surfaces glass sont traitées séparément. Les styles communs fournissent une échelle lisible et des cibles tactiles de base de 48 px.
- **Accessibilité des contrôles communs :** `Field` produit un label visible, une aide et une erreur associées; `Button`, `CheckRow`, `LoadingNotice`, `ErrorNotice`, `Empty` et `Sheet` exposent déjà plusieurs rôles/états accessibles. La langue web est déclarée `fr`, le focus clavier a un style global et la préférence de mouvement réduit est traitée.
- **États et transparence :** plusieurs surfaces (Courrier, Calendrier, Vision, Prière, Activité, Fichiers) prévoient des états vides, chargements, erreurs/réessais et actions de sortie. Les textes de Vision/Prière expliquent ce qui est transmis à l’agent; les progressions sont présentées comme des faits enregistrés, pas comme des scores personnels.
- **Vérification ciblée réalisée pour cet audit :** tests `design-tokens.test.ts` + `focus-timer.test.ts` : **16/16 réussis**. Cela confirme quelques invariants de palette et de minuteur, pas l’accessibilité ou le rendu de l’application entière.

## Constats priorisés

`P0` = critère bloquant du référentiel à corriger avant une livraison; `P1` = risque important à traiter dans la prochaine passe; `P2` = cohérence et finition. Les éléments marqués **à vérifier** sont des risques de rendu, pas des défauts observés sur appareil.

### P0 — sémantique de titre

**UX-01 · Deux H1 dans Vision — confirmé en statique.** Le shell rend `PageHeader` comme H1 (`App.tsx`, `src/ui.tsx`), puis `VisionScreen` ajoute un second `Heading level={1}` pour « Garder de la place pour l’essentiel » (`src/vision.tsx:602`). Cela contrevient à A01, « un H1 par écran, sans saut de niveau » (Playbook, p. 163).

**À faire :** garder le titre de page comme unique H1 et rétrograder le titre de la carte Vision en H2, ou choisir explicitement lequel porte l’identité de page. Vérifier ensuite l’ordre des titres web et natifs dans toutes les routes.

### P1 — navigation, états et récupération d’erreur

**UX-02 · Barre mobile avec six entrées — confirmé en statique.** Le filtre de `MobileBottomNavigation` conserve Chat, Vision, Focus, Prière et Projets, puis ajoute « Plus » dans la même barre (`src/navigation.tsx:734–753`). Le bouton Plus est un sixième contrôle de navigation, alors que A04 recommande au plus cinq entrées dans une barre principale (Playbook, p. 163).

**À faire :** garder les cinq destinations et retirer « Plus » de la barre; le hamburger, déjà présent dans la barre supérieure, ouvre le même drawer. À valider au viewport 320 px avant de figer.

**UX-03 · Autorisation Bibliothèque affirmée pendant un état inconnu — confirmé en statique.** `snapshot?.skill.enabled ?? true` affiche la compétence cochée tant que le catalogue charge ou si son chargement échoue (`src/knowledge-base.tsx:179–184`). Le même état permet une interaction sans instantané local, alors que `toggleSkill` ne peut mettre à jour celui-ci si aucun instantané n’existe. Cela confond « activée » avec « inconnue/indisponible ».

**À faire :** représenter distinctement chargement, erreur, non configuré, activé et désactivé; désactiver le contrôle tant que son état serveur n’est pas connu et afficher une action de reprise pertinente. Vérifier que l’état de réussite reflète la réponse persistée.

**UX-04 · Création de calendrier possible sans calendrier cible — confirmé en statique.** `writable` devient vrai lorsque `selected` est absent (`!selected`), même si la liste de calendriers est vide (`src/screens.tsx:710–715`). Le bouton « Nouvel événement » peut donc s’activer sans destination confirmée.

**À faire :** exiger un calendrier sélectionné et inscriptible; créer un état vide « aucun calendrier disponible » avec une action de connexion/réessai, et tester calendriers vides, lecture seule, erreur et accès révoqué.

**UX-05 · Erreurs backend susceptibles d’apparaître en anglais dans une interface française — confirmé en statique.** `readApiPayload` relaie directement le texte `error` du serveur (`src/api-response.ts:14–19`); plusieurs messages sont anglais, par exemple « PDFs must be 10 MB or smaller » (`apps/server/src/files.ts:61`) et « Google is disconnected » (`apps/server/src/workspace.ts:127`). Les écrans affichent ces exceptions via leurs notices d’erreur, tandis que le document web déclare `lang="fr"`.

**À faire :** standardiser des codes d’erreur stables et les traduire dans l’interface; garder le détail technique dans les logs ou derrière un identifiant de diagnostic. Ajouter des tests de traduction pour les erreurs courantes de fichier, Google, modèle et réseau.

**UX-06 · Densité et mélange de tâches sur plusieurs écrans — risque de structure à valider visuellement.**

- `AppsScreen` enchaîne statut agent, configuration du modèle, apparence, recherche/connexions, raccourcis, puis préférences, personnalité, apparence de l’agent et mémoire (`src/agent-ui.tsx:2321+`).
- `GoalsScreen` regroupe portefeuille et métriques, projets, analyse agentique, suivis, objectifs et création (`src/agent-ui.tsx:1265+`).
- Intercession combine synthèse/statistiques, demande de plan à l’agent, trois représentations de liste, puis sessions, jalons et affectations (`src/prayer-screen.tsx:580+`).
- Bibliothèque a déjà des principes repliables; les sources et filtres sont néanmoins rendus en liste et les résultats en cartes, à évaluer avec un catalogue volumineux.

Le playbook propose 3–5 groupes visibles, une action primaire par état et une densité guidée par la décision (pp. 14–16); ce sont des heuristiques, pas une limite mécanique de composants.

**À faire :** avant de réorganiser, tester les tâches réelles. Piste sans suppression de fonctions : séparer Connexions et Préférences, distinguer Projets/Objectifs/Suivis, replier les contrôles avancés de sessions d’Intercession, et montrer les détails du catalogue Bibliothèque sur demande. Conserver un CTA primaire clair par état.

**UX-07 · Plein écran Focus : sémantique modale et petites hauteurs à éprouver — risque de code.** `FocusFullscreenModal` utilise `Modal` sans rôle/nom de dialogue explicite (contrairement au composant `Sheet`) et son contenu est un `View` fixe, sans défilement (`src/focus.tsx:222–232` et suivants). La taille du cadran garde un minimum de 220 px; sur petit viewport, paysage ou zoom texte à 200 %, la combinaison titre, cadran et commandes peut déborder. Le comportement natif du composant Modal peut varier; aucun défaut rendu n’est déclaré ici.

**À faire :** donner au modal web un nom, `dialog`/`aria-modal`, gestion du focus entrant et restitution à la fermeture; vérifier les comportements natifs séparément. Tester 320 px, paysage, clavier ouvert et zoom 200 %; prévoir une disposition compacte ou un défilement vertical.

**UX-08 · La qualité d’accessibilité n’a pas encore de preuve de rendu — gate de validation.** Le code prévoit plusieurs garde-fous, mais les critères web/mobile du playbook exigent des preuves de focus, navigation, zoom, états, cibles et rôles (pp. 163–170). Les documents du dépôt reconnaissent déjà que le clavier, les lecteurs d’écran et les vues responsive n’ont pas été éprouvés. Ne pas déclarer « conforme WCAG » sur la base d’un build ou d’un test de tokens.

**À faire :** appliquer la matrice de validation ci-dessous avant de clore l’audit.

### P2 — locale, microtypographie, cohérence documentaire

**UX-09 · Calendrier français présenté avec le dimanche en premier — confirmé en statique.** La semaine est calculée avec `anchor.getDay()` (dimanche = 0; `src/screens.tsx:716–720`), alors que l’interface est française. Pour `fr-FR`, l’ordre attendu est lundi–dimanche.

**À faire :** calculer le premier jour selon la locale/configuration retenue et tester changement de semaine, dates de fin de mois et fuseau.

**UX-10 · Quelques libellés utiles sous 12 px et boutons de widget plus petits que la cible de confort — à vérifier au rendu.** Le scan statique repère des textes 9–11 px dans les groupes/badges de navigation et les légendes Focus (`src/navigation.tsx`, `src/focus.tsx`, `src/focus-widget.tsx`, `src/focus-widget-window.ts`). Certains peuvent être décoratifs; les libellés de phase/état sont utiles. Les commandes de rattachement mesurent aussi 40 px dans le dock et 34 px dans la fenêtre détachable. Le playbook fixe 12 px comme plancher de texte utile et distingue le minimum technique de cible tactile de la recommandation mobile (pp. 20, 163–165).

**À faire :** porter les libellés porteurs de sens à 12 px au minimum; viser 44–48 px pour les contrôles tactiles, ou justifier explicitement les exceptions desktop.

**UX-11 · Palette Focus hors des tokens partagés — cohérence à arbitrer.** L’écran plein format et la fenêtre détachable emploient plusieurs couleurs codées en dur, dont une palette sombre indépendante du thème Alineo (`src/focus.tsx`, `src/focus-widget-window.ts`). L’immersion peut justifier une surface différente, mais cela contourne les tests de contraste actuels et la cohérence thème clair/sombre.

**À faire :** documenter des tokens « Focus » dédiés, mesurer le texte sur les trois fonds réels avec overlay, et décider si le widget doit suivre l’apparence choisie ou rester volontairement sombre.

**UX-12 · Documentation de référence en décalage avec l’application et les PDF fournis — confirmé.** Le crosswalk indique 182 pages et référence `assets/alineo-flow-mark.png`, alors que le PDF fourni compte 171 pages et que le composant actif utilise `assets/brand/alineo-mark-1024.png`; le crosswalk décrit aussi le thème sombre comme non livré alors que `design-tokens.ts` expose les thèmes clair et sombre. Cela fragilise la traçabilité des règles et des décisions.

**À faire :** mettre à jour le crosswalk après validation du présent plan, avec la bonne version des PDF, les actifs actuels et les preuves réellement obtenues.

## Plan d’action proposé — avant tout changement d’écran

1. **Passe 1 — corrections vérifiables (P0/P1) :** corriger le double H1; décider de la barre mobile à cinq entrées (proposition : retirer « Plus », garder le hamburger); résoudre l’état inconnu de Bibliothèque; bloquer la création d’événement sans calendrier inscriptible; localiser les erreurs serveur.
2. **Passe 2 — parcours et densité (P1) :** produire des captures actuelles des vues desktop/mobile et faire passer les scénarios prioritaires de Chat, Applications, Portefeuille, Intercession, Bibliothèque et Focus. Puis choisir les regroupements/progressions de divulgation à réaliser, sans retirer de capacité avant accord.
3. **Passe 3 — Focus et cohérence (P1/P2) :** corriger ou confirmer la sémantique et le focus du plein écran; valider les tailles courtes; localiser l’ordre de semaine; traiter les libellés/cibles trop petits; décider du système de couleurs Focus.
4. **Passe 4 — validation reproductible :** clavier seul (Tab/Shift+Tab/Entrée/Escape), focus visible et restitué, NVDA/Chrome et VoiceOver/Safari ou TalkBack sur plateformes cibles; viewports 320, 375, 768, 1024 et 1920 px; zoom 200 %; thèmes clair/sombre/glass; fonds Focus; réseau lent/échec; états vide, chargement, rempli, erreur, succès et cas limite des routes clés. Ajouter des tests navigateur ciblés pour les cas de régression.
5. **Passe 5 — recherche qualitative facultative mais recommandée :** tester quelques tâches réalistes avec des personnes représentatives; noter hésitations et erreurs, pas seulement des avis esthétiques. Les cinq participants suggérés par le playbook sont un outil exploratoire, pas une preuve statistique ni une mesure de conversion.
6. **Clôture :** actualiser le crosswalk et le journal d’audit en distinguant « vérifié », « à vérifier », « non fait » et « non applicable »; ne cocher que les critères soutenus par une preuve reproductible.

## Suivi d’exécution — 23 novembre 2026

Le propriétaire a demandé l’application des corrections du rapport. Les modifications applicatives et les vérifications automatisées réalisées ensuite sont consignées ici ; elles ne changent pas les limites de preuve de l’audit initial.

| Constat | Correction appliquée | État de preuve |
|---|---|---|
| UX-01 | Le titre de carte Vision passe de H1 à H2, laissant le titre du shell comme H1 de page. | Vérifié par typecheck et export Web ; ordre complet des titres à parcourir avec lecteur d’écran. |
| UX-02 | La barre mobile conserve cinq destinations (Chat, Vision, Focus, Prière, Projets) ; les autres destinations restent dans le tiroir hamburger. | Vérifié par captures à 320 px et matrice Playwright (14 sections × 11 largeurs, 154 cas sans échec); lecteur d’écran encore à faire. |
| UX-03 | L’autorisation Bibliothèque est désactivée en état inconnu, pendant chargement ou mutation, et si non configurée ; l’échec de mutation tente de relire l’état serveur. | Couvert par typecheck/export ; aucun test de rendu/erreur API de ce composant. |
| UX-04 | Un calendrier sélectionné et inscriptible est désormais requis ; liste vide, chargement en échec, lecture seule et reprise ont des états distincts. | Vérifié statiquement, typecheck et tests API/calendrier ; test réel avec comptes Google vides/lecture seule/révocation à faire. |
| UX-05 | Les erreurs API reçoivent des codes stables par statut ; le client traduit les messages anglais connus, fournit un repli français et localise les échecs réseau, sans changer le champ `error` historique. | Vérifié par 19 tests API et 86 tests mobiles, dont la traduction de messages PDF/fournisseur et les erreurs réseau ; les messages de tous fournisseurs/configurations live restent à éprouver. |
| UX-06 | Les préférences d’apparence et les sources indexées sont repliables, avec fonctions conservées. Portfolio/Objectifs et Intercession ne sont pas restructurés sans observation de tâches. | Amélioration progressive appliquée ; validation de densité par capture et tâches reste à faire. |
| UX-07 | Le plein écran Focus reçoit un dialogue nommé/modal, une entrée/piège/restitution du focus clavier web, Escape et défilement adaptable ; le cadran est réduit en paysage compact. | Vérifié par Playwright : 320 × 844 (portrait, fermeture Échap) et 568 × 320 (paysage : fermer et Démarrer visibles simultanément, sans débordement ni scroll vertical requis); lecteurs d’écran et rendu natif restent à vérifier. |
| UX-08 | Pas de déclaration de conformité. Le journal ci-dessous distingue compilation/tests automatiques et vérifications manuelles absentes. | Gate d’accessibilité manuelle toujours ouvert. |
| UX-09 | La semaine commence le lundi par défaut en français ; helper UTC indépendant du fuseau avec tests de dimanche, bord d’année et option explicite dimanche. | Testé dans `date-time.test.ts`. |
| UX-10 | Libellés utiles Focus/navigation/widget relevés à 12 px ; cibles de commandes du widget détachable/dock portées à 48 px. | Vérifié statiquement et au build ; taille à 200 %, device réel et confort tactile non mesurés. |
| UX-11 | Tokens dédiés Focus documentent le choix d’une immersion sombre indépendante du thème ; 18 nouveaux fonds fournis par l’utilisateur sont intégrés au sélecteur local, en plus des trois scènes existantes. | Persistance des 21 identifiants testée et export Web compilé ; contraste sur chaque image et droits des sources restent à valider. |
| UX-12 | Le crosswalk indique 171 pages pour le playbook, les vrais actifs de marque, les thèmes clair/sombre et la navigation mobile mise à jour. | Références statiques corrigées ; revue documentaire complète non faite. |

**Vérifications du lot antérieur :** TypeScript mobile et serveur (`tsc --noEmit`) réussis ; Biome sans correction sur les fichiers API/Focus ciblés ; suites mobiles **86/86** ; `tests/api.test.ts` **19/19** ; export Expo Web réussi. Une tentative antérieure de suite complète s’est terminée partiellement (**608/612**, quatre processus `SIGKILL`, sans assertion en échec établie); elle ne constitue pas une suite complète verte.

**Vérifications responsive complémentaires (23 novembre 2026) :** `corepack pnpm@11.19.0 typecheck` réussi; build web et exports JS/Hermes iOS et Android réussis (sans compilation/lancement natifs); tests ciblés layout/portefeuille/tokens/Focus **28/28**; Playwright sur **14 sections × 11 largeurs = 154 cas, zéro échec**, aux largeurs 320, 375, 390, 640, 768, 820, 1 023, 1 024, 1 280, 1 440 et 1 920 px; huit captures 320 × 844 contrôlées; Focus portrait 320 × 844 et paysage 568 × 320, dont fermeture Échap, testé sans erreur de page. Une répétition de la capture large de 62 vues a dépassé 600 s et n’est pas comptée comme pass. Ces contrôles web ne constituent pas un test E2E natif.

**Restent à faire avant de clore l’audit :** clavier seul étendu (Tab/Shift+Tab/Entrée, focus et restitution), NVDA/VoiceOver/TalkBack, dialogues natifs et appareils réels, zoom 200 %, couverture exhaustive de chaque combinaison thème/glass × viewport et états réseau/fournisseurs live, tâches utilisateurs Applications/Portefeuille/Intercession. Le changement clair/glass puis sombre/sans glass a déjà été parcouru dans un scénario web, mais ce n’est pas une matrice visuelle exhaustive. Aucun test utilisateur, audit WCAG complet, mesure exhaustive de contraste, ni validation native n’est revendiqué.
