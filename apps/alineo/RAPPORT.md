# Rapport — refonte responsive du dashboard Alineo

## État

La refonte web responsive est implémentée et construite. **La validation native sur appareil réel ou émulateur iOS/Android reste à faire** : les captures ci-dessous proviennent d’une émulation tactile responsive dans Chromium, pas d’un appareil ni d’un émulateur système. La livraison ne prétend donc pas satisfaire ce dernier critère de validation.

Aucune dépendance n’a été ajoutée au dépôt.

## Changements réalisés

- Seuils centralisés dans `src/layout-mode.ts` et `useLayout()` : `phone` **< 640 px**, `tablet` **640–1 023 px**, `desktop` **1 024–1 439 px**, `wide` **≥ 1 440 px**. Le breakpoint de 768 px cité dans une version antérieure de ce rapport est obsolète.
- `phone` : coque mobile, groupes de contenu inset, barre flottante de cinq entrées et réserve dans le défilement afin que les lignes ne passent pas sous le dock.
- `tablet` : rail d’icônes et panneau contextuel en surcouche; `desktop` : navigation latérale, contenu et panneau contextuel; `wide` : trois zones avec contenu élargi. Les panneaux et le contenu gardent leur défilement propre.
- Prise en compte des safe areas : inset inférieur dans la position de la barre, le dégagement du chat, les messages temporaires et l’orbe d’activité; safe area basse rétablie pour la disposition tablette/desktop.
- Tokens de thème et de disposition clair/sombre, variables CSS demandées (`--shell-bg`, `--panel-bg`, `--panel-border`, `--panel-radius`, `--panel-gap`, `--card-bg`, `--card-radius`, `--nav-active-bg`), apparence glass sans changement de structure, réglages persistés dans le stockage web.
- Cartes partagées sans contour ni ombre, suppression de contours redondants, conservation des contours nécessaires aux champs/formulaires et aux séparateurs.
- Cibles tactiles partagées d’au moins 48 px; focus clavier web conservé avec anneau de 3 px. Les styles Markdown de l’assistant suivent maintenant le thème courant, y compris après un changement à chaud vers le clair.
- Le routage et les flux métier n’ont pas été modifiés; la navigation conserve l’accès aux conversations, applications/préférences, courrier et calendrier.

## Captures

Les captures de comparaison montrent le **Chat** pour l’accueil, le **Courrier** pour la liste et le formulaire de création d’événement du **Calendrier**. Formats initiaux : mobile **390 × 844 px**, tablette portrait **834 × 1112 px**. L’export avant est celui de l’interface antérieure à la refonte (`84e1c1e`). L’ancienne interface n’offrait pas les réglages clair/glass : les captures « avant » sont donc uniquement dans son apparence d’origine, sombre sans glass. Une série Playwright complémentaire couvre huit sections à **320 × 844 px** (`apps/mobile/.expo/qa-320/`), dont la carte Today et l’en-tête Calendrier après leurs corrections.

### Avant — sombre, sans glass

- [Accueil · mobile](docs/ui-inset-evidence/before/home-mobile-original.jpg) · [tablette](docs/ui-inset-evidence/before/home-tablet-original.jpg)
- [Liste · mobile](docs/ui-inset-evidence/before/list-mobile-original.jpg) · [tablette](docs/ui-inset-evidence/before/list-tablet-original.jpg)
- [Formulaire · mobile](docs/ui-inset-evidence/before/form-mobile-original.jpg) · [tablette](docs/ui-inset-evidence/before/form-tablet-original.jpg)

### Après — clair/sombre, glass activé/désactivé

Chaque lien « glass off/on » mène à une capture séparée.

