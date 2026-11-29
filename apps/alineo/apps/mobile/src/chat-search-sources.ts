import type { Workspace } from "../../../packages/domain/src";

export type ChatSearchSource =
  | "web"
  | "gmail"
  | "calendar"
  | "browser"
  | "books"
  | "youtube"
  | "knowledge";

export interface ChatSearchSourceOption {
  id: ChatSearchSource;
  title: string;
  prompt: string;
  available: boolean;
  status: string;
  blockedMessage: string;
  connectInApps?: boolean;
  navigateTo?: "knowledge";
}

const GMAIL_READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const CALENDAR_READ_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";

/**
 * Build source controls from Alineo's own runtime and connection state. Arena-connected apps are
 * intentionally not consulted: only capabilities implemented by this workspace are listed.
 */
export function getChatSearchSources(workspace: Workspace): ChatSearchSourceOption[] {
  const backend = workspace.runtime.agentBackend;
  const modelBackend =
    backend === undefined ? workspace.runtime.provider === "model" : backend === "model";
  const modelReady = modelBackend && workspace.runtime.configured;
  const google = workspace.connections.find((connection) => connection.id === "google");
  const googleSample = google?.status === "sample";
  const googleConnected = google?.status === "connected";
  const googleCanRead = (scope: string) =>
    googleSample || (googleConnected && google.capabilities.includes(scope));
  const gmailReady = modelReady && googleCanRead(GMAIL_READ_SCOPE);
  const calendarReady = modelReady && googleCanRead(CALENDAR_READ_SCOPE);
  const browserReady = workspace.connections.some(
    (connection) => connection.id === "browser" && connection.status === "connected",
  );
  const webSearchReady = workspace.runtime.webSearchEnabled !== false;
  const knowledgeConfigured = workspace.runtime.knowledgeBaseConfigured === true;
  const knowledgeSkillEnabled = workspace.runtime.knowledgeSkillEnabled !== false;
  const backendUnavailable =
    backend === "agui"
      ? "Le moteur AG-UI externe ne déclare pas les outils de recherche natifs d’ALINEO."
      : backend === "sample" || workspace.runtime.provider === "sample"
        ? "Les recherches sont indisponibles avec l’assistant guidé; configurez le moteur de recherche Alineo."
        : "Configurez un modèle Alineo dans Applications avant de lancer une recherche.";
  const modelBlocked = !modelReady ? backendUnavailable : undefined;
  const sampleGoogleStatus = googleSample
    ? "Données locales de démonstration · pas votre compte Google"
    : undefined;

  return [
    {
      id: "web",
      title: "Web public",
      prompt: "Recherche sur le Web",
      available: modelReady && webSearchReady,
      status: !modelReady
        ? "Moteur de recherche Alineo requis"
        : webSearchReady
          ? "Recherche Web publique"
          : "Désactivé côté serveur",
      blockedMessage: modelBlocked ?? "La recherche Web est désactivée sur le serveur.",
      connectInApps: !modelReady && backend !== "sample" && backend !== "agui",
    },
    {
      id: "gmail",
      title: googleSample ? "Gmail · démonstration" : "Gmail",
      prompt: "Recherche dans Gmail",
      available: gmailReady,
      status: !modelReady
        ? "Moteur de recherche Alineo requis"
        : (sampleGoogleStatus ??
          (gmailReady
            ? "Compte Google connecté · lecture Gmail"
            : googleConnected
              ? "Accès Gmail en lecture manquant · reconnecter Google"
              : "Connecter Google dans Applications")),
      blockedMessage:
        modelBlocked ??
        (googleConnected
          ? "Reconnectez Google dans Applications pour autoriser la lecture Gmail."
          : "Connectez Google dans Applications pour rechercher dans Gmail."),
      connectInApps: !modelReady ? backend !== "sample" && backend !== "agui" : !gmailReady,
    },
    {
      id: "calendar",
      title: googleSample ? "Google Agenda · démonstration" : "Google Agenda",
      prompt: "Recherche dans Google Agenda",
      available: calendarReady,
      status: !modelReady
        ? "Moteur de recherche Alineo requis"
        : (sampleGoogleStatus ??
          (calendarReady
            ? "Compte Google connecté · lecture du calendrier"
            : googleConnected
              ? "Accès calendrier en lecture manquant · reconnecter Google"
              : "Connecter Google dans Applications")),
      blockedMessage:
        modelBlocked ??
        (googleConnected
          ? "Reconnectez Google dans Applications pour autoriser la lecture du calendrier."
          : "Connectez Google dans Applications pour consulter Google Agenda."),
      connectInApps: !modelReady ? backend !== "sample" && backend !== "agui" : !calendarReady,
    },
    {
      id: "browser",
      title: "Pages Web publiques",
      prompt: "Lis cette page web",
      available: modelReady && browserReady,
      status: !modelReady
        ? "Moteur de recherche Alineo requis"
        : browserReady
          ? "Navigateur Alineo configuré · lecture de pages publiques"
          : "Configurer le navigateur dans Applications",
      blockedMessage:
        modelBlocked ??
        "Configurez le navigateur Alineo dans Applications pour lire des pages Web.",
      connectInApps: !modelReady ? backend !== "sample" && backend !== "agui" : !browserReady,
    },
    {
      id: "books",
      title: "Livres du catalogue Project Gutenberg",
      prompt: "Recherche de livres",
      available: modelReady,
      status: !modelReady
        ? "Moteur de recherche Alineo requis"
        : "Project Gutenberg · formats EPUB, PDF ou texte proposés par le catalogue",
      blockedMessage:
        modelBlocked ??
        "Configurez un modèle Alineo dans Applications avant de chercher des livres.",
      connectInApps: !modelReady && backend !== "sample" && backend !== "agui",
    },
    {
      id: "knowledge",
      title: "Bibliothèque spirituelle privée",
      prompt: "Recherche dans la bibliothèque",
      available: modelReady && knowledgeConfigured && knowledgeSkillEnabled,
      status: !modelReady
        ? "Moteur de recherche Alineo requis"
        : !knowledgeConfigured
          ? "Bibliothèque privée non configurée côté serveur"
          : knowledgeSkillEnabled
            ? "Ouvrages privés · recherche bilingue français et anglais"
            : "Compétence désactivée · ouvrir la Bibliothèque pour l’activer",
      blockedMessage:
        modelBlocked ??
        (!knowledgeConfigured
          ? "La bibliothèque privée n’est pas configurée côté serveur."
          : "Activez la compétence Bibliothèque dans l’espace Bibliothèque pour la rechercher depuis le chat."),
      connectInApps: !modelReady && backend !== "sample" && backend !== "agui",
      navigateTo: "knowledge",
    },
    {
      id: "youtube",
      title: "YouTube",
      prompt: "Recherche sur YouTube",
      available: modelReady && webSearchReady,
      status: !modelReady
        ? "Moteur de recherche Alineo requis"
        : webSearchReady
          ? "Recherche publique de vidéos et lecture de sous-titres publics"
          : "Recherche Web désactivée côté serveur",
      blockedMessage:
        modelBlocked ??
        "La recherche YouTube dépend de la recherche Web, désactivée sur le serveur.",
      connectInApps: !modelReady && backend !== "sample" && backend !== "agui",
    },
  ];
}
