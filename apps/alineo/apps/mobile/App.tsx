import { GenerativeUIProvider } from "@copilotkit/react-native/generative-ui";
import { CopilotKitProvider } from "@copilotkit/react-native/headless";
import { StatusBar } from "expo-status-bar";
import { Check, ChevronLeft, ChevronRight, PanelRightOpen, X } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import type { Section, Workspace } from "../../packages/domain/src";
import {
  AgentActivityScreen,
  AgentStatus,
  AppsScreen,
  GoalsScreen,
  IdeasScreen,
} from "./src/agent-ui";
import { AgentWorkspaceProvider, useAgentWorkspace } from "./src/agent-workspace";
import {
  AlineoApi,
  API_URL,
  createSession,
  getApiHealth,
  sessionHeaders,
  signUpWithEmail,
} from "./src/api";
import { BrandLogo } from "./src/brand";
import { ChatScreen, WorkspaceTools } from "./src/chat";
import { alineoChatUI } from "./src/chat-a2ui";
import { CommandPalette } from "./src/command-palette";
import { ComputerEntry } from "./src/computer";
import { ComputerDraftProvider } from "./src/computer-drafts";
import { ContextPanelProvider, ContextPanelView, useContextPanel } from "./src/context-panel";
import {
  AppearanceProvider,
  applyCssThemeVariables,
  getThemeTokens,
  layoutTokens,
  useAppearance,
} from "./src/design-tokens";
import { Details } from "./src/details";
import { FocusScreen } from "./src/focus";
import { FocusTimerProvider } from "./src/focus-session";
import { FocusWidgetDock } from "./src/focus-widget";
import { KnowledgeBaseScreen } from "./src/knowledge-base";
import { useLayout } from "./src/layout";
import { MicOrbActivity } from "./src/mic-orb-activity";
import {
  DesktopSidebar,
  MobileBottomNavigation,
  MobileNavigationDrawer,
  MobileTopBar,
} from "./src/navigation";
import { IntercessionScreen } from "./src/prayer-screen";
import { BrowserScreen, CalendarScreen, FilesScreen, MailScreen, TodayScreen } from "./src/screens";
import { ThreadsProvider, ThreadsSheet, ThreadsSidebar, useFuseThread } from "./src/threads";
import {
  Button,
  Card,
  colors,
  ErrorNotice,
  Field,
  Heading,
  IconButton,
  LinkRow,
  LoadingNotice,
  Mascot,
  PageHeader,
  s,
} from "./src/ui";
import { VisionScreen } from "./src/vision";
import { type Detail, useWorkspace, WorkspaceContext } from "./src/workspace";

const titles: Partial<Record<Section, { title: string; subtitle: string }>> = {
  today: {
    title: "Aujourd’hui",
    subtitle: "Les repères utiles pour la journée, à partir de vos données enregistrées.",
  },
  chat: { title: "Chat", subtitle: "Un espace dédié à vos échanges et aux contenus utiles." },
  focus: {
    title: "Focus",
    subtitle: "Un Pomodoro et un chronomètre pour suivre vos sessions de concentration.",
  },
  vision: {
    title: "Vision",
    subtitle: "Vos pratiques spirituelles, vos routines et vos temps de silence, à votre rythme.",
  },
  prayer: {
    title: "Intercession",
    subtitle: "Une liste vivante, des temps de prière et des jalons d’une heure.",
  },
  activity: { title: "Activité", subtitle: "Plans, validations, avancement et résultats." },
  ideas: { title: "Idées", subtitle: "Des suggestions issues de vos services connectés." },
  goals: {
    title: "Portefeuille",
    subtitle: "Vos projets, jalons, priorités et tâches confiées à Alineo.",
  },
  apps: { title: "Applications", subtitle: "Connexions, préférences et mémoire enregistrée." },
  connections: {
    title: "Connexions",
    subtitle: "Services connectés et fonctionnalités disponibles.",
  },
  mail: { title: "Courrier", subtitle: "Messages et brouillons de votre espace." },
  calendar: {
    title: "Calendrier",
    subtitle: "Événements selon le calendrier et le fuseau choisis.",
  },
  browser: {
    title: "Navigateur",
    subtitle: "Vos sessions de navigation conservées au même endroit.",
  },
  files: {
    title: "Fichiers",
    subtitle: "PDF importés, remplis ou enregistrés depuis vos courriels.",
  },
  knowledge: {
    title: "Bibliothèque de connaissances",
    subtitle:
      "Une bibliothèque spirituelle privée, des extraits sourcés et une compétence contrôlée par vous.",
  },
};
const WEB_ACCESSIBILITY_STYLE_ID = "alineo-accessibility-preferences";