| Écran | Mobile clair | Mobile sombre | Tablette claire | Tablette sombre |
|---|---|---|---|---|
| Accueil · Chat | [off](docs/ui-inset-evidence/after/home-mobile-light-glass-off.jpg) · [on](docs/ui-inset-evidence/after/home-mobile-light-glass-on.jpg) | [off](docs/ui-inset-evidence/after/home-mobile-dark-glass-off.jpg) · [on](docs/ui-inset-evidence/after/home-mobile-dark-glass-on.jpg) | [off](docs/ui-inset-evidence/after/home-tablet-light-glass-off.jpg) · [on](docs/ui-inset-evidence/after/home-tablet-light-glass-on.jpg) | [off](docs/ui-inset-evidence/after/home-tablet-dark-glass-off.jpg) · [on](docs/ui-inset-evidence/after/home-tablet-dark-glass-on.jpg) |
| Liste · Courrier | [off](docs/ui-inset-evidence/after/list-mobile-light-glass-off.jpg) · [on](docs/ui-inset-evidence/after/list-mobile-light-glass-on.jpg) | [off](docs/ui-inset-evidence/after/list-mobile-dark-glass-off.jpg) · [on](docs/ui-inset-evidence/after/list-mobile-dark-glass-on.jpg) | [off](docs/ui-inset-evidence/after/list-tablet-light-glass-off.jpg) · [on](docs/ui-inset-evidence/after/list-tablet-light-glass-on.jpg) | [off](docs/ui-inset-evidence/after/list-tablet-dark-glass-off.jpg) · [on](docs/ui-inset-evidence/after/list-tablet-dark-glass-on.jpg) |
| Formulaire · événement | [off](docs/ui-inset-evidence/after/form-mobile-light-glass-off.jpg) · [on](docs/ui-inset-evidence/after/form-mobile-light-glass-on.jpg) | [off](docs/ui-inset-evidence/after/form-mobile-dark-glass-off.jpg) · [on](docs/ui-inset-evidence/after/form-mobile-dark-glass-on.jpg) | [off](docs/ui-inset-evidence/after/form-tablet-light-glass-off.jpg) · [on](docs/ui-inset-evidence/after/form-tablet-light-glass-on.jpg) | [off](docs/ui-inset-evidence/after/form-tablet-dark-glass-off.jpg) · [on](docs/ui-inset-evidence/after/form-tablet-dark-glass-on.jpg) |

**Méthode et limites des preuves :** Playwright/Chromium headless, `isMobile`/tactile pour les vues étroites, export web et espace local de démonstration. Une exécution antérieure de 62 captures n’a signalé aucun `pageerror` ni débordement global; la matrice responsive finale de 154 cas et le scénario Focus sont des validations distinctes, exécutées sur le bundle reconstruit. La répétition des 62 captures a dépassé 600 s et n’est pas déclarée réussie. Chromium vérifie le rendu web et la géométrie responsive, pas le rendu natif, les zones système ni les safe areas d’un appareil réel. Les textes anglais de certaines captures sont des données préchargées de l’espace de démonstration.

## Validations

| Vérification | Résultat |
|---|---|
| Biome · `corepack pnpm lint` | Réussi, 197 fichiers vérifiés |
| Typecheck final · `corepack pnpm@11.19.0 typecheck` depuis `apps/alineo` | Réussi : TypeScript racine et mobile |
| Tests responsive ciblés · layout, portefeuille, tokens, minuteur Focus | 28/28 réussis |
| Export web · `corepack pnpm --dir apps/mobile build:web` | Réussi |
| Exports JS Expo iOS/Android · `expo export --platform ios/android` | Réussis : bundle Hermes produit pour chaque plateforme; cela ne compile ni ne lance une application native |
| Build serveur · `corepack pnpm build:server` | Réussi |
| Tests mobiles ciblés · lot précédent | 44/44 réussis |
| Tests API/agent/Rich Threads/sample ciblés · lot précédent | 44/44 réussis |
| Contraste des tokens clair/sombre et surfaces glass | Tests automatisés réussis; corps et texte secondaire ≥ 4,5:1 sur les surfaces échantillonnées |
| Matrice responsive Playwright | 14 sections × 11 largeurs (320, 375, 390, 640, 768, 820, 1 023, 1 024, 1 280, 1 440, 1 920 px) : **154/154 cas, zéro échec**; largeur document/body, canvas et contrôles visibles vérifiés. Les éléments dans un conteneur défilable horizontal/vertical sont évalués selon ce défilement prévu. |
| Focus compact · Playwright | 320 × 844 portrait : bouton Démarrer visible au-dessus du dock, modale plein écran et fermeture Échap; 568 × 320 paysage : fermeture et Démarrer visibles simultanément, aucun débordement horizontal ni défilement vertical requis; zéro erreur de page. |
| Captures responsive | 8 vues à 320 × 844 px régénérées après les derniers ajustements; contrôle visuel effectué. Une exécution antérieure de 62 captures avait `pageErrors: 0` et `overflows: []`; sa tentative de répétition sur le bundle final a dépassé 600 s et n’est pas comptée comme réussite actuelle. La matrice 154 cas et le scénario Focus final sont des contrôles indépendants, exécutés et verts. |
| Dégagement du dock et focus clavier desktop | En mode web : bas du ScrollView aligné avec le haut du dock; anneau clavier 3 px observé |
| Thème et conversations | Changement clair/glass persisté après rechargement; création d’une nouvelle conversation puis récupération de son historique visibles dans le parcours web |

