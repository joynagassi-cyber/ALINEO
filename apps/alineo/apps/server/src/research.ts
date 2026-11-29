import { z } from "zod";

const GUTENDEX_ENDPOINT = "https://gutendex.com/books/";
const MAX_BOOK_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_YOUTUBE_PAGE_BYTES = 6 * 1024 * 1024;
const MAX_CAPTION_RESPONSE_BYTES = 1024 * 1024;
const RESEARCH_TIMEOUT_MS = 20_000;
const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const GUTENBERG_DOWNLOAD_HOSTS = new Set([
  "gutenberg.org",
  "www.gutenberg.org",
  "aleph.gutenberg.org",
]);
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);
const GUTENBERG_RIGHTS_NOTICE =
  "Project Gutenberg indique ces titres comme domaine public aux États-Unis. Ce statut ne confirme pas leur statut dans votre pays : vérifiez le droit applicable avant le téléchargement ou toute redistribution.";

const gutendexBookSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().min(1).max(500),
  authors: z.array(z.object({ name: z.string().max(250) }).passthrough()).optional(),
  languages: z.array(z.string().max(12)).optional(),
  copyright: z.boolean().optional(),
  download_count: z.number().int().nonnegative().optional(),
  formats: z.record(z.string(), z.string().nullable()).optional(),
});

export interface BookDownload {
  format: "epub" | "pdf" | "txt";
  label: string;
  url: string;
}

export interface PublicDomainBook {
  id: number;
  title: string;
  authors: string[];
  languages: string[];
  downloads: number;
  rights: "public-domain-us";
  formats: BookDownload[];
}

export interface PublicBookSearchResult {
  provider: "Project Gutenberg";
  query: string;
  rightsNotice: string;
  results: PublicDomainBook[];
  truncated: boolean;
}

function requestSignal(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(RESEARCH_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const announcedLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(announcedLength) && announcedLength > maxBytes)
    throw new Error("Research response exceeded its size limit");
  if (!response.body) throw new Error("Research response had no body");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error("Research response exceeded its size limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function safeGutenbergUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !GUTENBERG_DOWNLOAD_HOSTS.has(url.hostname.toLowerCase()) ||
      url.port ||
      url.username ||
      url.password
    )
      return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

function availableBookFormats(formats: Record<string, string | null>): BookDownload[] {
  const candidates: Array<{ mime: string; format: BookDownload["format"]; label: string }> = [
    { mime: "application/epub+zip", format: "epub", label: "EPUB" },
    { mime: "application/pdf", format: "pdf", label: "PDF" },
    { mime: "text/plain", format: "txt", label: "Texte" },
  ];
  return candidates.flatMap(({ mime, format, label }) => {
    const entry = Object.entries(formats).find(([key]) => key.toLowerCase().startsWith(mime));
    const url = safeGutenbergUrl(entry?.[1]);
    return url ? [{ format, label, url }] : [];
  });
}

/** Search Project Gutenberg, returning only results Gutendex explicitly marks public domain in the US. */
export async function searchPublicDomainBooks(
  query: string,
  options: { languages?: string[]; signal?: AbortSignal; fetcher?: typeof fetch } = {},
): Promise<PublicBookSearchResult> {
  const search = query.trim();
  if (!search || search.length > 160)
    throw new Error("Book search query must contain 1–160 characters");
  const languages = [
    ...new Set((options.languages ?? []).map((value) => value.trim().toLowerCase())),
  ]
    .filter((value) => /^[a-z]{2,3}$/.test(value))
    .slice(0, 5);
  const url = new URL(GUTENDEX_ENDPOINT);
  url.searchParams.set("search", search);
  if (languages.length) url.searchParams.set("languages", languages.join(","));

  const fetcher = options.fetcher ?? fetch;
  const response = await fetcher(url, {
    headers: { Accept: "application/json" },
    redirect: "error",
    signal: requestSignal(options.signal),
  });
  if (!response.ok) throw new Error(`Project Gutenberg catalogue returned HTTP ${response.status}`);
  const text = await readBoundedText(response, MAX_BOOK_RESPONSE_BYTES);
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error("Project Gutenberg catalogue returned invalid JSON");
  }
  const parsedPayload = z
    .object({ results: z.array(z.unknown()), next: z.string().nullable().optional() })
    .safeParse(payload);
  if (!parsedPayload.success)
    throw new Error("Project Gutenberg catalogue returned an invalid response");

  const results: PublicDomainBook[] = [];
  for (const candidate of parsedPayload.data.results) {
    const parsed = gutendexBookSchema.safeParse(candidate);
    if (!parsed.success || parsed.data.copyright !== false) continue;
    const formats = availableBookFormats(parsed.data.formats ?? {});
    if (!formats.length) continue;
    results.push({
      id: parsed.data.id,
      title: parsed.data.title,
      authors: (parsed.data.authors ?? []).map((author) => author.name).slice(0, 8),
      languages: (parsed.data.languages ?? []).filter((language) => /^[a-z]{2,3}$/i.test(language)),
      downloads: parsed.data.download_count ?? 0,
      rights: "public-domain-us",
      formats,
    });
    if (results.length >= 8) break;
  }

  return {
    provider: "Project Gutenberg",
    query: search,
    rightsNotice: GUTENBERG_RIGHTS_NOTICE,
    results,
    truncated:
      Boolean(parsedPayload.data.next) || parsedPayload.data.results.length > results.length,
  };
}

