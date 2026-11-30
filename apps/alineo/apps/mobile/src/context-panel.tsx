import { ChevronLeft, PanelRightClose, PanelRightOpen, X } from "lucide-react-native";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { colors, layoutTokens } from "./design-tokens";
import type { LayoutMode } from "./layout-mode";
import { IconButton, s } from "./ui";

interface PanelRegistration {
  key: string;
  title: string;
  content: ReactNode;
}
interface ContextPanelValue {
  registration?: PanelRegistration;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  register: (key: string, title: string, content: ReactNode) => () => void;
  clear: (key?: string) => void;
}
const ContextPanelContext = createContext<ContextPanelValue | null>(null);
const COLLAPSED_STORAGE_KEY = "alineo.context-panel.collapsed";

function readCollapsed() {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function ContextPanelProvider({ children }: { children: ReactNode }) {
  const [registration, setRegistration] = useState<PanelRegistration>();
  const [isOpen, setIsOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const register = useCallback((key: string, title: string, content: ReactNode) => {
    setRegistration({ key, title, content });
    return () => setRegistration((current) => (current?.key === key ? undefined : current));
  }, []);
  const clear = useCallback((key?: string) => {
    setRegistration((current) => (!key || current?.key === key ? undefined : current));
  }, []);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(COLLAPSED_STORAGE_KEY, String(collapsed));
    } catch {
      // Keep the preference for this session if persistent browser storage is unavailable.
    }
  }, [collapsed]);
  const value = useMemo(
    () => ({ registration, isOpen, setIsOpen, collapsed, setCollapsed, register, clear }),
    [registration, isOpen, collapsed, register, clear],
  );
  return <ContextPanelContext.Provider value={value}>{children}</ContextPanelContext.Provider>;
}

export function useContextPanel() {
  const context = useContext(ContextPanelContext);
  if (!context) throw new Error("Le panneau contextuel n’est pas disponible.");
  return context;
}

export function ContextPanelView({
  mode,
  defaultTitle,
  defaultContent,
}: {
  mode: LayoutMode;
  defaultTitle: string;
  defaultContent: ReactNode;
}) {
  const { registration, isOpen, setIsOpen, collapsed, setCollapsed } = useContextPanel();
  const title = registration?.title ?? defaultTitle;
  const content = registration?.content ?? defaultContent;
  const tabletOpen = mode === "tablet" && isOpen;
  const panelCollapsed = mode === "tablet" ? false : collapsed;

  useEffect(() => {
    if (!tabletOpen || Platform.OS !== "web" || typeof document === "undefined") return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById("alineo-context-panel-close")?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = document.getElementById("alineo-context-panel-dialog");
      const items = Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => !element.hasAttribute("aria-hidden") && element.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) {
        event.preventDefault();
        dialog?.focus();
      } else if (
        event.shiftKey &&
        (document.activeElement === first || !dialog?.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !dialog?.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      window.requestAnimationFrame(() => previous?.focus());
    };
  }, [tabletOpen, setIsOpen]);

  const panelBody = (
    <>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          minHeight: 58,
          paddingHorizontal: 16,
          borderBottomWidth: 1,
          borderBottomColor: colors.line,
        }}
      >
        {!panelCollapsed && (
          <Text accessibilityRole="header" aria-level={2} style={[s.heading, { flex: 1 }]}>
            {title}
          </Text>
        )}
        <IconButton
          nativeID={tabletOpen ? "alineo-context-panel-close" : undefined}
          icon={tabletOpen ? X : panelCollapsed ? PanelRightOpen : PanelRightClose}
          label={
            tabletOpen
              ? "Fermer le panneau contextuel"
              : panelCollapsed
                ? "Déployer le panneau contextuel"
                : "Replier le panneau contextuel"
          }
          hint={
            tabletOpen
              ? "Fermer le panneau et revenir au contenu."
              : "Afficher ou masquer les détails de cette section."
          }
          onPress={() => {
            if (mode === "tablet") setIsOpen(false);
            else setCollapsed(!collapsed);
          }}
        />
      </View>
      {!panelCollapsed && (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
          {content}
        </ScrollView>
      )}
      {panelCollapsed && (
        <View style={{ flex: 1, alignItems: "center", paddingTop: 12 }}>
          <ChevronLeft size={16} color={colors.muted} />
        </View>
      )}
    </>
  );

  if (mode === "desktop" || mode === "wide") {
    return (
      <View
        role="complementary"
        accessibilityLabel="Panneau contextuel"
        style={{
          width: panelCollapsed
            ? 64
            : mode === "wide"
              ? layoutTokens.contextPanelWideWidth
              : layoutTokens.contextPanelWidth,
          flexShrink: 0,
          minHeight: 0,
          marginVertical: layoutTokens.panelGap,
          marginRight: layoutTokens.panelGap,
          borderRadius: layoutTokens.panelRadius,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.card,
          overflow: "hidden",
        }}
      >
        {panelBody}
      </View>
    );
  }

  if (!tabletOpen) return null;
  const width =
    mode === "tablet" ? layoutTokens.contextPanelWideWidth : layoutTokens.contextPanelWidth;
  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 110,
        flexDirection: "row",
        justifyContent: "flex-end",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Fermer le panneau contextuel"
        onPress={() => setIsOpen(false)}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: colors.canvas,
          opacity: 0.72,
        }}
      />
      <View
        nativeID="alineo-context-panel-dialog"
        role="dialog"
        aria-modal={true}
        accessibilityViewIsModal
        accessibilityLabel={title}
        tabIndex={-1}
        style={{
          width,
          maxWidth: "88%",
          height: "100%",
          backgroundColor: colors.card,
          borderLeftWidth: 1,
          borderColor: colors.line,
          elevation: 20,
        }}
      >
        {panelBody}
      </View>
    </View>
  );
}
