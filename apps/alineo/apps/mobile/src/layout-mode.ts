export type LayoutMode = "phone" | "tablet" | "desktop" | "wide";

export const layoutBreakpoints = Object.freeze({
  tablet: 640,
  desktop: 1024,
  wide: 1440,
});

/** Pure breakpoint classifier. Invalid widths fail closed to the phone layout. */
export function getLayoutMode(width: number): LayoutMode {
  if (!Number.isFinite(width) || width <= 0) return "phone";
  if (width < layoutBreakpoints.tablet) return "phone";
  if (width < layoutBreakpoints.desktop) return "tablet";
  if (width < layoutBreakpoints.wide) return "desktop";
  return "wide";
}
