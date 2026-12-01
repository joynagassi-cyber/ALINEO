import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type {
  KnowledgeBaseSnapshot,
  KnowledgeHit,
  KnowledgeSearchResponse,
} from "../../../packages/domain/src/knowledge.ts";
import { useLayout } from "./layout";
import {
  Button,
  Card,
  CheckRow,
  Chip,
  colors,
  Empty,
  ErrorNotice,
  Field,
  Heading,
  LoadingNotice,
  SectionHeading,
  s,
} from "./ui";
import { useWorkspace } from "./workspace";

function languageLabel(language: "fr" | "en") {
  return language === "fr" ? "Français" : "English";
}

function KnowledgeResult({ hit }: { hit: KnowledgeHit }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = hit.content.length > 380;
  const excerpt = isLong && !expanded ? `${hit.content.slice(0, 380).trimEnd()}…` : hit.content;
  return (
    <Card style={{ gap: 8, padding: 16 }}>
      <View style={[s.row, { justifyContent: "space-between", gap: 10, alignItems: "flex-start" }]}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text numberOfLines={2} style={[s.text, { fontWeight: "700" }]}>
            {hit.citation}
          </Text>
          <Text style={s.small}>
            {hit.author ? `${hit.author} · ` : ""}
            {languageLabel(hit.language)}
          </Text>
        </View>
        <BookOpen size={16} color={colors.accentDark} />
      </View>
      <Text selectable style={[s.text, { fontSize: 14, lineHeight: 21 }]}>
        {excerpt}
      </Text>
      {isLong && (
        <Button small onPress={() => setExpanded((value) => !value)}>
          {expanded ? "Réduire l’extrait" : "Lire l’extrait complet"}
        </Button>
      )}
    </Card>
  );
}