### Vérifications non concluantes et limites restantes

- La suite complète `corepack pnpm test` n’a pas été relancée après ces derniers changements responsive. Une exécution antérieure rapportée dans ce document avait affiché **531 réussites et 4 échecs**, dont un worker `tests/search.test.ts` terminé par `SIGKILL`; cette trace reste non concluante et n’est pas attribuée avec certitude à la refonte. Les tests ciblés de la validation finale (28/28) sont verts, mais ne remplacent pas la suite complète.
- Les exports JavaScript/Hermes Expo iOS et Android réussissent, mais **aucun binaire natif n’a été compilé ni lancé**. L’environnement ne contient ni `adb`/émulateur Android ni `xcrun`/simulateur iOS; rendu natif, safe areas système et appareils réels restent à vérifier.
- Restent également hors preuve : zoom 200 %, NVDA/VoiceOver/TalkBack, audit WCAG complet, mesure exhaustive des contrastes, tests utilisateurs et validation tactile sur appareil. Aucun résultat ne revendique une conformité WCAG.

## Fichiers modifiés

- `apps/mobile/src/layout-mode.ts`, `src/layout.ts` — source unique des quatre modes responsive et hook de layout.
- `apps/mobile/src/context-panel.tsx`, `src/command-palette.tsx`, `src/keyboard-shortcuts.ts` — panneau contextuel, palette et raccourcis clavier.
- `apps/mobile/src/screens/today/` — tableau de bord Today et ses composants adaptatifs.
- `apps/mobile/src/focus.tsx`, `src/screens.tsx` — modale Focus compacte et en-tête Calendrier responsive.
- `apps/mobile/App.tsx` — shell, breakpoints, safe areas, dégagement mobile, focus et thème.
- `apps/mobile/src/design-tokens.ts` — palettes, tokens, variables CSS, persistance web et calculs de contraste.
- `apps/mobile/src/ui.tsx` — styles partagés, cartes, contrôles, cibles tactiles et focus.
- `apps/mobile/src/navigation.tsx` — sidebar, dock flottant et navigation des préférences.
- `apps/mobile/src/agent-ui.tsx` — réglages d’apparence et harmonisation des surfaces/cards.
- `apps/mobile/src/assistant-response.tsx` — styles Markdown réactifs au thème.
- `apps/mobile/src/chat.tsx` — compositeur sans ombre doublée, dimensions tactiles et zone basse.
- `apps/mobile/src/mic-orb-activity.tsx` — position de l’orbe avec inset inférieur.
- `apps/mobile/src/screens.tsx` — suppression de contours décoratifs doublés et zone tactile d’action.
- `apps/mobile/src/computer.tsx`, `apps/mobile/src/browser-tool-card.tsx` — dimensions minimales des actions.
- `apps/mobile/test/design-tokens.test.ts` — tokens et contrastes clair/sombre/glass.
- `docs/ui-inset-evidence/before/` — 6 captures de l’apparence d’origine.
- `docs/ui-inset-evidence/after/` — 24 captures pour les trois écrans, deux tailles, deux thèmes et deux états glass.

Les fichiers de conversations/Rich Threads et le serveur ne font pas partie des modifications de cette refonte.