export default function App() {
  return (
    <AppearanceProvider>
      <AlineoApp />
    </AppearanceProvider>
  );
}

function AlineoApp() {
  const { appearance } = useAppearance();
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = "fr";
    applyCssThemeVariables(appearance);
    if (document.getElementById(WEB_ACCESSIBILITY_STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = WEB_ACCESSIBILITY_STYLE_ID;
    style.textContent = `
      html, body, #root { width: 100%; min-height: 100%; background: var(--shell-bg, #0B0C0D); }
      body { margin: 0; }
      html { text-size-adjust: 100%; -webkit-text-size-adjust: 100%; }
      #root [role="button"]:focus-visible,
      #root [role="tab"]:focus-visible,
      #root [role="link"]:focus-visible,
      #root [role="checkbox"]:focus-visible,
      #root [role="switch"]:focus-visible,
      #root [role="option"]:focus-visible,
      #root [role="menuitem"]:focus-visible,
      #root input:focus-visible,
      #root textarea:focus-visible,
      #root select:focus-visible,
      #root a:focus-visible {
        outline: ${layoutTokens.focusRingWidth}px solid var(--focus-ring, #83E2CC);
        outline-offset: 3px;
      }
      @media (prefers-reduced-motion: reduce) {
        #root *, #root *::before, #root *::after {
          animation-duration: 0.01ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 0.01ms !important;
          scroll-behavior: auto !important;
        }
      }
      @media (forced-colors: active) {
        #root [role="button"]:focus-visible,
        #root [role="tab"]:focus-visible,
        #root [role="checkbox"]:focus-visible,
        #root input:focus-visible,
        #root textarea:focus-visible,
        #root select:focus-visible {
          outline-color: Highlight;
        }
      }
    `;
    document.head.appendChild(style);
  }, [appearance]);
  const [token, setToken] = useState("");
  const [authProvider, setAuthProvider] = useState<"local" | "access-key" | "supabase">();
  const [accessKey, setAccessKey] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signUpMode, setSignUpMode] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const initialize = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const health = await getApiHealth();
      setAuthProvider(health.authProvider);
      if (health.mode === "sample") {
        const session = await createSession();
        setToken(session.token);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void initialize();
  }, [initialize]);
  const connect = useCallback(async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const session = await createSession(
        authProvider === "supabase" ? { email, password } : { accessKey: accessKey || undefined },
      );
      setToken(session.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [accessKey, authProvider, email, password]);
  const createAccount = useCallback(async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await signUpWithEmail(email, password);
      setSignUpMode(false);
      setPassword("");
      setNotice("Vérifiez votre boîte e-mail et confirmez votre adresse avant de vous connecter.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [email, password]);
  return (
    <SafeAreaProvider>
      <StatusBar style={appearance.scheme === "dark" ? "light" : "dark"} />
      {token ? (
        <CopilotKitProvider
          runtimeUrl={`${API_URL}/api/copilotkit`}
          headers={sessionHeaders(token)}
        >
          <GenerativeUIProvider ui={alineoChatUI}>
            <WorkspaceApp token={token} />
          </GenerativeUIProvider>
        </CopilotKitProvider>
      ) : (
        <SafeAreaView
          role="main"
          style={{
            flex: 1,
            backgroundColor: colors.canvas,
            justifyContent: "center",
            alignItems: "center",
            padding: 24,
          }}
        >
          <View style={{ width: "100%", maxWidth: 420, gap: 22, alignItems: "center" }}>
            <BrandLogo size={72} showTagline centered />
            <Heading level={1} style={[s.title, { textAlign: "center" }]}>
              Ouvrez votre espace
            </Heading>
            <Text style={[s.muted, { textAlign: "center" }]}>
              Un espace plus serein pour votre quotidien.
            </Text>
            {busy ? (
              <LoadingNotice label="Connexion à votre espace…" centered />
            ) : (
              <Card style={{ width: "100%" }}>
                <ErrorNotice error={error} />
                {authProvider === "supabase" ? (
                  <>
                    <Field
                      label="Adresse e-mail"
                      value={email}
                      onChangeText={setEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="email"
                      textContentType="emailAddress"
                      placeholder="vous@exemple.com"
                    />
                    <Field
                      label="Mot de passe"
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry
                      autoCapitalize="none"
                      autoComplete={signUpMode ? "new-password" : "current-password"}
                      textContentType={signUpMode ? "newPassword" : "password"}
                      placeholder={signUpMode ? "8 caractères minimum" : "Votre mot de passe"}
                    />
                    {!!notice && <Text style={[s.small, { marginBottom: 12 }]}>{notice}</Text>}
                    <Button
                      primary
                      busy={busy}
                      disabled={!email.trim() || !password}
                      onPress={() => void (signUpMode ? createAccount() : connect())}
                    >
                      {signUpMode ? "Créer mon compte" : "Se connecter"}
                    </Button>
                    <Button
                      small
                      disabled={busy}
                      onPress={() => {
                        setSignUpMode((value) => !value);
                        setError("");
                        setNotice("");
                      }}
                      style={{ marginTop: 8 }}
                    >
                      {signUpMode ? "J’ai déjà un compte" : "Créer un compte"}
                    </Button>
                    <Text style={[s.small, { marginTop: 12 }]}>
                      La confirmation de l’adresse e-mail est requise pour les nouveaux comptes.
                    </Text>
                  </>
                ) : authProvider === "access-key" ? (
                  <>
                    <Field
                      label="Clé d’accès à l’espace"
                      value={accessKey}
                      onChangeText={setAccessKey}
                      secureTextEntry
                      placeholder="Clé fournie par le propriétaire"
                    />
                    <Button primary busy={busy} onPress={() => void connect()}>
                      Ouvrir l’espace
                    </Button>
                  </>
                ) : (
                  <>
                    {!error && <Text style={s.muted}>Préparation de votre espace local…</Text>}
                    <Button primary busy={busy} onPress={() => void initialize()}>
                      Réessayer
                    </Button>
                  </>
                )}
              </Card>
            )}
          </View>
        </SafeAreaView>
      )}
    </SafeAreaProvider>
  );
}
function WorkspaceApp({ token }: { token: string }) {
  const api = useMemo(() => new AlineoApi(token), [token]);
  const [workspace, setWorkspace] = useState<Workspace>();
  const [section, setSection] = useState<Section>("chat");
  const sectionRef = useRef<Section>("chat");
  const sectionHistory = useRef<Section[]>([]);
  const [detail, setDetail] = useState<Detail>();
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [prompt, setPrompt] = useState<{ id: number; text: string }>();
  const refresh = useCallback(async () => {
    const snapshot = await api.request<Workspace>("/api/workspace");
    setWorkspace(snapshot);
    setError("");
  }, [api]);
  useEffect(() => {
    void refresh().catch((e) => setError(String(e)));
  }, [refresh]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh().catch((e) => setError(String(e)));
    });
    return () => listener.remove();
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5500);
    return () => clearTimeout(timer);
  }, [toast]);
  const navigate = useCallback((next: Section) => {
    const target = next === "connections" ? "apps" : next;
    if (sectionRef.current === target) return;
    sectionHistory.current = [...sectionHistory.current, sectionRef.current].slice(-30);
    sectionRef.current = target;
    setSection(target);
  }, []);
  const goBack = useCallback(() => {
    const target = sectionHistory.current.pop() || "apps";
    sectionRef.current = target;
    setSection(target);
  }, []);
  const backTitle = titles[sectionHistory.current.at(-1) || "apps"]?.title || "Chat";
  const open = useCallback((next: Detail) => setDetail(next), []);
  const close = useCallback(() => setDetail(undefined), []);
  const ask = useCallback(
    (text: string) => {
      setPrompt({ id: Date.now(), text });
      navigate("chat");
    },
    [navigate],
  );
  const retryWorkspace = useCallback(
    () => void refresh().catch((e) => setError(e instanceof Error ? e.message : String(e))),
    [refresh],
  );
  if (!workspace)
    return (
      <SafeAreaView
        role="main"
        style={{
          flex: 1,
          backgroundColor: colors.canvas,
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          gap: 18,
        }}
      >
        <Heading level={1} style={[s.title, { textAlign: "center" }]}>
          Votre espace
        </Heading>
        <Mascot size={56} state="thinking" />
        {error ? (
          <>
            <ErrorNotice error={error} />
            <Button onPress={() => void refresh().catch((e) => setError(String(e)))}>
              Réessayer
            </Button>
          </>
        ) : (
          <LoadingNotice label="Ouverture de votre espace…" centered />
        )}
      </SafeAreaView>
    );
  return (
    <WorkspaceContext.Provider
      value={{ workspace, api, section, navigate, refresh, open, close, notify: setToast, ask }}
    >
      <AgentWorkspaceProvider>
        <ComputerDraftProvider key={token}>
          <ThreadsProvider>
            <FocusTimerProvider key={token} sessionToken={token}>
              <ContextPanelProvider>
                <WorkspaceShell
                  detail={detail}
                  toast={toast}
                  clearToast={() => setToast("")}
                  error={error}
                  prompt={prompt}
                  backTitle={backTitle}
                  goBack={goBack}
                  retryWorkspace={retryWorkspace}
                />
              </ContextPanelProvider>
            </FocusTimerProvider>
          </ThreadsProvider>
        </ComputerDraftProvider>
      </AgentWorkspaceProvider>
    </WorkspaceContext.Provider>
  );
}
function WorkspaceBreadcrumb({
  workspaceName,
  sectionTitle,
  onOpenContextPanel,
}: {
  workspaceName: string;
  sectionTitle: string;
  onOpenContextPanel?: () => void;
}) {
  return (
    <View
      role="banner"
      accessibilityLabel="Chemin de navigation"
      style={{
        height: 52,
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        paddingHorizontal: 18,
      }}
    >
      <BrandLogo size={24} />
      <ChevronRight size={14} color={colors.muted} />
      <Text numberOfLines={1} style={[s.small, { maxWidth: "42%" }]}>
        {workspaceName}
      </Text>
      <ChevronRight size={14} color={colors.muted} />
      <Text numberOfLines={1} style={[s.small, { color: colors.text, fontWeight: "600", flex: 1 }]}>
        {sectionTitle}
      </Text>
      {onOpenContextPanel && (
        <IconButton
          icon={PanelRightOpen}
          label="Ouvrir le panneau contextuel"
          hint="Afficher les détails à côté de cette section."
          onPress={onOpenContextPanel}
        />
      )}
    </View>
  );
}