export function KnowledgeBaseScreen() {
  const { api, workspace, ask, notify, refresh } = useWorkspace();
  const layout = useLayout();
  const sideBySide = layout.hasContextPanel && layout.width >= 1280;
  const [snapshot, setSnapshot] = useState<KnowledgeBaseSnapshot>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [docId, setDocId] = useState("");
  const [searchResult, setSearchResult] = useState<KnowledgeSearchResponse>();
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [skillBusy, setSkillBusy] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showSourceFilters, setShowSourceFilters] = useState(false);
  const [showSources, setShowSources] = useState(false);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      setSnapshot(await api.request<KnowledgeBaseSnapshot>("/api/knowledge"));
    } catch (error) {
      setSnapshot(undefined);
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  async function toggleSkill(enabled: boolean) {
    setSkillBusy(true);
    setLoadError("");
    try {
      const persisted = await api.request<{ enabled: boolean }>(
        "/api/knowledge/skill",
        { enabled },
        "PUT",
      );
      setSnapshot((current) =>
        current ? { ...current, skill: { ...current.skill, enabled: persisted.enabled } } : current,
      );
      await refresh().catch(() => {});
      notify(
        enabled
          ? "La compétence Bibliothèque est activée."
          : "La compétence Bibliothèque est désactivée.",
      );
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error));
      try {
        setSnapshot(await api.request<KnowledgeBaseSnapshot>("/api/knowledge"));
      } catch {
        setSnapshot(undefined);
      }
    } finally {
      setSkillBusy(false);
    }
  }

  async function search() {
    const question = query.trim();
    if (question.length < 2 || !snapshot?.configured) return;
    setSearchBusy(true);
    setSearchError("");
    setSearchResult(undefined);
    try {
      const result = await api.request<KnowledgeSearchResponse>("/api/knowledge/search", {
        query: question,
        ...(docId ? { docId } : {}),
      });
      setSearchResult(result);
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : String(error));
    } finally {
      setSearchBusy(false);
    }
  }

  const canAskInChat = Boolean(
    workspace.runtime.agentBackend === "model" &&
      workspace.runtime.configured &&
      workspace.runtime.knowledgeBaseConfigured &&
      workspace.runtime.knowledgeSkillEnabled !== false &&
      snapshot?.skill.enabled,
  );
  const skillStatus = loading
    ? "Vérification"
    : !snapshot
      ? "Indisponible"
      : !snapshot.configured
        ? "À configurer"
        : snapshot.skill.enabled
          ? "Activée"
          : "Désactivée";
  const resultsContent = searchResult ? (
    <View style={{ gap: 10, marginTop: 4 }}>
      <View style={[s.row, { justifyContent: "space-between", gap: 10, flexWrap: "wrap" }]}>
        <Text style={s.small}>
          {searchResult.results.length
            ? `${searchResult.results.length} extrait${searchResult.results.length > 1 ? "s" : ""} trouvé${searchResult.results.length > 1 ? "s" : ""}`
            : "Aucun extrait trouvé"}
        </Text>
        {searchResult.results.length > 0 && (
          <Button
            small
            icon={Sparkles}
            disabled={!canAskInChat}
            hint={
              !canAskInChat
                ? "Configurez un modèle Alineo dans Applications et activez la compétence dans Bibliothèque."
                : undefined
            }
            onPress={() => ask(`Recherche dans la bibliothèque : ${searchResult.query}`)}
          >
            Demander une réponse sourcée
          </Button>
        )}
      </View>
      {!searchResult.results.length ? (
        <Empty
          icon={Search}
          title="Information non trouvée"
          detail={
            searchResult.message ||
            "Essayez de reformuler votre question ou de choisir une autre source."
          }
        />
      ) : (
        searchResult.results.map((hit) => (
          <KnowledgeResult key={`${hit.citation}:${hit.similarity}:${hit.content}`} hit={hit} />
        ))
      )}
    </View>
  ) : null;

  return (
    <View style={{ gap: 16 }}>
      <Card style={{ gap: 12 }}>
        <View style={[s.row, { gap: 12, alignItems: "flex-start" }]}>
          <View style={[s.iconBox, { backgroundColor: colors.lavender }]}>
            <ShieldCheck size={20} color={colors.accentDark} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
            <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
              <Heading level={2} style={s.heading}>
                {snapshot?.skill.name ?? "Votre bibliothèque"}
              </Heading>
              <Chip
                tint={
                  snapshot?.configured && snapshot.skill.enabled ? colors.green : colors.disabled
                }
              >
                {skillStatus}
              </Chip>
            </View>
            <Text numberOfLines={2} style={s.muted}>
              {snapshot?.skill.description ??
                "L’agent peut répondre à partir de vos sources et les citer."}
            </Text>
          </View>
        </View>
        <CheckRow
          label="Autoriser l’agent à utiliser cette bibliothèque"
          checked={Boolean(snapshot?.configured && snapshot.skill.enabled)}
          disabled={!snapshot?.configured || loading || skillBusy}
          onPress={() => {
            if (snapshot?.configured && !loading && !skillBusy)
              void toggleSkill(!snapshot.skill.enabled);
          }}
          hint={
            loading
              ? "Vérification du statut de la compétence."
              : !snapshot
                ? "Statut inconnu; actualisez le catalogue pour le vérifier."
                : !snapshot.configured
                  ? "Configurez le catalogue avant de modifier cette autorisation."
                  : "La recherche manuelle reste disponible si vous désactivez cette option."
          }
        />
        {!snapshot && (
          <Text style={s.small}>
            {loading
              ? "Vérification de l’autorisation…"
              : "Le statut de l’autorisation est inconnu; actualisez le catalogue pour le vérifier."}
          </Text>
        )}
        {snapshot && !snapshot.configured && (
          <Text style={s.small}>Configurez le catalogue pour activer cette compétence.</Text>
        )}
        {skillBusy && <LoadingNotice label="Enregistrement…" />}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showRules }}
          onPress={() => setShowRules((value) => !value)}
          style={[s.row, { minHeight: 40, justifyContent: "space-between", gap: 8 }]}
        >
          <Text style={[s.small, { color: colors.text, fontWeight: "700" }]}>
            Principes de réponse
          </Text>
          <ChevronDown
            size={16}
            color={colors.muted}
            style={{ transform: [{ rotate: showRules ? "180deg" : "0deg" }] }}
          />
        </Pressable>
        {showRules && (
          <View style={{ gap: 7 }}>
            {(
              snapshot?.skill.rules ?? [
                "Répondre à partir des extraits récupérés et citer les sources.",
                "Signaler clairement lorsqu’une information est absente de la bibliothèque.",
                "Paraphraser brièvement plutôt que reproduire de longs passages.",
              ]
            ).map((rule) => (
              <View key={rule} style={[s.row, { alignItems: "flex-start", gap: 8 }]}>
                <CheckCircle2 size={15} color={colors.accentDark} style={{ marginTop: 2 }} />
                <Text style={[s.small, { flex: 1, color: colors.text }]}>{rule}</Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card style={{ gap: 10 }}>
        <SectionHeading
          title="Catalogue privé"
          action="Actualiser"
          onPress={() => void loadSnapshot()}
        />
        {loading ? <LoadingNotice label="Chargement du catalogue…" /> : null}
        <ErrorNotice error={loadError} />
        {snapshot ? (
          <>
            {snapshot.configured && !snapshot.catalogReady && (
              <ErrorNotice error={snapshot.error || "Le catalogue n’est pas disponible."} />
            )}
            <View style={[s.row, { gap: 7, flexWrap: "wrap" }]}>
              <Chip tint={snapshot.catalogReady ? colors.green : colors.disabled}>
                {snapshot.catalogReady
                  ? "Prêt à explorer"
                  : snapshot.configured
                    ? "En attente"
                    : "À configurer"}
              </Chip>
              {snapshot.catalogReady && <Chip>{snapshot.sourceCount} sources</Chip>}
              {snapshot.catalogReady && (
                <Chip>{snapshot.totalChunks.toLocaleString("fr-FR")} extraits</Chip>
              )}
            </View>
            {!snapshot.configured && <Text style={s.small}>{snapshot.error}</Text>}
          </>
        ) : (
          <Text style={s.muted}>Le statut du catalogue n’a pas pu être chargé.</Text>
        )}
      </Card>

      {snapshot?.catalogReady && snapshot.sources.length > 0 ? (
        <Card style={{ gap: 8 }}>
          <View style={[s.between, { gap: 10, flexWrap: "wrap" }]}>
            <Heading level={2} style={s.heading}>
              Sources indexées · {snapshot.sources.length}
            </Heading>
            <Button
              small
              selected={showSources}
              expanded={showSources}
              accessibilityLabel={`${showSources ? "Masquer" : "Afficher"} les ${snapshot.sources.length} sources indexées`}
              onPress={() => setShowSources((shown) => !shown)}
            >
              {showSources ? "Masquer" : "Afficher"}
            </Button>
          </View>
          {showSources &&
            snapshot.sources.map((source) => (
              <View
                key={source.docId}
                style={[
                  s.row,
                  {
                    gap: 10,
                    paddingVertical: 10,
                    borderTopWidth: 1,
                    borderTopColor: colors.line,
                  },
                ]}
              >
                <BookOpen size={17} color={colors.accentDark} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text numberOfLines={1} style={[s.text, { fontWeight: "600" }]}>
                    {source.title}
                  </Text>
                  <Text numberOfLines={1} style={s.small}>
                    {source.author ? `${source.author} · ` : ""}
                    {languageLabel(source.language)}
                  </Text>
                </View>
                <Text style={s.small}>{source.chunkCount} extraits</Text>
              </View>
            ))}
        </Card>
      ) : null}

      <View
        style={{
          flexDirection: sideBySide ? "row" : "column",
          alignItems: "flex-start",
          gap: sideBySide ? 16 : 0,
        }}
      >
        <Card style={{ gap: 10, minWidth: 0, flex: sideBySide ? 1 : undefined }}>
          <SectionHeading title="Recherche" />
          <Text style={s.muted}>
            Posez une question sur vos sources. Chaque extrait retrouvé indique sa référence.
          </Text>
          {snapshot?.sources.length ? (
            <View style={{ gap: 7 }}>
              <Button
                small
                icon={BookOpen}
                selected={showSourceFilters || Boolean(docId)}
                onPress={() => setShowSourceFilters((value) => !value)}
              >
                {docId
                  ? `Source : ${snapshot.sources.find((source) => source.docId === docId)?.title || "sélectionnée"}`
                  : "Filtrer par source"}
              </Button>
              {showSourceFilters && (
                <View style={[s.row, { gap: 7, flexWrap: "wrap" }]}>
                  <Button small primary={!docId} selected={!docId} onPress={() => setDocId("")}>
                    Toutes les sources
                  </Button>
                  {snapshot.sources.map((source) => (
                    <Button
                      key={source.docId}
                      small
                      primary={docId === source.docId}
                      selected={docId === source.docId}
                      onPress={() => setDocId(docId === source.docId ? "" : source.docId)}
                    >
                      {source.title}
                    </Button>
                  ))}
                </View>
              )}
            </View>
          ) : null}
          <Field
            label="Votre question"
            value={query}
            onChangeText={setQuery}
            placeholder="Ex. Comment préparer son cœur avant de prier ?"
            multiline
            maxLength={1200}
          />
          <Button
            primary
            icon={Search}
            busy={searchBusy}
            disabled={!snapshot?.configured || query.trim().length < 2}
            onPress={() => void search()}
            hint={
              !snapshot?.configured
                ? "La bibliothèque doit d’abord être configurée côté serveur."
                : undefined
            }
          >
            Rechercher
          </Button>
          <ErrorNotice error={searchError} />
          {!sideBySide && resultsContent}
        </Card>
        {sideBySide && searchResult && (
          <Card style={{ flex: 1, minWidth: 0, gap: 10 }}>{resultsContent}</Card>
        )}
      </View>
    </View>
  );
}
