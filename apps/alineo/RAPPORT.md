# Rapport — refonte responsive du dashboard Alineo

## État

La refonte web responsive est implémentée et construite. **La validation native sur appareil réel ou émulateur iOS/Android reste à faire** : les captures ci-dessous proviennent d’une émulation tactile responsive dans Chromium, pas d’un appareil ni d’un émulateur système. La livraison ne prétend donc pas satisfaire ce dernier critère de validation.

Aucune dépendance n’a été ajoutée au dépôt.

## Changements réalisés

- Nouveau shell à partir de **768 px** : fond de coque teinté, sidebar transparente posée sur la coque, panneau unique arrondi avec son propre défilement et espacement sur ses quatre côtés.
- Sous **768 px** : suppression de la sidebar et du panneau encadré, groupes de contenu inset, barre flottante de cinq entrées et réserve réelle dans la fenêtre de défilement pour que les lignes de liste ne passent pas sous la barre.
- Prise en compte des safe areas : inset inférieur dans la position de la barre, le dégagement du chat, les messages temporaires et l’orbe d’activité; safe area basse rétablie pour la disposition tablette/desktop.
- Tokens de thème et de disposition clair/sombre, variables CSS demandées (`--shell-bg`, `--panel-bg`, `--panel-border`, `--panel-radius`, `--panel-gap`, `--card-bg`, `--card-radius`, `--nav-active-bg`), apparence glass sans changement de structure, réglages persistés dans le stockage web.
- Cartes partagées sans contour ni ombre, suppression de contours redondants, conservation des contours nécessaires aux champs/formulaires et aux séparateurs.
- Cibles tactiles partagées d’au moins 48 px; focus clavier web conservé avec anneau de 3 px. Les styles Markdown de l’assistant suivent maintenant le thème courant, y compris après un changement à chaud vers le clair.
- Le routage et les flux métier n’ont pas été modifiés; la navigation conserve l’accès aux conversations, applications/préférences, courrier et calendrier.

## Captures

Les captures montrent le **Chat** pour l’accueil, le **Courrier** pour la liste et le formulaire de création d’événement du **Calendrier**. Formats d’émulation : mobile **390 × 844 px**, tablette portrait **834 × 1112 px**. L’export avant est celui de l’interface antérieure à la refonte (`84e1c1e`). L’ancienne interface n’offrait pas les réglages clair/glass : les captures « avant » sont donc uniquement dans son apparence d’origine, sombre sans glass.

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

**Méthode et limites des preuves :** captures JPEG prises avec Playwright/Chromium headless, `isMobile` et tactile activés, sur l’export web et un espace local de démonstration. Aucun `pageerror` n’a été relevé durant la matrice. Le navigateur a permis de vérifier la géométrie responsive et le flux web; il ne valide pas le rendu natif, les zones système ni les safe areas d’un appareil réel. Les textes anglais présents dans quelques captures sont les contenus préchargés de l’espace de démonstration.

## Validations

| Vérification | Résultat |
|---|---|
| Biome · `corepack pnpm lint` | Réussi, 197 fichiers vérifiés |
| TypeScript racine · `corepack pnpm exec tsc --noEmit` | Réussi |
| TypeScript mobile · `corepack pnpm --dir apps/mobile exec tsc --noEmit` | Réussi |
| Export web · `corepack pnpm --dir apps/mobile build:web` | Réussi |
| Exports JS Expo iOS/Android · `expo export --platform ios/android` | Réussis : bundle Hermes produit pour chaque plateforme; cela ne compile ni ne lance une application native |
| Build serveur · `corepack pnpm build:server` | Réussi |
| Tests mobiles ciblés | 44/44 réussis |
| Tests API/agent/Rich Threads/sample ciblés | 44/44 réussis |
| Contraste des tokens clair/sombre et surfaces glass | Tests automatisés réussis; corps et texte secondaire ≥ 4,5:1 sur les surfaces échantillonnées |
| Navigation web au breakpoint | 767 px : dock mobile, 768 px : sidebar/panneau desktop; vérification Playwright réussie |
| Dégagement du dock et focus clavier desktop | En mode web : bas du ScrollView aligné avec le haut du dock; anneau clavier 3 px observé |
| Thème et conversations | Changement clair/glass persisté après rechargement; création d’une nouvelle conversation puis récupération de son historique visibles dans le parcours web |

### Vérifications non concluantes

- `corepack pnpm typecheck` n’est pas utilisable dans ce shell : le script appelle `pnpm` directement et échoue avec `sh: 1: pnpm: not found`. Les deux commandes TypeScript équivalentes ont néanmoins réussi séparément.
- La suite complète `corepack pnpm test` s’est terminée avec **531 réussites et 4 échecs** après une longue exécution. Le rapport d’exécution indique notamment un worker `tests/search.test.ts` terminé par `SIGKILL`; relancée seule, cette suite a affiché ses 12 sous-tests en réussite mais son worker parent a encore été tué. Le résultat global reste donc non vert et n’est pas attribué avec certitude à cette refonte.
- Les exports JavaScript Expo iOS et Android réussissent, mais aucun binaire d’application native n’a été compilé ni lancé. Cet environnement ne contient ni `adb`/émulateur Android ni `xcrun`/simulateur iOS; la vérification sur appareil ou émulateur natif reste donc le principal point avant de déclarer la validation complète.

## Fichiers modifiés

- `apps/mobile/App.tsx` — shell, breakpoint, safe areas, dégagement mobile, focus et thème.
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