/** Accept only canonical public YouTube video URLs; ignore playlists, channels and search pages. */
export function youtubeVideoIdFromUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return undefined;
    const host = url.hostname.toLowerCase();
    let id: string | undefined;
    if (host === "youtu.be") {
      id = url.pathname.split("/").filter(Boolean)[0];
    } else if (YOUTUBE_HOSTS.has(host)) {
      if (url.pathname === "/watch") id = url.searchParams.get("v") ?? undefined;
      else id = /^\/(?:shorts|embed|live)\/([^/]+)/.exec(url.pathname)?.[1];
    } else {
      return undefined;
    }
    return id && YOUTUBE_VIDEO_ID.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  url: string;
  excerpt: string;
  publishedAt?: string;
}

/** Keep search results scoped to actual video pages, with no search-engine redirect URLs. */
export function filterYouTubeSearchResults(value: unknown): {
  results: YouTubeSearchResult[];
  truncated: boolean;
} {
  const parsed = z
    .object({ results: z.array(z.unknown()), truncated: z.boolean().optional() })
    .safeParse(value);
  if (!parsed.success) return { results: [], truncated: false };
  const seen = new Set<string>();
  const results: YouTubeSearchResult[] = [];
  for (const item of parsed.data.results) {
    const source = z
      .object({
        url: z.string().max(4096),
        title: z.string().nullish(),
        excerpts: z.array(z.string().max(20_000)).optional(),
        publish_date: z.string().nullish(),
      })
      .safeParse(item);
    if (!source.success) continue;
    const videoId = youtubeVideoIdFromUrl(source.data.url);
    if (!videoId || seen.has(videoId)) continue;
    seen.add(videoId);
    results.push({
      videoId,
      title: (source.data.title || "Vidéo YouTube").slice(0, 300),
      url: `https://www.youtube.com/watch?v=${videoId}`,
      excerpt: (source.data.excerpts ?? []).join(" ").slice(0, 1800),
      ...(source.data.publish_date ? { publishedAt: source.data.publish_date.slice(0, 100) } : {}),
    });
    if (results.length >= 8) break;
  }
  return {
    results,
    truncated: Boolean(parsed.data.truncated) || parsed.data.results.length > results.length,
  };
}

function parseJsonObjectAt(source: string, start: number): unknown | undefined {
  if (source[start] !== "{") return undefined;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < source.length; index++) {
    const character = source[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === "{") depth++;
    else if (character === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, index + 1));
        } catch {
          return undefined;
        }
      }
    }
  }
  return undefined;
}

function initialPlayerResponse(html: string): Record<string, unknown> | undefined {
  const markers = [/ytInitialPlayerResponse\s*=\s*/g, /"ytInitialPlayerResponse"\s*:\s*/g];
  for (const marker of markers) {
    marker.lastIndex = 0;
    let match = marker.exec(html);
    while (match) {
      let start = match.index + match[0].length;
      while (/\s/.test(html[start] ?? "")) start++;
      const parsed = parseJsonObjectAt(html, start);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
        return parsed as Record<string, unknown>;
      match = marker.exec(html);
    }
  }
  return undefined;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function youtubeCaptionTracks(player: Record<string, unknown>) {
  const captions = record(player.captions);
  const renderer = record(captions?.playerCaptionsTracklistRenderer);
  if (!Array.isArray(renderer?.captionTracks)) return [];
  return renderer.captionTracks.flatMap((candidate) => {
    const track = record(candidate);
    const baseUrl = track?.baseUrl;
    const languageCode = track?.languageCode;
    if (typeof baseUrl !== "string" || typeof languageCode !== "string") return [];
    const name = record(track?.name);
    return [
      {
        baseUrl,
        languageCode,
        label:
          typeof name?.simpleText === "string"
            ? name.simpleText
            : typeof name?.runs === "object" && Array.isArray(name.runs)
              ? String(record(name.runs[0])?.text ?? languageCode)
              : languageCode,
        autoGenerated: track?.kind === "asr",
      },
    ];
  });
}

function decodeXmlText(value: string): string {
  const decodeCodePoint = (value: string, radix: number) => {
    const codePoint = Number.parseInt(value, radix);
    if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) return "";
    try {
      return String.fromCodePoint(codePoint);
    } catch {
      return "";
    }
  };
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/&#x([\da-f]+);/gi, (_match, hex: string) => decodeCodePoint(hex, 16))
    .replace(/&#(\d+);/g, (_match, decimal: string) => decodeCodePoint(decimal, 10))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function captionText(value: string): string {
  let transcript = "";
  try {
    const parsed = JSON.parse(value) as unknown;
    const root = record(parsed);
    if (Array.isArray(root?.events)) {
      transcript = root.events
        .flatMap((event) => {
          const segments = record(event);
          if (!Array.isArray(segments?.segs)) return [];
          return segments.segs.flatMap((segment) => {
            const text = record(segment)?.utf8;
            return typeof text === "string" ? [text] : [];
          });
        })
        .join("");
    }
  } catch {
    // Some public captions are returned as XML rather than YouTube's JSON3 format.
  }
  if (!transcript) {
    transcript = [...value.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)]
      .map((match) => decodeXmlText(match[1] ?? ""))
      .join(" ");
  }
  return transcript
    .replace(/\p{Cc}/gu, (character) => ("\t\n\r".includes(character) ? character : ""))
    .replace(/\s+/g, " ")
    .trim();
}

