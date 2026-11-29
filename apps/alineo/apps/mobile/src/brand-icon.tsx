import { useId } from "react";
import { SvgXml } from "react-native-svg";
import exa from "thesvg/exa";
import gemini from "thesvg/gemini";
import github from "thesvg/github";
import gmail2026 from "thesvg/gmail-2026";
import google from "thesvg/google";
import googleCalendar2026 from "thesvg/google-calendar-2026";
import googleDocs2026 from "thesvg/google-docs-2026";
import googleDrive2026 from "thesvg/google-drive-2026";
import googleMaps from "thesvg/google-maps";
import googleSheets2026 from "thesvg/google-sheets-2026";
import googleSlides2026 from "thesvg/google-slides-2026";
import groq from "thesvg/groq";
import jinaAi from "thesvg/jina-ai";
import notion from "thesvg/notion";
import tavily from "thesvg/tavily";
import youtube from "thesvg/youtube";
import type { ModelProviderId } from "../../../packages/domain/src/model-providers";
import { useAppearance } from "./design-tokens";
import { agnesDarkSvg, agnesLightSvg, zenmuxDarkSvg, zenmuxLightSvg } from "./model-provider-logos";
import { scopeSvgIds } from "./svg-scope";

export type BrandIconName =
  | "gmail-2026"
  | "google"
  | "google-calendar-2026"
  | "github"
  | "notion"
  | "google-docs-2026"
  | "google-drive-2026"
  | "google-sheets-2026"
  | "google-slides-2026"
  | "youtube"
  | "google-maps"
  | "groq"
  | "tavily"
  | "jina-ai"
  | "exa";

const brandIcons = {
  "gmail-2026": gmail2026,
  google,
  "google-calendar-2026": googleCalendar2026,
  github,
  notion,
  "google-docs-2026": googleDocs2026,
  "google-drive-2026": googleDrive2026,
  "google-sheets-2026": googleSheets2026,
  "google-slides-2026": googleSlides2026,
  youtube,
  "google-maps": googleMaps,
  groq,
  tavily,
  "jina-ai": jinaAi,
  exa,
} satisfies Record<BrandIconName, typeof gmail2026>;

/** Small service marks for connector rows; Lucide remains the UI-control icon set. */
export function BrandIcon({ name, size = 21 }: { name: BrandIconName; size?: number }) {
  const id = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const xml = scopeSvgIds(brandIcons[name].svg, `alineo-${name}-${id}`);
  return <SvgXml xml={xml} width={size} height={size} accessible={false} />;
}

/** The model-provider screen displays a recognizable mark for each supported provider. */
export function hasModelProviderLogo(provider: ModelProviderId) {
  return (
    provider === "agnes" ||
    provider === "openrouter" ||
    provider === "google" ||
    provider === "groq" ||
    provider === "zenmux"
  );
}

// Official OpenRouter brand glyphs: Grape on transparent for light surfaces; Volt on Ink for dark.
// The old network-routing arrows in thesvg/openrouter are deliberately not used.
const openrouterLightSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="730" viewBox="0 0 1024 730" fill="none"><path d="M795.893 0C915.776 0 1012.95 97.9963 1012.95 218.88C1012.95 339.764 915.776 437.76 795.893 437.76L1011.2 654.869C1038.55 682.447 1019.18 729.6 980.504 729.6H361.77C161.97 729.6 0 566.273 0 364.8C0 163.327 161.97 0 361.77 0L795.893 0ZM361.77 145.92C241.89 145.92 144.708 243.916 144.708 364.8C144.708 485.684 241.89 583.68 361.77 583.68C481.649 583.68 578.831 485.684 578.831 364.8C578.831 243.916 481.649 145.92 361.77 145.92Z" fill="#7624F4"/></svg>`;
const openrouterDarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="0" y="0" width="48" height="48" fill="#03080A"/><path d="M34.127 10.969C38.406 10.969 41.875 14.467 41.875 18.781C41.875 23.096 38.406 26.594 34.127 26.594L41.812 34.343C42.788 35.328 42.097 37.011 40.716 37.011H18.632C11.5 37.011 5.719 31.181 5.719 23.99C5.719 16.798 11.5 10.969 18.632 10.969H34.127ZM18.632 16.177C14.353 16.177 10.884 19.675 10.884 23.99C10.884 28.304 14.353 31.802 18.632 31.802C22.91 31.802 26.379 28.304 26.379 23.99C26.379 19.675 22.91 16.177 18.632 16.177Z" fill="#C8FF00"/></svg>`;

/** Provider marks are shown for recognition, with source-provided variants on themed surfaces. */
export function ModelProviderLogo({
  provider,
  size = 24,
}: {
  provider: ModelProviderId;
  size?: number;
}) {
  const { appearance } = useAppearance();
  const id = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const namespace = `alineo-provider-${provider}-${id}`;
  const dark = appearance.scheme === "dark";
  if (provider === "openrouter") {
    return (
      <SvgXml
        xml={scopeSvgIds(dark ? openrouterDarkSvg : openrouterLightSvg, namespace)}
        width={size}
        height={dark ? size : (size * 730) / 1024}
        accessible={false}
      />
    );
  }
  const xml =
    provider === "agnes"
      ? dark
        ? agnesLightSvg
        : agnesDarkSvg
      : provider === "google"
        ? gemini.svg
        : provider === "groq"
          ? groq.svg
          : dark
            ? zenmuxLightSvg
            : zenmuxDarkSvg;
  return <SvgXml xml={scopeSvgIds(xml, namespace)} width={size} height={size} accessible={false} />;
}
