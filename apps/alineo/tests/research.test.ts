import assert from "node:assert/strict";
import { test } from "node:test";
import {
  filterYouTubeSearchResults,
  readYouTubeTranscript,
  searchPublicDomainBooks,
  youtubeVideoIdFromUrl,
} from "../apps/server/src/research.ts";

function response(body: string, contentType = "application/json") {
  return new Response(body, { status: 200, headers: { "content-type": contentType } });
}

const gutenbergBook = {
  id: 1342,
  title: "Pride and Prejudice",
  authors: [{ name: "Austen, Jane" }],
  languages: ["en"],
  copyright: false,
  download_count: 123,
  formats: {
    "application/epub+zip": "https://www.gutenberg.org/ebooks/1342.epub.images",
    "application/pdf": "https://www.gutenberg.org/files/1342/1342-pdf.pdf",
    "text/plain; charset=utf-8": "https://aleph.gutenberg.org/cache/epub/1342/pg1342.txt",
    "text/html": "https://www.gutenberg.org/ebooks/1342.html.images",
  },
};

test("book search returns only explicitly US-public-domain titles and offered Gutenberg formats", async () => {
  const requests: { url: URL; init?: RequestInit }[] = [];
  const payload = {
    next: "https://gutendex.com/books/?page=2",
    results: [
      gutenbergBook,
      { ...gutenbergBook, id: 2, title: "Copyrighted", copyright: true },
      { ...gutenbergBook, id: 3, title: "Unknown status", copyright: undefined },
      {
        ...gutenbergBook,
        id: 4,
        title: "No offered format",
        formats: { "application/epub+zip": "https://example.org/book.epub" },
      },
      {
        ...gutenbergBook,
        id: 5,
        title: "Unsafe download host",
        formats: { "application/pdf": "https://gutenberg.org.attacker.test/book.pdf" },
      },
    ],
  };
  const result = await searchPublicDomainBooks("  Pride and Prejudice  ", {
    languages: ["EN", "fr", "fr", "../../"],
    fetcher: async (input, init) => {
      requests.push({ url: new URL(String(input)), init });
      return response(JSON.stringify(payload));
    },
  });

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url.hostname, "gutendex.com");
  assert.equal(requests[0].url.searchParams.get("search"), "Pride and Prejudice");
  assert.equal(requests[0].url.searchParams.get("languages"), "en,fr");
  assert.equal(requests[0].init?.redirect, "error");
  assert.equal(result.provider, "Project Gutenberg");
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].rights, "public-domain-us");
  assert.deepEqual(
    result.results[0].formats.map(({ format }) => format),
    ["epub", "pdf", "txt"],
  );
  assert.ok(
    result.results[0].formats.every(({ url }) => new URL(url).hostname.endsWith("gutenberg.org")),
  );
  assert.match(result.rightsNotice, /aux États-Unis/);
  assert.match(result.rightsNotice, /votre pays/);
  assert.equal(result.truncated, true);
});

test("book search rejects malformed queries and never treats a file from an unoffered MIME type as a download", async () => {
  await assert.rejects(
    searchPublicDomainBooks("  ", { fetcher: async () => response("{}") }),
    /1–160/,
  );
  let requests = 0;
  const result = await searchPublicDomainBooks("title", {
    fetcher: async () => {
      requests++;
      return response(
        JSON.stringify({
          results: [
            {
              ...gutenbergBook,
              formats: {
                "application/epub+zip": "https://www.gutenberg.org.evil.test/book.epub",
                "application/pdf": "http://www.gutenberg.org/book.pdf",
                "text/plain": "https://example.org/book.txt",
                "application/x-msdownload": "https://www.gutenberg.org/book.exe",
              },
            },
          ],
        }),
      );
    },
  });
  assert.equal(requests, 1);
  assert.deepEqual(result.results, []);
});

test("YouTube URL parsing accepts video pages only", () => {
  assert.equal(
    youtubeVideoIdFromUrl("https://www.youtube.com/watch?v=abcdefghijk&list=PL123"),
    "abcdefghijk",
  );
  assert.equal(youtubeVideoIdFromUrl("https://youtu.be/abcdefghijk?t=24"), "abcdefghijk");
  assert.equal(youtubeVideoIdFromUrl("https://m.youtube.com/shorts/abcdefghijk"), "abcdefghijk");
  assert.equal(youtubeVideoIdFromUrl("https://youtube.com/embed/abcdefghijk"), "abcdefghijk");
  assert.equal(youtubeVideoIdFromUrl("http://www.youtube.com/watch?v=abcdefghijk"), undefined);
  assert.equal(
    youtubeVideoIdFromUrl("https://youtube.com.attacker.test/watch?v=abcdefghijk"),
    undefined,
  );
  assert.equal(youtubeVideoIdFromUrl("https://www.youtube.com/channel/abcdefghijk"), undefined);
  assert.equal(youtubeVideoIdFromUrl("https://www.youtube.com/watch?v=short"), undefined);
});

