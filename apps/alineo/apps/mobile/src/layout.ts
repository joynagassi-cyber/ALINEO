import { useWindowDimensions } from "react-native";
import { getLayoutMode, type LayoutMode } from "./layout-mode";

export type { LayoutMode } from "./layout-mode";
export { getLayoutMode, layoutBreakpoints } from "./layout-mode";

export interface AppLayout {
  width: number;
  height: number;
  mode: LayoutMode;
  isPhone: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isWide: boolean;
  hasSidebar: boolean;
  hasContextPanel: boolean;
}

/** The single source for responsive shell and screen decisions. */
export function useLayout(): AppLayout {
  const { width, height } = useWindowDimensions();
  const mode = getLayoutMode(width);
  const isPhone = mode === "phone";
  const isTablet = mode === "tablet";
  const isDesktop = mode === "desktop";
  const isWide = mode === "wide";

  return {
    width,
    height,
    mode,
    isPhone,
    isTablet,
    isDesktop,
    isWide,
    hasSidebar: !isPhone,
    hasContextPanel: isDesktop || isWide,
  };
}