function WorkspaceShell({
  detail,
  toast,
  clearToast,
  error,
  prompt,
  backTitle,
  goBack,
  retryWorkspace,
}: {
  detail?: Detail;
  toast: string;
  clearToast: () => void;
  error: string;
  prompt?: { id: number; text: string };
  backTitle: string;
  goBack: () => void;
  retryWorkspace: () => void;
}) {
  const { workspace, section, navigate, open } = useWorkspace();
  const { appearance: appAppearance } = useAppearance();
  const theme = getThemeTokens(appAppearance);
  const insets = useSafeAreaInsets();
  const { data, error: agentError, refresh: refreshAgent } = useAgentWorkspace();
  const {
    selection,
    visited,
    localThreads,
    mainId,
    loading: threadsLoading,
    error: threadsError,
    retry: retryThreads,
    enabled: richThreads,
  } = useFuseThread();
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [navigationReturnFocusId, setNavigationReturnFocusId] = useState(
    "alineo-mobile-menu-trigger",
  );
  const [chatReplying, setChatReplying] = useState(false);
  const [toastDismissFocused, setToastDismissFocused] = useState(false);
  const layout = useLayout();
  // Entre 640 et 1 023 px, la coque garde le rail d’icônes et ouvre le contexte en surcouche.
  const desktop = layout.hasSidebar;
  const { setIsOpen: setContextPanelOpen } = useContextPanel();
  const mobileNavClearance =
    layoutTokens.mobileNavHeight + layoutTokens.mobileNavBottom + insets.bottom;
  const mobileNavSpace = mobileNavClearance + layoutTokens.mobileNavContentGap;
  const mobileContentClearance =
    mobileNavClearance +
    (section === "focus"
      ? 0
      : layoutTokens.mobileOrbSize + layoutTokens.mobileOrbGap + (toast ? 60 : 0));
  const cssColor = (name: string, fallback: string) =>
    Platform.OS === "web" ? `var(--${name}, ${fallback})` : fallback;
  const glassSurface =
    Platform.OS === "web" && appAppearance.glass
      ? ({ backdropFilter: "blur(16px)" } as unknown as ViewStyle)
      : undefined;
  const pendingActions = workspace.actions.filter((action) => action.status === "awaiting_review");
  const pending =
    (data?.notifications.filter((notification) => !notification.read).length || 0) +
    pendingActions.length;
  const recentTasks = [...(data?.tasks || [])]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 4);
  const activeTask =
    data?.tasks.find(
      (task) => task.status === "waiting_approval" || task.status === "waiting_input",
    ) || data?.tasks.find((task) => task.status === "running");
  const agentName = data?.identity.name || "Alineo";
  const status = activeTask
    ? activeTask.status === "waiting_approval"
      ? `À valider · ${activeTask.title}`
      : activeTask.status === "waiting_input"
        ? `Informations requises · ${activeTask.title}`
        : activeTask.plan.find((step) => step.status === "running")?.title || activeTask.title
    : data?.tasks.some((task) => task.status === "queued")
      ? "Lancement de votre prochaine tâche…"
      : "À votre écoute";
  const title = titles[section] || titles.apps;
  const Screen =
    section === "today"
      ? TodayScreen
      : section === "focus"
        ? FocusScreen
        : section === "vision"
          ? VisionScreen
          : section === "prayer"
            ? IntercessionScreen
            : section === "mail"
              ? MailScreen
              : section === "calendar"
                ? CalendarScreen
                : section === "browser"
                  ? BrowserScreen
                  : section === "files"
                    ? FilesScreen
                    : section === "activity"
                      ? AgentActivityScreen
                      : section === "ideas"
                        ? IdeasScreen
                        : section === "goals"
                          ? GoalsScreen
                          : section === "knowledge"
                            ? KnowledgeBaseScreen
                            : AppsScreen;
  const utility = ["mail", "calendar", "browser", "files", "knowledge"].includes(section);
  const workspaceName =
    workspace.mode === "sample" ? "Espace de démonstration" : workspace.profile.name;
  const avatar = data?.identity.avatar;
  const appearance = data?.identity.micOrb;
  const reportChatReplying = useCallback((replying: boolean) => setChatReplying(replying), []);
  const defaultContextContent = (
    <View style={{ gap: 12 }}>
      {!data ? (
        <LoadingNotice label="Chargement de l’activité de l’espace…" />
      ) : (
        <>
          <Text style={s.label}>À valider</Text>
          {pendingActions.length ? (
            pendingActions
              .slice(0, 4)
              .map((action) => (
                <LinkRow
                  key={action.id}
                  icon={Check}
                  title={action.title}
                  detail="En attente de votre décision"
                  onPress={() => open({ type: "review", action })}
                />
              ))
          ) : (
            <Text style={s.small}>Aucune validation en attente dans cet espace.</Text>
          )}
          <Text style={[s.label, { marginTop: 8 }]}>Activité récente</Text>
          {recentTasks.length ? (
            recentTasks.map((task) => (
              <LinkRow
                key={task.id}
                icon={Check}
                title={task.title}
                detail="Ouvrir le plan enregistré"
                onPress={() => open({ type: "task", taskId: task.id })}
              />
            ))
          ) : (
            <Text style={s.small}>Aucune tâche récente enregistrée.</Text>
          )}
          <Button small onPress={() => navigate("activity")}>
            Ouvrir l’activité
          </Button>
        </>
      )}
    </View>
  );

  useEffect(() => {
    if (desktop) setNavigationOpen(false);
  }, [desktop]);
  useEffect(() => {
    setContextPanelOpen(false);
  }, [section, setContextPanelOpen]);

  function openNavigation(returnFocusId: "alineo-mobile-menu-trigger") {
    setNavigationReturnFocusId(returnFocusId);
    setNavigationOpen(true);
  }
  function selectSection(next: Section) {
    setNavigationOpen(false);
    navigate(next);
  }
  function openConversations() {
    setNavigationOpen(false);
    setThreadsOpen(true);
  }
  function openNotifications() {
    setNavigationOpen(false);
    open({ type: "notifications" });
  }
  function openComputer() {
    setNavigationOpen(false);
    open({ type: "computer" });
  }

  return (
    <>
      <WorkspaceTools />
      <SafeAreaView
        style={{ flex: 1, backgroundColor: colors.canvas }}
        edges={desktop ? ["top", "right", "bottom", "left"] : ["top", "left", "right"]}
      >
        <View
          style={{
            flex: 1,
            minWidth: 0,
            position: "relative",
            flexDirection: desktop ? "row" : "column",
            backgroundColor: cssColor("shell-bg", theme.shellBg),
          }}
        >
          {desktop ? (
            <DesktopSidebar
              section={section}
              agentName={agentName}
              status={status}
              avatar={avatar}
              appearance={appearance}
              workspaceName={workspaceName}
              pending={pending}
              collapsed={layout.isTablet || sidebarCollapsed}
              allowCollapse={!layout.isTablet}
              onToggleCollapse={() => setSidebarCollapsed((value) => !value)}
              navigate={navigate}
              onOpenThreads={openConversations}
              onOpenNotifications={openNotifications}
              onOpenComputer={openComputer}
            />
          ) : (
            <>
              <MobileTopBar
                agentName={agentName}
                status={status}
                avatar={avatar}
                appearance={appearance}
                pending={pending}
                onOpenMenu={() => openNavigation("alineo-mobile-menu-trigger")}
                onOpenNotifications={openNotifications}
              />
              {section === "chat" && (
                <View
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 7,
                    backgroundColor: colors.card,
                  }}
                >
                  <ComputerEntry />
                </View>
              )}
            </>
          )}

          <View
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              paddingTop: desktop ? layoutTokens.panelGap : 0,
              paddingRight: desktop ? layoutTokens.panelGap : 0,
              paddingBottom: desktop ? layoutTokens.panelGap : 0,
              paddingLeft: desktop ? layoutTokens.panelGap : 0,
              backgroundColor: cssColor("shell-bg", theme.shellBg),
            }}
          >
            <View
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 0,
                overflow: "hidden",
                borderRadius: desktop ? layoutTokens.panelRadius : 0,
                borderWidth: desktop ? 1 : 0,
                borderColor: cssColor("panel-border", theme.panelBorder),
                backgroundColor: cssColor(
                  desktop ? "panel-bg" : "shell-bg",
                  desktop ? theme.panelBg : theme.shellBg,
                ),
                ...(desktop ? glassSurface : {}),
              }}
            >
              {desktop && (
                <WorkspaceBreadcrumb
                  workspaceName={workspaceName}
                  sectionTitle={title?.title || "Applications"}
                  onOpenContextPanel={layout.isTablet ? () => setContextPanelOpen(true) : undefined}
                />
              )}
              <View
                role="main"
                accessibilityLabel={`Écran ${title?.title || "Applications"}`}
                aria-hidden={!!detail}
                accessibilityElementsHidden={!!detail}
                importantForAccessibility={detail ? "no-hide-descendants" : "auto"}
                style={{ flex: 1, minHeight: 0 }}
              >
                {section !== "chat" ? (
                  <ScrollView
                    key={section}
                    style={{ flex: 1, marginBottom: desktop ? 0 : mobileContentClearance }}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{
                      flexGrow: 1,
                      paddingBottom: desktop ? 36 : layoutTokens.mobileNavContentGap,
                    }}
                  >
                    <View
                      style={{
                        width: "100%",
                        maxWidth: layoutTokens.contentMaxWidthByMode[layout.mode],
                        alignSelf: "center",
                        paddingHorizontal: layout.isPhone ? 20 : layout.isTablet ? 24 : 42,
                        paddingTop: desktop ? 34 : 24,
                      }}
                    >
                      {utility && !desktop && (
                        <Button
                          small
                          icon={ChevronLeft}
                          style={{ alignSelf: "flex-start", marginBottom: 12 }}
                          onPress={goBack}
                        >
                          Retour à {backTitle}
                        </Button>
                      )}
                      <PageHeader
                        title={title?.title || "Applications"}
                        subtitle={title?.subtitle}
                      />
                      {!!error && (
                        <>
                          <ErrorNotice error={error} />
                          <Button
                            small
                            onPress={retryWorkspace}
                            style={{ alignSelf: "flex-start", marginBottom: 18 }}
                          >
                            Réessayer l’actualisation de l’espace
                          </Button>
                        </>
                      )}
                      <Screen />
                    </View>
                  </ScrollView>
                ) : (
                  <View
                    style={{
                      flex: 1,
                      minWidth: 0,
                      minHeight: 0,
                      flexDirection: layout.hasContextPanel ? "row" : "column",
                    }}
                  >
                    {layout.hasContextPanel && <ThreadsSidebar />}
                    <View
                      style={{
                        width: layout.hasContextPanel ? undefined : "100%",
                        maxWidth: layoutTokens.chatMaxWidthByMode[layout.mode],
                        flex: 1,
                        minHeight: 0,
                        alignSelf: layout.hasContextPanel ? "stretch" : "center",
                        paddingHorizontal: layout.isPhone ? 18 : layout.isTablet ? 24 : 32,
                        paddingTop: desktop ? 30 : 22,
                        paddingBottom: 12,
                      }}
                    >
                      <PageHeader title={title?.title || "Chat"} subtitle={title?.subtitle} />
                      {!!error && (
                        <>
                          <ErrorNotice error={error} />
                          <Button
                            small
                            onPress={retryWorkspace}
                            style={{ alignSelf: "flex-start", marginBottom: 12 }}
                          >
                            Réessayer l’actualisation de l’espace
                          </Button>
                        </>
                      )}
                      <AgentStatus />
                      <View
                        style={{
                          flex: 1,
                          minHeight: 0,
                          paddingTop: 8,
                          paddingBottom: desktop ? 0 : mobileNavSpace,
                        }}
                      >
                        <ErrorNotice
                          error={
                            threadsError && richThreads
                              ? threadsError
                              : threadsError
                                ? `Impossible de charger vos conversations. ${threadsError}`
                                : ""
                          }
                        />
                        {threadsError && (
                          <Button onPress={retryThreads} style={{ alignSelf: "center" }}>
                            Réessayer le chargement des conversations
                          </Button>
                        )}
                        {threadsLoading && (
                          <LoadingNotice label="Chargement de vos conversations…" />
                        )}
                        {!threadsLoading && selection.id !== mainId && (
                          <Text style={[s.small, { textAlign: "center", marginBottom: 8 }]}>
                            {richThreads
                              ? "Conversation secondaire"
                              : localThreads.find((item) => item.id === selection.id)?.title ||
                                "Nouvelle conversation"}
                          </Text>
                        )}
                        <View style={{ flex: 1, minHeight: 0 }}>
                          {(!richThreads || (!threadsLoading && !threadsError)) &&
                            visited.map((thread) => (
                              <View
                                key={thread.id}
                                style={{
                                  display: selection.id === thread.id ? "flex" : "none",
                                  flex: 1,
                                  minHeight: 0,
                                }}
                              >
                                <ChatScreen
                                  thread={thread}
                                  active={section === "chat" && selection.id === thread.id}
                                  prompt={selection.id === thread.id ? prompt : undefined}
                                  onReplyingChange={reportChatReplying}
                                />
                              </View>
                            ))}
                        </View>
                      </View>
                    </View>
                  </View>
                )}
              </View>
            </View>
          </View>

          {layout.hasContextPanel && (
            <ContextPanelView
              mode={layout.mode}
              defaultTitle="À consulter"
              defaultContent={defaultContextContent}
            />
          )}
          {layout.isTablet && (
            <ContextPanelView
              mode={layout.mode}
              defaultTitle="À consulter"
              defaultContent={defaultContextContent}
            />
          )}
          {!desktop && (
            <MobileBottomNavigation
              section={section}
              navigate={navigate}
              safeBottomInset={insets.bottom}
            />
          )}
        </View>
        {section !== "focus" && (
          <MicOrbActivity
            desktop={desktop}
            safeBottomInset={insets.bottom}
            section={section}
            toastVisible={!!toast}
            chatReplying={chatReplying}
            data={data}
            error={agentError}
            refresh={refreshAgent}
          />
        )}
        {!!toast && (
          <View
            role="status"
            accessibilityLiveRegion="polite"
            pointerEvents="box-none"
            style={{
              position: "absolute",
              bottom: desktop ? 24 : 92 + insets.bottom,
              left: desktop ? 252 : 12,
              right: 12,
              alignItems: "center",
            }}
          >
            <View
              style={[
                s.row,
                {
                  gap: 10,
                  padding: 10,
                  paddingLeft: 14,
                  backgroundColor: colors.raised,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: colors.line,
                  maxWidth: 560,
                },
              ]}
            >
              <Check size={16} color={colors.accentDark} />
              <Text style={{ color: colors.text, fontSize: 13, flexShrink: 1 }}>{toast}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fermer la notification"
                accessibilityHint="Masquer ce message de confirmation."
                onFocus={() => setToastDismissFocused(true)}
                onBlur={() => setToastDismissFocused(false)}
                onPress={clearToast}
                style={{
                  width: layoutTokens.minTouchTarget,
                  height: layoutTokens.minTouchTarget,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 22,
                  borderWidth: 2,
                  borderColor: toastDismissFocused ? colors.focus : "transparent",
                }}
              >
                <X size={16} color="#FFF" />
              </Pressable>
            </View>
          </View>
        )}
        {!desktop && navigationOpen && (
          <MobileNavigationDrawer
            visible={navigationOpen}
            section={section}
            agentName={agentName}
            status={status}
            avatar={avatar}
            appearance={appearance}
            workspaceName={workspaceName}
            pending={pending}
            returnFocusId={navigationReturnFocusId}
            navigate={selectSection}
            onClose={() => setNavigationOpen(false)}
            onOpenThreads={openConversations}
            onOpenNotifications={openNotifications}
            onOpenComputer={openComputer}
          />
        )}
        {threadsOpen && <ThreadsSheet onClose={() => setThreadsOpen(false)} />}
        {detail && (
          <Details
            key={
              detail.type === "task"
                ? detail.taskId
                : detail.type === "file"
                  ? detail.file.id
                  : detail.type === "browser"
                    ? detail.browser.id
                    : detail.type === "mail"
                      ? detail.mail.id
                      : detail.type === "review"
                        ? detail.action.id
                        : detail.type === "email"
                          ? JSON.stringify(detail.draft)
                          : detail.type === "event"
                            ? detail.event?.id || "event-new"
                            : detail.type
            }
            detail={detail}
          />
        )}
        <FocusWidgetDock
          desktop={desktop}
          safeBottomInset={insets.bottom}
          visible={section !== "focus"}
          chatActive={section === "chat"}
          toastVisible={!!toast}
          onOpenFocus={() => navigate("focus")}
        />
      </SafeAreaView>
      <CommandPalette />
    </>
  );
}