test("YouTube search results are deduplicated, bounded and filtered to canonical video URLs", () => {
  const result = filterYouTubeSearchResults({
    truncated: false,
    results: [
      {
        url: "https://www.youtube.com/watch?v=abcdefghijk&list=playlist",
        title: "T".repeat(400),
        excerpts: ["E".repeat(2200)],
        publish_date: "2026-01-01",
      },
      { url: "https://youtu.be/abcdefghijk", title: "Duplicate video", excerpts: [] },
      {
        url: "https://www.youtube.com/shorts/lmnopqrstuv",
        title: "Short video",
        excerpts: ["Public excerpt"],
      },
      { url: "https://www.youtube.com/channel/abcdefghijk", title: "Not a video", excerpts: [] },
      {
        url: "https://example.org/?next=https://youtube.com/watch?v=zyxwvutsrqp",
        title: "Redirect",
        excerpts: [],
      },
    ],
  });
  assert.equal(result.results.length, 2);
  assert.equal(result.results[0].videoId, "abcdefghijk");
  assert.equal(result.results[0].url, "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(result.results[0].title.length, 300);
  assert.equal(result.results[0].excerpt.length, 1800);
  assert.equal(result.results[1].videoId, "lmnopqrstuv");
  assert.equal(result.truncated, true);
});

function youtubeHtml(
  captionUrl: string,
  tracks = [
    {
      baseUrl: captionUrl,
      languageCode: "fr",
      name: { simpleText: "Français" },
      kind: "asr",
    },
  ],
) {
  const player = {
    playabilityStatus: { status: "OK" },
    videoDetails: { title: "A public video", author: "Alineo research" },
    captions: { playerCaptionsTracklistRenderer: { captionTracks: tracks } },
  };
  return `<script>var ytInitialPlayerResponse = ${JSON.stringify(player)};</script>`;
}

test("YouTube transcript reader uses a public subtitle track and returns a bounded transcript, not video playback", async () => {
  const requests: { url: URL; init?: RequestInit }[] = [];
  let call = 0;
  const transcript = await readYouTubeTranscript("abcdefghijk", {
    language: "fr",
    fetcher: async (input, init) => {
      requests.push({ url: new URL(String(input)), init });
      call++;
      if (call === 1)
        return response(
          youtubeHtml("https://www.youtube.com/api/timedtext?v=abcdefghijk"),
          "text/html",
        );
      return response(
        JSON.stringify({ events: [{ segs: [{ utf8: "Bonjour" }, { utf8: " le monde." }] }] }),
      );
    },
  });

  assert.equal(call, 2);
  assert.equal(requests[0].url.hostname, "www.youtube.com");
  assert.equal(requests[0].url.searchParams.get("hl"), "fr");
  assert.equal(requests[1].url.hostname, "www.youtube.com");
  assert.equal(requests[1].url.searchParams.get("fmt"), "json3");
  assert.equal(
    requests.every(({ init }) => init?.redirect === "error"),
    true,
  );
  assert.equal(
    requests.every(({ init }) => init?.credentials !== "include"),
    true,
  );
  assert.deepEqual(transcript, {
    videoId: "abcdefghijk",
    title: "A public video",
    channel: "Alineo research",
    url: "https://www.youtube.com/watch?v=abcdefghijk",
    language: "Français",
    autoGenerated: true,
    transcript: "Bonjour le monde.",
    truncated: false,
  });
});

test("YouTube transcript reader refuses private captions and caps transcript length", async () => {
  let call = 0;
  await assert.rejects(
    readYouTubeTranscript("abcdefghijk", {
      fetcher: async () => {
        call++;
        return response(youtubeHtml("https://attacker.test/captions"), "text/html");
      },
    }),
    /unsupported subtitle address/,
  );
  assert.equal(call, 1, "an unsupported subtitle host is never fetched");

  call = 0;
  const transcript = await readYouTubeTranscript("abcdefghijk", {
    fetcher: async () => {
      call++;
      if (call === 1)
        return response(
          youtubeHtml("https://www.youtube.com/api/timedtext?v=abcdefghijk", [
            {
              baseUrl: "https://www.youtube.com/api/timedtext?v=abcdefghijk",
              languageCode: "en",
              name: { simpleText: "English" },
              kind: "asr",
            },
          ]),
          "text/html",
        );
      return response(JSON.stringify({ events: [{ segs: [{ utf8: "x".repeat(20_100) }] }] }));
    },
  });
  assert.equal(transcript.transcript.length, 20_000);
  assert.equal(transcript.truncated, true);
});
