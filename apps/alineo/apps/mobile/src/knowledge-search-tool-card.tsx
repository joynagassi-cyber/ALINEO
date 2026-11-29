import { BookOpen, Sparkles } from "lucide-react-native";
import { useContext } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { z } from "zod";
import { BrowserRunContext } from "./browser-tool-card";
import { Card, Chip, colors, ErrorNotice, s } from "./ui";

const resultSchema = z.object({
  query: z.string(),
  message: z.string().optional(),
  results: z.array(
    z.object({
      citation: z.string().max(700),
      title: z.string().max(500),
      author: z.string().max(300).optional(),
      language: z.enum(["fr", "en"]),
      similarity: z.number().finite(),
      content: z.string().max(12_000),
    }),
  ),
});

export function KnowledgeSearchToolCard({
  result,
  loading,
}: {
  result: unknown;
  loading: boolean;
}) {
  const { active } = useContext(BrowserRunContext);
  const working = loading && active;
  let value = result;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      value = undefined;
    }
  }
  const failure = z.object({ error: z.string() }).safeParse(value);
  const parsed = resultSchema.safeParse(value);
  const error = failure.success
    ? failure.data.error
    : !loading && !parsed.success
      ? "La bibliothèque n’a pas renvoyé de résultats lisibles."
      : "";
  const results = parsed.success ? parsed.data.results : [];

  return (
    <Card
      style={{ padding: 14, gap: 10, backgroundColor: colors.sky, maxWidth: 520, width: "100%" }}
    >
      <View style={[s.row, { gap: 9 }]}>
        {working ? (
          <ActivityIndicator size="small" color={colors.accentDark} />
        ) : (
          <BookOpen size={18} color={colors.accentDark} />
        )}
        <Text style={[s.text, { flex: 1, fontWeight: "600" }]}>
          {error
            ? "Recherche de la bibliothèque interrompue"
            : working
              ? "Recherche dans la bibliothèque privée…"
              : loading
                ? "Recherche interrompue"
                : results.length
                  ? `${results.length} extrait${results.length > 1 ? "s" : ""} au-dessus du seuil`
                  : "Aucune information trouvée dans la bibliothèque"}
        </Text>
        {!loading && parsed.success && <Sparkles size={16} color={colors.accentDark} />}
      </View>
      {!loading && parsed.success && results.length === 0 ? (
        <Text style={s.muted}>
          {parsed.data.message || "Je n’ai pas trouvé cette information dans la bibliothèque."}
        </Text>
      ) : null}
      {!loading && parsed.success
        ? results.map((hit) => (
            <View
              key={`${hit.citation}:${hit.similarity}:${hit.content}`}
              style={{ gap: 5, paddingTop: 9, borderTopWidth: 1, borderTopColor: colors.line }}
            >
              <View style={[s.row, { gap: 7, flexWrap: "wrap" }]}>
                <Text style={[s.text, { flex: 1, fontWeight: "700" }]}>{hit.citation}</Text>
                <Chip>{hit.similarity.toFixed(3)}</Chip>
              </View>
              {hit.author ? <Text style={s.small}>{hit.author}</Text> : null}
              <Text selectable style={s.small}>
                {hit.content.length > 520 ? `${hit.content.slice(0, 520).trimEnd()}…` : hit.content}
              </Text>
            </View>
          ))
        : null}
      <ErrorNotice error={error} />
    </Card>
  );
}
