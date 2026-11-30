import {
  createContext,
  createElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type ColorScheme = "light" | "dark";
export interface Appearance {
  scheme: ColorScheme;
  glass: boolean;
}
export interface ThemeTokens {
  shellBg: string;
  panelBg: string;
  panelBorder: string;
  cardBg: string;
  navActiveBg: string;
  navActiveMobileBg: string;
  navActiveText: string;
  text: string;
  muted: string;
  control: string;
  focus: string;
  accent: string;
  accentDark: string;
  raised: string;
  sky: string;
  green: string;
  lavender: string;
  orange: string;
  danger: string;
  warning: string;
  errorSurface: string;
  disabled: string;
}

export interface FocusTokens {
  canvas: string;
  overlay: string;
  cardOverlay: string;
  controlBorder: string;
  controlSurface: string;
  text: string;
  textMuted: string;
  accent: string;
  ringTrack: string;
  widgetCanvas: string;
  widgetGlow: string;
  widgetText: string;
  widgetMuted: string;
  widgetSubtle: string;
  widgetAccent: string;
  widgetAccentText: string;
  widgetTrack: string;
  widgetProgressStart: string;
  widgetProgressEnd: string;
  widgetSurface: string;
  widgetBorder: string;
  focusRing: string;
}

/** Focus keeps a calm, dark canvas over its generated backgrounds, independent of workspace appearance. */
export const focusTokens: Readonly<FocusTokens> = Object.freeze({
  canvas: "#0B1110",
  overlay: "rgba(8,13,14,0.7)",
  cardOverlay: "rgba(9,13,17,0.7)",
  controlBorder: "rgba(255,255,255,0.25)",
  controlSurface: "rgba(255,255,255,0.1)",
  text: "#FFFFFF",
  textMuted: "#D9E5E1",
  accent: "#A2EBD6",
  ringTrack: "rgba(255,255,255,0.22)",
  widgetCanvas: "#101514",
  widgetGlow: "#203C37",
  widgetText: "#F5F8F7",
  widgetMuted: "#C4CFCB",
  widgetSubtle: "#A9B7B2",
  widgetAccent: "#9AD9CA",
  widgetAccentText: "#0D1916",
  widgetTrack: "#283532",
  widgetProgressStart: "#55A99A",
  widgetProgressEnd: "#D6A252",
  widgetSurface: "#1A2421",
  widgetBorder: "#35423F",
  focusRing: "#F2BD68",
});

export const DEFAULT_APPEARANCE: Appearance = { scheme: "dark", glass: false };
export const layoutTokens = {
  panelRadius: 16,
  panelGap: 10,
  cardRadius: 14,
  sidebarWidth: 236,
  sidebarRailWidth: 68,
  conversationPanelWidth: 250,
  contextPanelWidth: 320,
  contextPanelWideWidth: 360,
  contentMaxWidthByMode: {
    phone: 780,
    tablet: 1200,
    desktop: 1240,
    wide: 1440,
  },
  chatMaxWidthByMode: {
    phone: 860,
    tablet: 1024,
    desktop: 1040,
    wide: 1200,
  },
  mobileNavRadius: 22,
  mobileNavMargin: 16,
  mobileNavBottom: 24,
  mobileNavHeight: 66,
  mobileNavContentGap: 12,
  desktopOrbSize: 68,
  mobileOrbSize: 56,
  mobileOrbGap: 12,
  mobileNavShadowRadius: 16,
  mobileNavShadowOpacityLight: 0.13,
  mobileNavShadowOpacityDark: 0.3,
  mobileNavShadowOffset: 6,
  mobileNavElevation: 4,
  minTouchTarget: 48,
  focusRingWidth: 3,
} as const;

const palettes: Record<ColorScheme, ThemeTokens> = {
  dark: {
    shellBg: "#0B0C0D",
    panelBg: "#17191B",
    panelBorder: "#2B2E30",
    cardBg: "#1D2022",
    navActiveBg: "#20332F",
    navActiveMobileBg: "#25292B",
    navActiveText: "#83E2CC",
    text: "#F2F4F5",
    muted: "#B6BBBF",
    control: "#70777B",
    focus: "#83E2CC",
    accent: "#20332F",
    accentDark: "#83E2CC",
    raised: "#25292B",
    sky: "#1C272B",
    green: "#1B2A22",
    lavender: "#27232F",
    orange: "#35281C",
    danger: "#FF9C9C",
    warning: "#F0C275",
    errorSurface: "#351F22",
    disabled: "#202326",
  },
  light: {
    shellBg: "#E4E3EE",
    panelBg: "#FFFFFF",
    panelBorder: "#D3D2E0",
    cardBg: "#F4F4FA",
    navActiveBg: "#E5F4EF",
    navActiveMobileBg: "#E9E9F3",
    navActiveText: "#126A5B",
    text: "#20212A",
    muted: "#555764",
    control: "#6A6B78",
    focus: "#006B5C",
    accent: "#D8F0E8",
    accentDark: "#126A5B",
    raised: "#EAEAF2",
    sky: "#E8EEF7",
    green: "#E3F2E8",
    lavender: "#EEE8F6",
    orange: "#F7EBDD",
    danger: "#9D2727",
    warning: "#785100",
    errorSurface: "#FCEBEC",
    disabled: "#E6E7EC",
  },
};

let activeAppearance = DEFAULT_APPEARANCE;

export function getActiveAppearance() {
  return activeAppearance;
}

export function getThemeTokens(appearance: Appearance = activeAppearance): ThemeTokens {
  const base = palettes[appearance.scheme];
  if (!appearance.glass) return base;
  return {
    ...base,
    panelBg: appearance.scheme === "light" ? "rgba(255,255,255,0.84)" : "rgba(23,25,27,0.9)",
    panelBorder:
      appearance.scheme === "light" ? "rgba(211,210,224,0.82)" : "rgba(140,148,152,0.35)",
    cardBg: appearance.scheme === "light" ? "rgba(255,255,255,0.76)" : "rgba(29,32,34,0.82)",
  };
}

const colorAliases = {
  canvas: "shellBg",
  card: "cardBg",
  raised: "raised",
  text: "text",
  muted: "muted",
  line: "panelBorder",
  control: "control",
  focus: "focus",
  accent: "accent",
  accentDark: "accentDark",
  selected: "navActiveMobileBg",
  navActiveBg: "navActiveBg",
  navActiveText: "navActiveText",
  sky: "sky",
  green: "green",
  lavender: "lavender",
  orange: "orange",
  danger: "danger",
  warning: "warning",
  errorSurface: "errorSurface",
  disabled: "disabled",
} as const;
type ColorName = keyof typeof colorAliases;
export const colors = new Proxy({} as Record<ColorName, string>, {
  get(_target, property: string | symbol) {
    if (typeof property !== "string" || !(property in colorAliases)) return undefined;
    const token = colorAliases[property as ColorName];
    return getThemeTokens()[token];
  },
});

export function applyCssThemeVariables(appearance: Appearance) {
  if (typeof document === "undefined") return;
  const tokens = getThemeTokens(appearance);
  const root = document.documentElement;
  const variables: Record<string, string> = {
    "--shell-bg": tokens.shellBg,
    "--panel-bg": tokens.panelBg,
    "--panel-border": tokens.panelBorder,
    "--panel-radius": `${layoutTokens.panelRadius}px`,
    "--panel-gap": `${layoutTokens.panelGap}px`,
    "--card-bg": tokens.cardBg,
    "--card-radius": `${layoutTokens.cardRadius}px`,
    "--nav-active-bg": tokens.navActiveBg,
    "--nav-active-mobile-bg": tokens.navActiveMobileBg,
    "--text-color": tokens.text,
    "--muted-color": tokens.muted,
    "--focus-ring": tokens.focus,
  };
  for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);
  root.style.colorScheme = appearance.scheme;
  root.dataset.glass = String(appearance.glass);
}