export interface YouTubeTranscript {
  videoId: string;
  title: string;
  channel: string;
  url: string;
  language: string;
  autoGenerated: boolean;
  transcript: string;
  truncated: boolean;
}

/** Read only publicly exposed subtitle tracks from an explicitly identified YouTube video. */
export async function readYouTubeTranscript(
  videoId: string,
  options: { language?: string; signal?: AbortSignal; fetcher?: typeof fetch } = {},
): Promise<YouTubeTranscript> {
  if (!YOUTUBE_VIDEO_ID.test(videoId))
    throw new Error("A valid 11-character YouTube video ID is required");
  const preferredLanguage = options.language?.trim().slice(0, 12);
  const watchUrl = new URL("https://www.youtube.com/watch");
  watchUrl.searchParams.set("v", videoId);
  if (preferredLanguage) watchUrl.searchParams.set("hl", preferredLanguage);

  const fetcher = options.fetcher ?? fetch;
  const signal = requestSignal(options.signal);
  const response = await fetcher(watchUrl, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": preferredLanguage ? `${preferredLanguage},en;q=0.7` : "en,fr;q=0.7",
      "User-Agent": "Mozilla/5.0 (compatible; AlineoPublicResearch/1.0; +https://www.youtube.com/)",
    },
    redirect: "error",
    signal,
  });
  if (!response.ok) throw new Error(`YouTube returned HTTP ${response.status}`);
  const html = await readBoundedText(response, MAX_YOUTUBE_PAGE_BYTES);
  const player = initialPlayerResponse(html);
  if (!player) throw new Error("YouTube did not expose public video metadata");

  const playability = record(player.playabilityStatus);
  if (typeof playability?.status === "string" && playability.status !== "OK")
    throw new Error("This video is unavailable for public playback");
  const details = record(player.videoDetails);
  const tracks = youtubeCaptionTracks(player);
  if (!tracks.length) throw new Error("This video does not expose public subtitles");

  const preferred = preferredLanguage?.toLowerCase();
  const track =
    (preferred && tracks.find((item) => item.languageCode.toLowerCase() === preferred)) ||
    (preferred &&
      tracks.find(
        (item) => item.languageCode.toLowerCase().split("-")[0] === preferred.split("-")[0],
      )) ||
    tracks.find((item) => !item.autoGenerated) ||
    tracks[0];
  if (!track) throw new Error("No public subtitle track was available");

  let captionsUrl: URL;
  try {
    captionsUrl = new URL(track.baseUrl);
  } catch {
    throw new Error("YouTube returned an invalid public subtitle address");
  }
  if (
    captionsUrl.protocol !== "https:" ||
    !YOUTUBE_HOSTS.has(captionsUrl.hostname.toLowerCase()) ||
    captionsUrl.port ||
    captionsUrl.username ||
    captionsUrl.password
  )
    throw new Error("YouTube returned an unsupported subtitle address");
  captionsUrl.searchParams.set("fmt", "json3");
  const captionsResponse = await fetcher(captionsUrl, {
    headers: { Accept: "application/json,text/xml;q=0.9,*/*;q=0.5" },
    redirect: "error",
    signal,
  });
  if (!captionsResponse.ok)
    throw new Error(`Public YouTube subtitles returned HTTP ${captionsResponse.status}`);
  const rawCaptions = await readBoundedText(captionsResponse, MAX_CAPTION_RESPONSE_BYTES);
  const fullTranscript = captionText(rawCaptions);
  if (!fullTranscript) throw new Error("YouTube returned an empty public subtitle track");
  const transcript = Array.from(fullTranscript).slice(0, 20_000).join("");

  return {
    videoId,
    title: typeof details?.title === "string" ? details.title.slice(0, 300) : "Vidéo YouTube",
    channel: typeof details?.author === "string" ? details.author.slice(0, 200) : "",
    url: `https://www.youtube.com/watch?v=${videoId}`,
    language: track.label.slice(0, 80),
    autoGenerated: track.autoGenerated,
    transcript,
    truncated: transcript.length < fullTranscript.length,
  };
}
