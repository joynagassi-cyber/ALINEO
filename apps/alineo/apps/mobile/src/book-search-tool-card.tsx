import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { BookOpen, Download, ExternalLink, Search } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, Text, View } from "react-native";
import { z } from "zod";
import { Card, colors, ErrorNotice, s } from "./ui";

const downloadSchema = z.object({
  format: z.enum(["epub", "pdf", "txt"]),
  label: z.string(),
  url: z.string().url({ protocol: /^https$/ }),
});
const bookSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  authors: z.array(z.string()),
  languages: z.array(z.string()),
  downloads: z.number().nonnegative(),
  rights: z.literal("public-domain-us"),
  formats: z.array(downloadSchema),
});
const resultSchema = z.object({
  provider: z.literal("Project Gutenberg"),
  query: z.string(),
  rightsNotice: z.string(),
  results: z.array(bookSchema),
  truncated: z.boolean(),
});
const errorSchema = z.object({ error: z.string() });
const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;
const TRUSTED_DOWNLOAD_HOSTS = new Set([
  "gutenberg.org",
  "www.gutenberg.org",
  "aleph.gutenberg.org",
]);

function parseResult(result: unknown) {
  if (typeof result !== "string") return result;
  try {
    return JSON.parse(result);
  } catch {
    return undefined;
  }
}

function trustedDownloadUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      TRUSTED_DOWNLOAD_HOSTS.has(url.hostname.toLowerCase())
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function downloadMetadata(format: "epub" | "pdf" | "txt") {
  if (format === "epub")
    return { mimeType: "application/epub+zip", UTI: "org.idpf.epub-container" };
  if (format === "pdf") return { mimeType: "application/pdf", UTI: "com.adobe.pdf" };
  return { mimeType: "text/plain", UTI: "public.plain-text" };
}

export function BookSearchToolCard({ result, loading }: { result: unknown; loading: boolean }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const value = parseResult(result);
  const failure = errorSchema.safeParse(value);
  const parsed = resultSchema.safeParse(value);
  const failed = failure.success
    ? failure.data.error
    : !loading && !parsed.success
      ? "Le catalogue de livres n’a pas renvoyé de résultats lisibles."
      : "";

  async function download(bookId: number, format: z.infer<typeof downloadSchema>) {
    const url = trustedDownloadUrl(format.url);
    if (!url) {
      setError("Lien de téléchargement non approuvé.");
      return;
    }
    setBusy(`${bookId}:${format.format}`);
    setError("");
    try {
      if (Platform.OS === "web") {
        await Linking.openURL(url);
        return;
      }
      const directory = FileSystem.cacheDirectory;
      if (!directory) throw new Error("Le stockage temporaire n’est pas disponible.");
      const destination = `${directory}alineo-livre-${bookId}.${format.format}`;
      await FileSystem.deleteAsync(destination, { idempotent: true });
      const downloaded = await FileSystem.downloadAsync(url, destination);
      if (downloaded.status < 200 || downloaded.status >= 300)
        throw new Error(`Le téléchargement a échoué (HTTP ${downloaded.status}).`);
      const info = await FileSystem.getInfoAsync(destination);
      if (!info.exists || !info.size) throw new Error("Le fichier téléchargé est vide.");
      if (info.size > MAX_DOWNLOAD_BYTES) {
        await FileSystem.deleteAsync(destination, { idempotent: true });
        throw new Error("Le livre dépasse la limite de 25 Mo.");
      }
      if (!(await Sharing.isAvailableAsync()))
        throw new Error("Le partage de fichiers n’est pas disponible sur cet appareil.");
      await Sharing.shareAsync(destination, downloadMetadata(format.format));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy("");
    }
  }

  return (
    <Card
      style={{ padding: 14, gap: 12, backgroundColor: colors.sky, maxWidth: 520, width: "100%" }}
    >
      <View style={[s.row, { gap: 10 }]}>
        {loading ? (
          <ActivityIndicator size="small" color={colors.accentDark} />
        ) : (
          <Search size={18} color={colors.accentDark} />
        )}
        <Text style={[s.heading, { flex: 1 }]}>
          {failed
            ? "La recherche de livres a échoué"
            : loading
              ? "Recherche dans Project Gutenberg…"
              : "Résultats du catalogue Project Gutenberg"}
        </Text>
        {!loading && parsed.success && <Text style={s.small}>Project Gutenberg</Text>}
      </View>
      {!loading && parsed.success && (
        <>
          <Text style={s.small}>{parsed.data.rightsNotice}</Text>
          {parsed.data.results.length ? (
            parsed.data.results.map((book) => (
              <View
                key={book.id}
                style={{ gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line }}
              >
                <View style={[s.row, { alignItems: "flex-start", gap: 9 }]}>
                  <BookOpen size={17} color={colors.accentDark} style={{ marginTop: 2 }} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={[s.text, { fontWeight: "700" }]}>{book.title}</Text>
                    {!!book.authors.length && (
                      <Text style={s.small}>{book.authors.join(", ")}</Text>
                    )}
                    <Text style={s.small}>
                      {book.languages.join(", ").toUpperCase() || "Langue non précisée"} · Domaine
                      public selon le catalogue US
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`Ouvrir la fiche Project Gutenberg : ${book.title}`}
                    onPress={() =>
                      void Linking.openURL(`https://www.gutenberg.org/ebooks/${book.id}`).catch(
                        () => setError("Impossible d’ouvrir la fiche du livre."),
                      )
                    }
                    style={{
                      minWidth: 40,
                      minHeight: 40,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <ExternalLink size={16} color={colors.accentDark} />
                  </Pressable>
                </View>
                <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
                  {book.formats.map((format) => {
                    const key = `${book.id}:${format.format}`;
                    return (
                      <Pressable
                        key={format.format}
                        accessibilityRole="button"
                        accessibilityLabel={`Télécharger ${book.title} au format ${format.label}`}
                        accessibilityState={{ busy: busy === key, disabled: !!busy }}
                        disabled={!!busy}
                        onPress={() => void download(book.id, format)}
                        style={({ pressed }) => ({
                          ...s.row,
                          gap: 6,
                          minHeight: 42,
                          paddingHorizontal: 11,
                          borderRadius: 12,
                          backgroundColor: pressed ? colors.disabled : colors.card,
                          opacity: busy && busy !== key ? 0.55 : 1,
                        })}
                      >
                        {busy === key ? (
                          <ActivityIndicator size="small" color={colors.accentDark} />
                        ) : (
                          <Download size={15} color={colors.accentDark} />
                        )}
                        <Text style={[s.small, { color: colors.text, fontWeight: "600" }]}>
                          {Platform.OS === "web"
                            ? `Ouvrir / télécharger ${format.label}`
                            : `Télécharger ${format.label}`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))
          ) : (
            <Text style={s.muted}>Aucun titre admissible trouvé dans ce catalogue.</Text>
          )}
          {parsed.data.truncated && (
            <Text style={s.small}>La recherche est limitée aux premiers titres du catalogue.</Text>
          )}
        </>
      )}
      <ErrorNotice error={failed || error} />
    </Card>
  );
}