export interface AppearanceContextValue {
  appearance: Appearance;
  setAppearance: (patch: Partial<Appearance>) => void;
}
const AppearanceContext = createContext<AppearanceContextValue>({
  appearance: DEFAULT_APPEARANCE,
  setAppearance: () => {},
});

function readStoredAppearance(): Appearance {
  if (typeof window === "undefined") return DEFAULT_APPEARANCE;
  try {
    const stored = window.localStorage.getItem("alineo.appearance");
    if (!stored) return DEFAULT_APPEARANCE;
    const value: unknown = JSON.parse(stored);
    if (
      typeof value === "object" &&
      value !== null &&
      "scheme" in value &&
      (value.scheme === "light" || value.scheme === "dark") &&
      "glass" in value &&
      typeof value.glass === "boolean"
    )
      return { scheme: value.scheme, glass: value.glass };
  } catch {
    // Ignore unavailable storage and malformed preferences; keep the safe dark default.
  }
  return DEFAULT_APPEARANCE;
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<Appearance>(() => {
    const initial = readStoredAppearance();
    activeAppearance = initial;
    return initial;
  });
  const setAppearance = useCallback((patch: Partial<Appearance>) => {
    setAppearanceState((current) => {
      const next = { ...current, ...patch };
      activeAppearance = next;
      return next;
    });
  }, []);
  useEffect(() => {
    activeAppearance = appearance;
    applyCssThemeVariables(appearance);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("alineo.appearance", JSON.stringify(appearance));
      } catch {
        // Appearance still works for this session when browser storage is disabled.
      }
    }
  }, [appearance]);
  const value = useMemo(() => ({ appearance, setAppearance }), [appearance, setAppearance]);
  return createElement(AppearanceContext.Provider, { value }, children);
}

export function useAppearance() {
  return useContext(AppearanceContext);
}

function relativeLuminance(hex: string): number {
  const normalized = hex.startsWith("#") ? hex.slice(1) : hex;
  if (!/^[0-9a-f]{6}$/i.test(normalized)) {
    throw new Error(`Expected a six-digit hexadecimal color, received: ${hex}`);
  }
  const channels = [0, 2, 4].map(
    (offset) => Number.parseInt(normalized.slice(offset, offset + 2), 16) / 255,
  );
  const linear = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function contrastRatio(foreground: string, background: string): number {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)].sort(
    (a, b) => b - a,
  );
  return (lighter + 0.05) / (darker + 0.05);
}
