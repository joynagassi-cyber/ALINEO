import { createGenerativeUI } from "@copilotkit/react-native/generative-ui";
import { ExternalLink, Sparkles } from "lucide-react-native";
import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { z } from "zod";
import { Card, colors, ErrorNotice, s } from "./ui";

function safePublicUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function ResearchCard({
  title,
  summary,
  source,
  url,
}: {
  title: string;
  summary: string;
  source?: string;
  url?: string;
}) {
  const [linkError, setLinkError] = useState("");
  const target = url ? safePublicUrl(url) : undefined;
  return (
    <Card
      style={{ padding: 16, gap: 10, backgroundColor: colors.sky, maxWidth: 520, width: "100%" }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
        <Sparkles size={17} color={colors.accentDark} />
        <Text style={[s.heading, { flex: 1 }]}>{title}</Text>
      </View>
      {!!source && <Text style={s.small}>{source}</Text>}
      <Text selectable style={s.text}>
        {summary}
      </Text>
      {!!target && (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Ouvrir la source : ${title}`}
          onPress={() => {
            setLinkError("");
            void Linking.openURL(target).catch(() =>
              setLinkError("Impossible d’ouvrir cette source."),
            );
          }}
          style={{ flexDirection: "row", alignItems: "center", gap: 7, minHeight: 44 }}
        >
          <ExternalLink size={16} color={colors.accentDark} />
          <Text style={{ color: colors.accentDark, fontWeight: "600" }}>Ouvrir la source</Text>
        </Pressable>
      )}
      <ErrorNotice error={linkError} />
    </Card>
  );
}

/** Native A2UI catalog used by the chat renderer; only public, read-only research cards are exposed. */
export const alineoChatUI = createGenerativeUI({
  id: "alineo/chat-research@1",
  components: {
    ResearchCard: {
      component: ResearchCard,
      description:
        "A read-only card for a useful fact or source already present in the conversation. Never invent facts or URLs. Use an HTTPS source URL only when it was returned by a successful search or page read.",
      props: z.object({
        title: z.string().trim().min(1).max(180),
        summary: z.string().max(1200),
        source: z.string().max(140).optional(),
        url: z.string().url().max(4096).optional(),
      }),
    },
  },
});
