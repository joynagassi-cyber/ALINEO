import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import {
  ArrowDownToLine,
  ArrowUpRight,
  CalendarDays,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Globe2,
  Inbox,
  Link2,
  type LucideIcon,
  Mail,
  Plus,
  ShieldCheck,
  Upload,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  AppState,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import type {
  Artifact,
  BrowserSession,
  CalendarEvent,
  EmailDraft,
} from "../../../packages/domain/src";
import {
  GOOGLE_FREE_MODELS,
  GOOGLE_FREE_MODELS_CHECKED_AT,
  GOOGLE_FREE_MODELS_PRICING_URL,
  MODEL_PROVIDER_ORDER,
  type ModelProviderId,
} from "../../../packages/domain/src/model-providers";
import { API_URL, sessionHeaders } from "./api";
import {
  BrandIcon,
  type BrandIconName,
  hasModelProviderLogo,
  ModelProviderLogo,
} from "./brand-icon";
import { browserAddress } from "./browser-address";
import {
  type ConnectorCatalogPage,
  type ConnectorCatalogToolkit,
  type ConnectorCategoryOption,
  connectorLogoPresentation,
  isSafeComposioLogoUrl,
  mergeConnectorCatalogItems,
  mergeConnectorCategories,
} from "./connector-catalog";
import { localDateTime, startOfWeekDate, startOfZonedDay, zonedInstant } from "./date-time";
import { useLayout } from "./layout";
import { frenchCount, frenchStatusLabel } from "./locale";
import { AgendaRow } from "./screens/today/agenda-row";
import { Avatar } from "./screens/today/avatar";
import { eventDate, todayDate } from "./screens/today/model";
import {
  Button,
  Card,
  Chip,
  colors,
  dateLabel,
  Empty,
  ErrorNotice,
  Field,
  Heading,
  IconButton,
  LinkRow,
  LoadingNotice,
  relativeDate,
  resultSummary,
  SectionHeading,
  Sheet,
  s,
  timeLabel,
} from "./ui";

export { TodayScreen } from "./screens/today";
export { AgendaRow } from "./screens/today/agenda-row";

import { useWorkspace } from "./workspace";

export function MailScreen() {
  const { workspace: w, api, open, navigate } = useWorkspace();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("all");
  const [drafts, setDrafts] = useState<(EmailDraft & { id: string; createdAt: string })[]>([]);
  const [error, setError] = useState("");
  const [draftsLoading, setDraftsLoading] = useState(true);
  const [draftsAttempt, setDraftsAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    setDraftsLoading(true);
    void api
      .request<(EmailDraft & { id: string; createdAt: string })[]>("/api/drafts")
      .then((next) => {
        if (active) setDrafts(next);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setDraftsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, w, draftsAttempt]);
  const items = w.mail.filter(
    (m) =>
      (tab !== "unread" || m.unread) &&
      `${m.sender} ${m.subject} ${m.body}`.toLowerCase().includes(query.toLowerCase()),
  );
  const filteredDrafts = drafts.filter((d) =>
    `${d.to.join(" ")} ${d.subject} ${d.body}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <View style={{ gap: 20 }}>
      <View style={[s.between, { gap: 12, flexWrap: "wrap", alignItems: "flex-end" }]}>
        <View style={{ flex: 1, minWidth: 200 }}>
          <Field
            label="Rechercher dans le courrier"
            value={query}
            onChangeText={setQuery}
            placeholder="Expéditeur, objet ou message"
            containerStyle={{ marginBottom: 0 }}
          />
        </View>
        <Button onPress={() => open({ type: "email" })} primary icon={Plus}>
          Rédiger
        </Button>
      </View>
      {tab === "drafts" && <ErrorNotice error={error} />}
      {tab === "drafts" && error && (
        <Button small onPress={() => setDraftsAttempt((attempt) => attempt + 1)}>
          Réessayer de charger les brouillons
        </Button>
      )}
      <Card>
        <View style={[s.row, { gap: 10, marginBottom: 15, flexWrap: "wrap" }]}>
          <Button
            small
            primary={tab === "all"}
            selected={tab === "all"}
            onPress={() => setTab("all")}
          >
            Tous les messages
          </Button>
          <Button
            small
            primary={tab === "unread"}
            selected={tab === "unread"}
            onPress={() => setTab("unread")}
          >
            Non lus · {w.mail.filter((m) => m.unread).length}
          </Button>
          <Button
            small
            primary={tab === "drafts"}
            selected={tab === "drafts"}
            onPress={() => setTab("drafts")}
          >
            Brouillons · {drafts.length}
          </Button>
        </View>
        {tab === "drafts" ? (
          draftsLoading ? (
            <LoadingNotice label="Chargement des brouillons enregistrés…" centered />
          ) : filteredDrafts.length ? (
            filteredDrafts.map((d) => (
              <LinkRow
                key={d.id}
                icon={Mail}
                title={d.subject || "Sans objet"}
                detail={`À : ${d.to.join(", ") || "Aucun destinataire"} · enregistré le ${dateLabel(d.createdAt)}`}
                onPress={() => open({ type: "email", draft: d })}
              />
            ))
          ) : (
            <Empty
              icon={Mail}
              title={query ? "Aucun brouillon correspondant" : "Aucun brouillon enregistré"}
              detail={
                query
                  ? "Essayez une autre adresse ou un autre objet."
                  : "Enregistrez un message pour le terminer plus tard."
              }
            >
              {query ? (
                <Button small onPress={() => setQuery("")}>
                  Effacer la recherche
                </Button>
              ) : null}
            </Empty>
          )
        ) : items.length ? (
          items.map((m, i) => (
            <Pressable
              key={m.id}
              accessibilityRole="button"
              accessibilityLabel={`${m.unread ? "Message non lu" : "Message"} de ${m.sender} : ${m.subject}`}
              onPress={() => open({ type: "mail", mail: m })}
              style={[
                s.row,
                {
                  gap: 15,
                  minHeight: 68,
                  paddingVertical: 16,
                  borderTopWidth: 1,
                  borderTopColor: colors.line,
                },
              ]}
            >
              <Avatar name={m.sender} index={i} />
              <View style={{ flex: 1, gap: 5 }}>
                <View style={s.between}>
                  <Text style={[s.text, { fontWeight: m.unread ? "600" : "400" }]}>{m.sender}</Text>
                  <Text style={s.small}>{dateLabel(m.date)}</Text>
                </View>
                <Text style={[s.text, { fontWeight: "500", fontSize: 13 }]}>{m.subject}</Text>
                <Text style={s.muted} numberOfLines={1}>
                  {m.body.replace(/\n/g, " ")}
                </Text>
                {!!m.attachments.length && (
                  <View style={[s.row, { gap: 4, marginTop: 2 }]}>
                    <FileText size={12} color={colors.muted} />
                    <Text style={s.small}>
                      {frenchCount(m.attachments.length, "pièce jointe", "pièces jointes")}
                    </Text>
                  </View>
                )}
              </View>
              {m.unread && (
                <View
                  style={{ width: 6, height: 6, borderRadius: 4, backgroundColor: colors.focus }}
                />
              )}
            </Pressable>
          ))
        ) : (
          <Empty
            icon={Inbox}
            title={
              query
                ? "Aucun message correspondant"
                : tab === "unread"
                  ? "Vous êtes à jour"
                  : "Aucun message pour le moment"
            }
            detail={
              query
                ? "Essayez un autre expéditeur ou un autre objet."
                : tab === "unread"
                  ? "Aucun message non lu dans cet espace."
                  : "Connectez Google dans Applications pour consulter votre courrier ici."
            }
          >
            {query ? (
              <Button small onPress={() => setQuery("")}>
                Effacer la recherche
              </Button>
            ) : tab === "unread" ? (
              <Button small onPress={() => setTab("all")}>
                Afficher tous les messages
              </Button>
            ) : (
              <Button small onPress={() => navigate("apps")}>
                Gérer les connexions
              </Button>
            )}
          </Empty>
        )}
      </Card>
    </View>
  );
}
interface CalendarChoice {
  id: string;
  name: string;
  timeZone: string;
  accessRole: string;
}
function plusDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function CalendarScreen() {
  const { workspace: w, api, open, navigate } = useWorkspace();
  const layout = useLayout();
  const [date, setDate] = useState(todayDate());
  const [all, setAll] = useState(false);
  const [calendars, setCalendars] = useState<CalendarChoice[]>([]);
  const [calendarId, setCalendarId] = useState("primary");
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [calendarListLoading, setCalendarListLoading] = useState(true);
  const [calendarListError, setCalendarListError] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const selected = calendars.find((c) => c.id === calendarId);
  const zone = selected?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const writable =
    !calendarListLoading &&
    !calendarListError &&
    Boolean(selected && ["owner", "writer"].includes(selected.accessRole));
  const weekStart = startOfWeekDate(date);
  const anchor = new Date(`${date}T12:00:00`);
  const dates = Array.from({ length: 7 }, (_, i) => {
    const dayKey = plusDays(weekStart, i);
    return new Date(`${dayKey}T12:00:00`);
  });
  useEffect(() => {
    let active = true;
    setCalendarListLoading(true);
    setCalendarListError("");
    void api
      .request<CalendarChoice[]>("/api/calendars")
      .then((items) => {
        if (!active) return;
        setCalendars(items);
        setCalendarId((current) =>
          items.some((c) => c.id === current) ? current : items[0]?.id || "primary",
        );
      })
      .catch((e) => {
        if (active) setCalendarListError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setCalendarListLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, retry]);
  useEffect(() => {
    let active = true;
    if (calendarListLoading || calendarListError || !selected) {
      setEvents([]);
      setError("");
      setLoading(false);
      return () => {
        active = false;
      };
    }
    setLoading(true);
    setError("");
    void Promise.resolve()
      .then(() => {
        const query = new URLSearchParams({
          calendarId,
          timeMin: startOfZonedDay(date, zone),
          timeMax: startOfZonedDay(plusDays(date, all ? 30 : 1), zone),
        });
        return api.request<CalendarEvent[]>(`/api/calendar/events?${query}`);
      })
      .then((items) => {
        if (active) setEvents(items.sort((a, b) => a.start.localeCompare(b.start)));
      })
      .catch((e) => {
        if (active) {
          setEvents([]);
          setError(e instanceof Error ? e.message : String(e));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    api,
    calendarId,
    date,
    all,
    zone,
    w,
    retry,
    calendarListLoading,
    calendarListError,
    selected,
  ]);
  function newEvent() {
    open({
      type: "event",
      neighbors: events,
      draft: {
        calendarId,
        title: "",
        start: zonedInstant(date, "09:00", zone),
        end: zonedInstant(date, "10:00", zone),
        allDay: false,
        timeZone: zone,
        location: "",
        description: "",
        attendees: [],
      },
    });
  }
  return (
    <View style={{ gap: 20 }}>
      <View
        style={{
          flexDirection: layout.isPhone ? "column" : "row",
          alignItems: layout.isPhone ? "flex-start" : "center",
          justifyContent: layout.isPhone ? "flex-start" : "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <View
          style={[
            s.row,
            {
              gap: 8,
              flexWrap: "wrap",
              alignItems: "center",
              width: layout.isPhone ? "100%" : undefined,
              flex: layout.isPhone ? undefined : 1,
              minWidth: 0,
            },
          ]}
        >
          <Heading level={2} style={[s.title, { flexShrink: 1 }]}>
            {anchor.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
          </Heading>
          <View style={[s.row, { gap: 8, flexShrink: 0 }]}>
            <IconButton
              icon={ChevronLeft}
              label="Semaine précédente"
              hint="Afficher les sept jours précédents."
              onPress={() => setDate(plusDays(date, -7))}
            />
            <IconButton
              icon={ChevronRight}
              label="Semaine suivante"
              hint="Afficher les sept jours suivants."
              onPress={() => setDate(plusDays(date, 7))}
            />
          </View>
        </View>
        <Button
          primary
          icon={Plus}
          disabled={!writable}
          hint={
            !selected
              ? "Chargez puis sélectionnez un calendrier inscriptible avant de créer un événement."
              : calendarListError
                ? "Le statut des calendriers est inconnu. Réessayez de charger la liste avant de créer un événement."
                : !writable
                  ? "Ce calendrier est en lecture seule. Choisissez-en un autre pour créer un événement."
                  : undefined
          }
          onPress={newEvent}
        >
          Nouvel événement
        </Button>
      </View>
      {calendarListLoading && <LoadingNotice label="Chargement de vos calendriers…" />}
      {!!calendarListError && (
        <>
          <ErrorNotice error={calendarListError} />
          <Button small onPress={() => setRetry((attempt) => attempt + 1)}>
            Réessayer de charger les calendriers
          </Button>
        </>
      )}
      {!calendarListLoading && !calendarListError && !calendars.length && (
        <Card style={{ gap: 10, alignItems: "flex-start" }}>
          <Text style={s.heading}>Aucun calendrier disponible</Text>
          <Text style={s.muted}>
            Connectez un compte Google qui possède un calendrier pour consulter ou créer des
            événements. La création reste désactivée tant qu’aucune destination n’est confirmée.
          </Text>
          <Button small onPress={() => navigate("apps")}>
            Gérer les connexions
          </Button>
          <Button small onPress={() => setRetry((attempt) => attempt + 1)}>
            Actualiser les calendriers
          </Button>
        </Card>
      )}
      {selected && !calendarListLoading && !calendarListError && !writable && (
        <Text style={s.small}>
          Ce calendrier est en lecture seule. Choisissez-en un autre pour effectuer des
          modifications.
        </Text>
      )}
      {calendars.length > 0 && (
        <View style={{ gap: 9 }}>
          <Text style={s.label}>Vos calendriers</Text>
          <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
            {calendars.map((c) => (
              <Button
                key={c.id}
                small
                primary={c.id === calendarId}
                selected={c.id === calendarId}
                onPress={() => setCalendarId(c.id)}
              >
                {c.name}
                {["owner", "writer"].includes(c.accessRole) ? "" : " · lecture seule"}
              </Button>
            ))}
          </View>
        </View>
      )}
      <Card style={{ padding: 12 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: "row", gap: 5 }}>
            {dates.map((day) => {
              const key = localDateTime(
                day.toISOString(),
                Intl.DateTimeFormat().resolvedOptions().timeZone,
              ).date;
              const selectedDate = key === date;
              const hasEvents = [...events, ...w.events].some(
                (event) => event.calendarId === calendarId && eventDate(event) === key,
              );
              const readableDate = day.toLocaleDateString("fr-FR", {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric",
              });
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={`${readableDate}. ${hasEvents ? "Événements prévus." : "Aucun événement affiché."}`}
                  accessibilityHint="Afficher les événements de cette journée."
                  accessibilityState={{ selected: selectedDate }}
                  onPress={() => {
                    setDate(key);
                    setAll(false);
                  }}
                  style={({ pressed }) => ({
                    width: 48,
                    minHeight: 76,
                    alignItems: "center",
                    justifyContent: "center",
                    paddingVertical: 8,
                    gap: 6,
                    borderRadius: 14,
                    backgroundColor: selectedDate
                      ? colors.sky
                      : pressed
                        ? colors.canvas
                        : "transparent",
                  })}
                >
                  <Text style={s.small}>
                    {day.toLocaleDateString("fr-FR", { weekday: "short" })}
                  </Text>
                  <Text
                    style={[
                      s.title,
                      { fontSize: 22, color: selectedDate ? colors.accentDark : colors.text },
                    ]}
                  >
                    {day.getDate()}
                  </Text>
                  <View
                    accessible={false}
                    style={{
                      height: 5,
                      width: 5,
                      borderRadius: 4,
                      backgroundColor: hasEvents ? colors.accentDark : "transparent",
                    }}
                  />
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </Card>
      <Card>
        <View style={[s.between, { gap: 10, flexWrap: "wrap" }]}>
          <Heading level={2} style={s.heading}>
            {all
              ? "Les 30 prochains jours"
              : dateLabel(`${date}T12:00:00`, { weekday: "long", month: "long", day: "numeric" })}
          </Heading>
          <Button small selected={all} onPress={() => setAll(!all)}>
            {all ? "Journée sélectionnée" : "30 prochains jours"}
          </Button>
        </View>
        <Text style={[s.small, { marginTop: 7, marginBottom: 13 }]}>
          {selected?.name || "Votre calendrier"} · {zone}. Chaque événement utilise son propre
          fuseau horaire.
        </Text>
        <ErrorNotice error={error} />
        {!!error && (
          <Button small onPress={() => setRetry(retry + 1)}>
            Réessayer
          </Button>
        )}
        {loading ? (
          <LoadingNotice label="Vérification de votre calendrier…" centered />
        ) : events.length ? (
          events.map((e, i) => (
            <View key={e.id}>
              {all && <Text style={[s.label, { marginTop: 16 }]}>{dateLabel(e.start)}</Text>}
              <AgendaRow event={e} index={i} neighbors={events} />
              <Text style={[s.small, { marginLeft: 84, marginBottom: 8 }]}>{e.timeZone}</Text>
            </View>
          ))
        ) : (
          !error && (
            <Empty
              icon={CalendarDays}
              title="Un peu de temps libre"
              detail={
                all
                  ? "Aucun événement prévu pour les 30 prochains jours."
                  : "Aucun événement prévu à cette date."
              }
            >
              {writable && (
                <Button icon={Plus} onPress={newEvent}>
                  Ajouter un événement
                </Button>
              )}
            </Empty>
          )
        )}
      </Card>
    </View>
  );
}
export function BrowserScreen() {
  const { workspace: w, api, refresh, open } = useWorkspace();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create() {
    setError("");
    setBusy(true);
    try {
      const browser = await api.request<BrowserSession>("/api/browsers", {
        url: browserAddress(url),
      });
      await refresh();
      setUrl("");
      open({ type: "browser", browser });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 22 }}>
      <Card style={{ backgroundColor: colors.sky }}>
        <View style={[s.row, { gap: 12, marginBottom: 15 }]}>
          <Globe2 size={22} color={colors.accentDark} />
          <View>
            <Text style={s.heading}>Vos onglets, au même endroit</Text>
            <Text style={s.muted}>
              Naviguez dans une session privée et persistante de votre espace.
            </Text>
          </View>
        </View>
        <View style={[s.row, { gap: 10, alignItems: "flex-end", flexWrap: "wrap" }]}>
          <View style={{ flex: 1, minWidth: 190 }}>
            <Field
              label="Adresse du site web"
              value={url}
              onChangeText={setUrl}
              onSubmitEditing={() => void create()}
              autoCapitalize="none"
              keyboardType="url"
              placeholder="https://example.com"
              hint="Saisissez une adresse publique commençant par http ou https."
              containerStyle={{ marginBottom: 0 }}
            />
          </View>
          <Button
            primary
            icon={Plus}
            busy={busy}
            disabled={!url.trim()}
            hint={
              !url.trim() ? "Saisissez l’adresse d’un site pour ouvrir une session." : undefined
            }
            onPress={() => void create()}
          >
            Ouvrir une session
          </Button>
        </View>
        <ErrorNotice error={error} />
      </Card>
      <Card>
        <SectionHeading title="Sessions de navigation" />
        {w.browsers.length ? (
          w.browsers.map((b) => (
            <Pressable
              key={b.id}
              accessibilityRole="button"
              accessibilityLabel={`Ouvrir ${b.title || "la session de navigation"}, ${frenchStatusLabel(b.status)}, ${b.url}`}
              onPress={() => open({ type: "browser", browser: b })}
              style={{
                minHeight: 64,
                borderTopWidth: 1,
                borderTopColor: colors.line,
                paddingVertical: 16,
                gap: 12,
              }}
            >
              <View style={[s.row, { gap: 14 }]}>
                <View style={s.iconBox}>
                  <Globe2 size={20} color={colors.accentDark} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.heading}>{b.title || "Session de navigation"}</Text>
                  <Text style={s.muted} numberOfLines={1}>
                    {b.url}
                  </Text>
                </View>
                <Chip tint={b.status === "active" ? colors.green : colors.canvas}>
                  {frenchStatusLabel(b.status)}
                </Chip>
                <ArrowUpRight size={17} color={colors.muted} />
              </View>
              {!!b.previewUrl && (
                <Image
                  source={{ uri: api.url(b.previewUrl) }}
                  resizeMode="cover"
                  style={{
                    height: 180,
                    width: "100%",
                    borderRadius: 12,
                    backgroundColor: colors.canvas,
                  }}
                />
              )}
            </Pressable>
          ))
        ) : (
          <Empty
            icon={Globe2}
            title="Commencez par un site web"
            detail="Ouvrez une session ci-dessus pour retrouver vos pages au même endroit. Les aperçus en direct apparaîtront lorsque le navigateur sera configuré."
          />
        )}
      </Card>
    </View>
  );
}
export function FilesScreen() {
  const { workspace: w, api, refresh, open } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function upload() {
    setError("");
    setBusy(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const file = result.assets[0];
      let artifact: Artifact;
      if (Platform.OS === "web") {
        const form = new FormData();
        if (!file.file)
          throw new Error(
            "Impossible de lire le fichier sélectionné. Veuillez le choisir à nouveau.",
          );
        form.append("file", file.file, file.name);
        artifact = await api.request<Artifact>("/api/files", form);
      } else {
        const result = await FileSystem.uploadAsync(`${API_URL}/api/files`, file.uri, {
          httpMethod: "POST",
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName: "file",
          mimeType: "application/pdf",
          headers: sessionHeaders(api.token),
        });
        const payload = JSON.parse(result.body);
        if (result.status < 200 || result.status >= 300)
          throw new Error(payload.error || "Impossible d’importer ce PDF.");
        artifact = payload;
      }
      await refresh();
      open({ type: "file", file: artifact });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 20 }}>
      <View style={s.between}>
        <Text style={[s.muted, { flex: 1, marginRight: 15 }]}>
          Vos documents, avec de l’espace pour avancer.
        </Text>
        <Button primary icon={Upload} busy={busy} onPress={() => void upload()}>
          Importer un PDF
        </Button>
      </View>
      <ErrorNotice error={error} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 18 }}>
        {w.files.map((f) => (
          <Pressable
            key={f.id}
            accessibilityRole="button"
            accessibilityLabel={`Ouvrir le PDF : ${f.name}, ${f.pageCount} page${f.pageCount > 1 ? "s" : ""}`}
            accessibilityHint="Ouvrir le lecteur PDF et les actions disponibles."
            onPress={() => open({ type: "file", file: f })}
            style={{ flexGrow: 1, flexBasis: 250, maxWidth: 430 }}
          >
            <Card style={{ padding: 0, overflow: "hidden" }}>
              <View
                style={{
                  height: 175,
                  backgroundColor: colors.sky,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <View
                  style={{
                    width: 93,
                    height: 121,
                    borderRadius: 5,
                    backgroundColor: colors.card,
                    padding: 14,
                    transform: [{ rotate: "-4deg" }],
                    borderWidth: 1,
                    borderColor: colors.line,
                  }}
                >
                  <View style={{ marginBottom: 15 }} accessible={false}>
                    <FileText size={16} color={colors.accentDark} />
                  </View>
                  {[100, 75, 90, 95, 60].map((width, i) => (
                    <View
                      key={width}
                      style={{
                        height: 3,
                        backgroundColor: i === 0 ? colors.accentDark : colors.line,
                        width: `${width}%`,
                        marginBottom: 7,
                        borderRadius: 3,
                      }}
                    />
                  ))}
                </View>
                <View style={{ position: "absolute", bottom: 12, right: 14 }}>
                  <Chip>PDF</Chip>
                </View>
              </View>
              <View style={{ padding: 21, gap: 6 }}>
                <Text numberOfLines={1} style={[s.heading, { fontSize: 14 }]}>
                  {f.name}
                </Text>
                <Text style={s.small}>
                  {frenchCount(f.pageCount, "page")} · {Math.max(1, Math.round(f.size / 1024))} Ko
                </Text>
                <View style={[s.between, { marginTop: 9 }]}>
                  <Chip>{f.source}</Chip>
                  <Text style={s.small}>{dateLabel(f.createdAt)}</Text>
                </View>
              </View>
            </Card>
          </Pressable>
        ))}
      </View>
      {!w.files.length && (
        <Card>
          <Empty
            icon={FileText}
            title="Vos documents sont ici"
            detail="Importez un PDF ou ouvrez une pièce jointe pour la lire, remplir les champs compatibles et partager une copie."
          />
        </Card>
      )}
    </View>
  );
}
export function ActivityScreen() {
  const { workspace: w, open, navigate } = useWorkspace();
  const [filter, setFilter] = useState("all");
  const pending = w.actions.filter((a) => a.status === "awaiting_review");
  const actions = w.actions.filter((a) => filter === "all" || a.status === "awaiting_review");
  return (
    <View style={{ gap: 20 }}>
      <View style={[s.row, { gap: 10 }]}>
        <Button
          small
          primary={filter === "all"}
          selected={filter === "all"}
          onPress={() => setFilter("all")}
        >
          Toute l’activité
        </Button>
        <Button
          small
          primary={filter === "review"}
          selected={filter === "review"}
          onPress={() => setFilter("review")}
        >
          À valider · {pending.length}
        </Button>
      </View>
      {actions.length > 0 && (
        <Card>
          <SectionHeading title="Vos actions" />
          {actions.map((a) => (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              accessibilityLabel={`Ouvrir l’action : ${a.title}. ${frenchStatusLabel(a.status)}`}
              onPress={() => open({ type: "review", action: a })}
              style={[
                s.row,
                {
                  gap: 15,
                  minHeight: 64,
                  paddingVertical: 12,
                  borderTopWidth: 1,
                  borderTopColor: colors.line,
                },
              ]}
            >
              <View
                style={[
                  s.iconBox,
                  {
                    backgroundColor:
                      a.status === "awaiting_review" ? colors.lavender : colors.green,
                  },
                ]}
              >
                {a.status === "awaiting_review" ? (
                  <ShieldCheck size={18} color={colors.text} />
                ) : (
                  <CheckCheck size={18} color={colors.text} />
                )}
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.text}>{a.title}</Text>
                <Text style={s.small}>{relativeDate(a.createdAt)}</Text>
              </View>
              <Chip
                tint={
                  a.status === "failed"
                    ? colors.errorSurface
                    : a.status === "awaiting_review"
                      ? colors.lavender
                      : colors.canvas
                }
              >
                {frenchStatusLabel(a.status)}
              </Chip>
              <ChevronRight size={16} color={colors.muted} />
            </Pressable>
          ))}
        </Card>
      )}
      {filter === "all" && (
        <Card>
          <SectionHeading title="Historique de l’espace" />
          {w.activity.length ? (
            w.activity.map((a, i) => (
              <View
                key={a.id}
                style={[
                  s.row,
                  {
                    alignItems: "flex-start",
                    gap: 17,
                    paddingVertical: 18,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: colors.line,
                  },
                ]}
              >
                <View
                  style={[s.iconBox, { height: 34, width: 34, backgroundColor: colors.canvas }]}
                >
                  <Clock3 size={16} color={colors.muted} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.text}>{a.title}</Text>
                  <Text style={s.muted}>{resultSummary(a.detail)}</Text>
                  <Text style={s.small}>
                    {dateLabel(a.date)} · {timeLabel(a.date)}
                  </Text>
                </View>
                <Chip>{frenchStatusLabel(a.status)}</Chip>
              </View>
            ))
          ) : (
            <Empty
              icon={Clock3}
              title="Rien pour le moment"
              detail="Les actions que vous lancez et leurs résultats apparaîtront dans cet historique."
            >
              <Button small onPress={() => navigate("chat")}>
                Commencer dans le chat
              </Button>
            </Empty>
          )}
        </Card>
      )}
      {filter === "review" && !actions.length && (
        <Card>
          <Empty
            icon={ShieldCheck}
            title="Tout est à jour"
            detail="Les changements de courriel ou de calendrier à valider apparaîtront ici."
          >
            <Button small onPress={() => setFilter("all")}>
              Afficher toute l’activité
            </Button>
          </Empty>
        </Card>
      )}
    </View>
  );
}
type ModelProviderSetup = {
  order: ModelProviderId[];
  active: { provider: string; model: string; configured: boolean; inUse: boolean } | null;
  providers: Array<{
    id: ModelProviderId;
    name: string;
    apiKeyEnv: string;
    baseUrl: string;
    modelExample: string;
    modelIdExample: string;
    role: string;
    configured: boolean;
    selected: boolean;
  }>;
  selection: { model: string; source: "account" | "server"; updatedAt: string | null } | null;
  backend: "sample" | "model" | "agui";
  googleFreeModels: typeof GOOGLE_FREE_MODELS;
  googleFreeModelsCheckedAt: string;
  googleFreeModelsPricingUrl: string;
};

function modelSetupError(error: unknown) {
  return error instanceof Error ? error.message : "Impossible de charger la sélection du modèle.";
}

export function ModelProviderSettings() {
  const { api, notify } = useWorkspace();
  const [setup, setSetup] = useState<ModelProviderSetup | null>(null);
  const [expanded, setExpanded] = useState<ModelProviderId | null>(null);
  const [draftModel, setDraftModel] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    setError("");
    try {
      setSetup(await api.request<ModelProviderSetup>("/api/model-providers"));
    } catch (e) {
      setError(modelSetupError(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [api]);

  async function save() {
    if (!expanded || !draftModel.trim()) return;
    setBusy(true);
    setError("");
    try {
      const next = await api.request<ModelProviderSetup>(
        "/api/model-providers",
        { model: `${expanded}/${draftModel.trim()}` },
        "PUT",
      );
      setSetup(next);
      setExpanded(null);
      notify("Votre modèle préféré est enregistré pour cet espace.");
    } catch (e) {
      setError(modelSetupError(e));
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    setBusy(true);
    setError("");
    try {
      setSetup(await api.request<ModelProviderSetup>("/api/model-providers", undefined, "DELETE"));
      setExpanded(null);
      notify("Le modèle défini sur le serveur est rétabli.");
    } catch (e) {
      setError(modelSetupError(e));
    } finally {
      setBusy(false);
    }
  }
  function edit(provider: ModelProviderSetup["providers"][number]) {
    const model =
      setup?.active?.provider === provider.id
        ? setup.active.model
        : provider.id === "google"
          ? GOOGLE_FREE_MODELS[0].id
          : provider.id === "agnes"
            ? provider.modelIdExample
            : "";
    setDraftModel(model);
    setExpanded(provider.id);
    setError("");
  }

  const providers = MODEL_PROVIDER_ORDER.flatMap((id) => {
    const provider = setup?.providers.find((item) => item.id === id);
    return provider ? [provider] : [];
  });
  const expandedProvider = providers.find((item) => item.id === expanded);
  const canSelect = setup?.backend === "model";
  return (
    <View style={{ gap: 13 }}>
      <Card style={{ gap: 14 }}>
        <SectionHeading title="Modèle de l’assistant" />
        <Text style={s.muted}>
          Choisissez parmi les fournisseurs configurés sur le serveur. Votre préférence est privée à
          votre espace; les clés API restent côté serveur et ne sont jamais saisies dans
          l’application.
        </Text>
        {!!setup?.active && (
          <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
            <Chip>{setup.active.inUse ? "En cours d’utilisation" : "Configuré côté serveur"}</Chip>
            <Text style={s.small}>{setup.selection?.model ?? setup.active.model}</Text>
          </View>
        )}
        {setup?.selection?.source === "account" && (
          <Text style={s.small}>
            Préférence propre à cet espace. Les autres comptes ne la voient pas.
          </Text>
        )}
        {!canSelect && (
          <Text style={s.small}>
            La sélection sera appliquée lorsque le serveur sera lancé avec AGENT_BACKEND=model. Le
            mode actuel n’envoie pas les conversations aux fournisseurs listés.
          </Text>
        )}
        <ErrorNotice error={error} />
        {loading ? (
          <LoadingNotice label="Chargement des fournisseurs…" />
        ) : providers.length ? (
          <View style={{ gap: 8 }}>
            {providers.map((provider) => {
              const active = setup?.active?.provider === provider.id;
              return (
                <Pressable
                  key={provider.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${provider.name}. ${provider.configured ? "Clé serveur présente" : "Clé serveur absente"}${active && setup?.active?.inUse ? ". Modèle utilisé" : ""}`}
                  accessibilityState={{ selected: active && !!setup?.active?.inUse }}
                  disabled={!canSelect}
                  onPress={() => edit(provider)}
                  style={({ pressed }) => [
                    s.row,
                    {
                      gap: 12,
                      padding: 11,
                      minHeight: 64,
                      borderRadius: 15,
                      borderWidth: 1,
                      borderColor: expanded === provider.id ? colors.accentDark : colors.line,
                      backgroundColor: active ? colors.sky : colors.card,
                      opacity: canSelect ? 1 : 0.65,
                    },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  {hasModelProviderLogo(provider.id) && (
                    <View
                      accessible={false}
                      style={{
                        width: 34,
                        height: 34,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 10,
                        backgroundColor: colors.canvas,
                      }}
                    >
                      <ModelProviderLogo provider={provider.id} size={25} />
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
                      <Text style={[s.text, { fontWeight: "700" }]}>{provider.name}</Text>
                      {active && setup?.active?.inUse && <Chip tint={colors.lavender}>Actif</Chip>}
                    </View>
                    <Text style={s.small}>{provider.role}</Text>
                  </View>
                  <Text
                    style={[
                      s.small,
                      {
                        color: provider.configured ? colors.accentDark : colors.muted,
                        maxWidth: 140,
                      },
                    ]}
                  >
                    {provider.configured ? "Clé présente · non testée" : "Clé à configurer"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Text style={s.muted}>Aucun fournisseur disponible pour le moment.</Text>
        )}
        {setup?.selection?.source === "account" && (
          <Button small busy={busy} disabled={!canSelect} onPress={() => void reset()}>
            Revenir au modèle serveur
          </Button>
        )}
        <Text style={s.small}>
          L’ordre préféré par Alineo est Agnes AI, OpenRouter, Google, Groq, puis ZenMux. La
          présence d’une clé ne garantit pas qu’un identifiant de modèle ou un compte soit encore
          disponible.
        </Text>
        <Text style={s.small}>
          Les logos servent uniquement à reconnaître le fournisseur et ne signifient ni partenariat,
          ni approbation, ni certification.
        </Text>
        <Text style={s.small}>
          Les modèles Google signalés Free Tier sont un instantané vérifié le{" "}
          {GOOGLE_FREE_MODELS_CHECKED_AT}, pas une garantie de tarif, de quota, d’éligibilité ou de
          disponibilité. Les données Free Tier peuvent contribuer à l’amélioration des produits
          Google; vérifiez les conditions avant d’envoyer des données sensibles.
        </Text>
      </Card>
      {expandedProvider && (
        <Card style={{ gap: 13 }}>
          <View style={[s.row, { gap: 11 }]}>
            {hasModelProviderLogo(expandedProvider.id) && (
              <ModelProviderLogo provider={expandedProvider.id} size={27} />
            )}
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={s.heading}>{expandedProvider.name}</Text>
              <Text style={s.small}>{expandedProvider.apiKeyEnv} · configuré sur le serveur</Text>
            </View>
          </View>
          {!expandedProvider.configured && (
            <Text style={s.muted}>
              Demandez à l’administrateur d’ajouter {expandedProvider.apiKeyEnv} à l’environnement
              du serveur Alineo, puis actualisez cette page. Ne collez pas cette clé dans
              l’application.
            </Text>
          )}
          {expandedProvider.id === "google" && (
            <View style={{ gap: 9 }}>
              <Text style={[s.text, { fontWeight: "600" }]}>
                Modèles Gemini avec tarif Free Tier indiqué
              </Text>
              <Text style={s.small}>
                Vérifiés le {GOOGLE_FREE_MODELS_CHECKED_AT}. Google affiche un coût par jeton nul
                pour les modèles listés dans le niveau gratuit d’AI Studio; quotas, éligibilité et
                disponibilité varient. Les données Free Tier peuvent être utilisées pour améliorer
                les produits Google. Vérifiez les conditions avant d’envoyer des données sensibles.
              </Text>
              <View style={[s.row, { gap: 7, flexWrap: "wrap" }]}>
                {GOOGLE_FREE_MODELS.map((model) => (
                  <Button
                    key={model.id}
                    small
                    selected={draftModel === model.id}
                    primary={draftModel === model.id}
                    disabled={!canSelect || !expandedProvider.configured}
                    onPress={() => setDraftModel(model.id)}
                  >
                    {model.name}
                  </Button>
                ))}
              </View>
              <Pressable
                accessibilityRole="link"
                onPress={() => void Linking.openURL(GOOGLE_FREE_MODELS_PRICING_URL)}
                style={{ alignSelf: "flex-start", minHeight: 36, justifyContent: "center" }}
              >
                <Text
                  style={[s.small, { color: colors.accentDark, textDecorationLine: "underline" }]}
                >
                  Ouvrir la tarification Google officielle · quotas variables
                </Text>
              </Pressable>
            </View>
          )}
          <Field
            label="Identifiant du modèle"
            value={draftModel}
            onChangeText={setDraftModel}
            placeholder={expandedProvider.modelIdExample}
            hint={`Exemple complet : ${expandedProvider.modelExample}. Vérifiez le catalogue de ${expandedProvider.name}; la disponibilité change.`}
            autoCapitalize="none"
            autoCorrect={false}
            editable={Boolean(canSelect && expandedProvider.configured)}
          />
          <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
            <Button
              primary
              busy={busy}
              disabled={!canSelect || !expandedProvider.configured || !draftModel.trim()}
              onPress={() => void save()}
            >
              Enregistrer ce modèle
            </Button>
            <Button small disabled={busy} onPress={() => setExpanded(null)}>
              Fermer
            </Button>
          </View>
        </Card>
      )}
    </View>
  );
}

const googleComposioIntegrationIds = [
  "google-docs",
  "google-drive",
  "google-sheets",
  "google-slides",
] as const;

const plannedIntegrations: Record<
  string,
  { name: string; icon: BrandIconName | LucideIcon; detail: string; toolkitSlug: string }
> = {
  "google-docs": {
    name: "Google Docs",
    icon: "google-docs-2026",
    toolkitSlug: "googledocs",
    detail: "Reliez votre compte Google pour préparer l’accès à vos documents.",
  },
  "google-drive": {
    name: "Google Drive",
    icon: "google-drive-2026",
    toolkitSlug: "googledrive",
    detail: "Reliez votre compte Google pour préparer l’accès à vos fichiers Drive.",
  },
  "google-sheets": {
    name: "Google Sheets",
    icon: "google-sheets-2026",
    toolkitSlug: "googlesheets",
    detail: "Reliez votre compte Google pour préparer l’accès à vos feuilles de calcul.",
  },
  "google-slides": {
    name: "Google Slides",
    icon: "google-slides-2026",
    toolkitSlug: "googleslides",
    detail: "Reliez votre compte Google pour préparer l’accès à vos présentations.",
  },
};

const plannedIntegrationByToolkit = new Map(
  Object.values(plannedIntegrations).map((integration) => [integration.toolkitSlug, integration]),
);

interface ComposioConnection {
  id: string;
  status: string;
  enabled: boolean;
  createdAt: string;
}
interface ComposioToolkitStatus {
  slug: string;
  name: string;
  noAuth: boolean;
  canConnect: boolean;
  connections: ComposioConnection[];
}
interface ComposioSnapshot {
  enabled: boolean;
  toolkits: ComposioToolkitStatus[];
}

const CONNECTOR_CATALOG_PAGE_SIZE = 30;

function connectorCatalogPath(search: string, category: string, cursor?: string) {
  const params = new URLSearchParams({
    limit: String(CONNECTOR_CATALOG_PAGE_SIZE),
    sort_by: "alphabetically",
  });
  if (search) params.set("search", search);
  if (category) params.set("category", category);
  if (cursor) params.set("cursor", cursor);
  return `/api/connectors/catalog?${params.toString()}`;
}

function normalizeConnectorSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function composioStatusLabel(status: string) {
  switch (status.toUpperCase()) {
    case "ACTIVE":
      return "Connecté";
    case "INITIALIZING":
      return "Initialisation en cours";
    case "INITIATED":
    case "PENDING":
      return "Connexion en attente";
    case "EXPIRED":
      return "Connexion expirée";
    case "FAILED":
      return "Connexion échouée";
    case "INACTIVE":
      return "Inactif";
    case "REVOKED":
      return "Autorisation révoquée";
    default:
      return status || "État inconnu";
  }
}

function ConnectorBrandIcon({ icon, size }: { icon: BrandIconName | LucideIcon; size: number }) {
  if (typeof icon === "string") return <BrandIcon name={icon} size={size} />;
  const Icon = icon;
  return <Icon size={size} strokeWidth={1.8} color={colors.text} />;
}

function ConnectorLogo({
  name,
  logoUrl,
  size = 46,
}: {
  name: string;
  logoUrl: string | null;
  size?: number;
}) {
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const safeLogoUrl = logoUrl && isSafeComposioLogoUrl(logoUrl) ? logoUrl : null;
  const presentation = connectorLogoPresentation(
    name,
    safeLogoUrl,
    Boolean(safeLogoUrl && failedLogoUrl === safeLogoUrl),
  );
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.card,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {presentation.showImage && safeLogoUrl ? (
        <Image
          source={{ uri: safeLogoUrl }}
          resizeMode="contain"
          style={{ width: size - 14, height: size - 14 }}
          accessibilityLabel={name}
          onError={() => setFailedLogoUrl(safeLogoUrl)}
        />
      ) : (
        <Text
          style={{ fontSize: size * 0.42, fontWeight: "700", color: colors.accentDark }}
          accessibilityLabel={name}
        >
          {presentation.initial}
        </Text>
      )}
    </View>
  );
}

export function ConnectionsScreen({ query = "" }: { query?: string }) {
  const { workspace: w, api, refresh, notify, open } = useWorkspace();
  const layout = useLayout();
  const [selected, setSelected] = useState<string>();
  const [selectedCatalogItem, setSelectedCatalogItem] = useState<ConnectorCatalogToolkit>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [composio, setComposio] = useState<ComposioSnapshot>();
  const [composioLoading, setComposioLoading] = useState(true);
  const [composioError, setComposioError] = useState("");
  const [composioBusy, setComposioBusy] = useState("");
  const [composioMessage, setComposioMessage] = useState("");
  const [composioAttempt, setComposioAttempt] = useState(0);
  const [catalogSearch, setCatalogSearch] = useState(() => query.trim().slice(0, 160));
  const [categoryFilter, setCategoryFilter] = useState("");
  const [catalogCategories, setCatalogCategories] = useState<ConnectorCategoryOption[]>([]);
  const [catalogResult, setCatalogResult] = useState<{
    key: string;
    page: ConnectorCatalogPage;
  }>();
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogLoadingMore, setCatalogLoadingMore] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [confirmDisconnect, setConfirmDisconnect] = useState<string>();
  const catalogRequestKey = JSON.stringify([catalogSearch, categoryFilter]);
  const catalogRequestKeyRef = useRef(catalogRequestKey);
  catalogRequestKeyRef.current = catalogRequestKey;
  useEffect(() => {
    const timeout = setTimeout(
      () => setCatalogSearch(query.trim().replace(/\s+/g, " ").slice(0, 160)),
      350,
    );
    return () => clearTimeout(timeout);
  }, [query]);
  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    setCatalogLoadingMore(false);
    setCatalogError("");
    setCatalogResult(undefined);
    void api
      .request<ConnectorCatalogPage>(connectorCatalogPath(catalogSearch, categoryFilter))
      .then((page) => {
        if (!active) return;
        setCatalogResult({ key: catalogRequestKey, page });
        setCatalogCategories((current) => mergeConnectorCategories(current, page.items));
      })
      .catch((e) => {
        if (active) setCatalogError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, catalogAttempt, categoryFilter, catalogSearch, catalogRequestKey]);
  useEffect(() => {
    let active = true;
    setComposioLoading(true);
    setComposioError("");
    void api
      .request<ComposioSnapshot>("/api/composio/connections")
      .then((snapshot) => {
        if (active) setComposio(snapshot);
      })
      .catch((e) => {
        if (active) setComposioError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setComposioLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, composioAttempt]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setComposioAttempt((attempt) => attempt + 1);
    });
    return () => subscription.remove();
  }, []);
  function composioToolkit(slug: string) {
    return composio?.toolkits.find((toolkit) => toolkit.slug === slug);
  }
  function composioConnected(slug: string) {
    return Boolean(
      composioToolkit(slug)?.connections.some(
        (connection) => connection.enabled && connection.status.toUpperCase() === "ACTIVE",
      ),
    );
  }
  function catalogConnectionLabel(toolkit: ConnectorCatalogToolkit) {
    const status = composioToolkit(toolkit.slug);
    const activeConnection = status?.connections.find(
      (connection) => connection.enabled && connection.status.toUpperCase() === "ACTIVE",
    );
    if (activeConnection) return "Connecté";
    if (status?.connections.length) {
      const connection = status.connections[0];
      return connection && !connection.enabled
        ? "Désactivé"
        : connection
          ? composioStatusLabel(connection.status)
          : "État inconnu";
    }
    if (composioLoading) return "Vérification…";
    if (composioError || !composio) return "État indisponible";
    if (!composio.enabled) return "Composio non configuré";
    if (!status) return "État indisponible";
    if (status.canConnect) return "Disponible";
    if (toolkit.noAuth || status.noAuth) return "Sans compte";
    return "Non disponible";
  }
  async function loadMoreCatalog() {
    const key = catalogRequestKey;
    const current = catalogResult;
    const cursor = current?.key === key ? current.page.nextCursor : null;
    if (!cursor || catalogLoadingMore) return;

    setCatalogLoadingMore(true);
    setCatalogError("");
    try {
      const nextPage = await api.request<ConnectorCatalogPage>(
        connectorCatalogPath(catalogSearch, categoryFilter, cursor),
      );
      if (catalogRequestKeyRef.current !== key) return;
      setCatalogResult((result) => {
        if (!result || result.key !== key) return result;
        return {
          key,
          page: {
            configured: nextPage.configured,
            items: mergeConnectorCatalogItems(result.page.items, nextPage.items),
            nextCursor: nextPage.nextCursor === cursor ? null : nextPage.nextCursor,
            totalItems: nextPage.totalItems ?? result.page.totalItems,
          },
        };
      });
      setCatalogCategories((categories) => mergeConnectorCategories(categories, nextPage.items));
    } catch (e) {
      if (catalogRequestKeyRef.current === key)
        setCatalogError(e instanceof Error ? e.message : String(e));
    } finally {
      if (catalogRequestKeyRef.current === key) setCatalogLoadingMore(false);
    }
  }
  async function connectComposio(toolkit: string) {
    setComposioBusy(toolkit);
    setComposioError("");
    setComposioMessage("");
    try {
      const result = await api.request<{ url: string }>("/api/composio/connect", { toolkit });
      await Linking.openURL(result.url);
      setComposioMessage(
        "Terminez l’autorisation dans votre navigateur, puis revenez ici. L’état se réactualise au retour dans Alineo.",
      );
    } catch (e) {
      setComposioError(e instanceof Error ? e.message : String(e));
    } finally {
      setComposioBusy("");
    }
  }
  async function updateComposioConnection(id: string, enabled: boolean) {
    setComposioBusy(id);
    setComposioError("");
    try {
      await api.request(
        `/api/composio/connections/${encodeURIComponent(id)}`,
        { enabled },
        "PATCH",
      );
      setComposioAttempt((attempt) => attempt + 1);
      notify(enabled ? "Connexion réactivée." : "Connexion désactivée.");
    } catch (e) {
      setComposioError(e instanceof Error ? e.message : String(e));
    } finally {
      setComposioBusy("");
    }
  }
  async function disconnectComposio(id: string) {
    setComposioBusy(id);
    setComposioError("");
    try {
      await api.request(`/api/composio/connections/${encodeURIComponent(id)}`, undefined, "DELETE");
      setConfirmDisconnect(undefined);
      setComposioAttempt((attempt) => attempt + 1);
      notify("Compte déconnecté et autorisation révoquée.");
    } catch (e) {
      setComposioError(e instanceof Error ? e.message : String(e));
    } finally {
      setComposioBusy("");
    }
  }
  async function connect(capability: "read" | "write") {
    setBusy(true);
    setError("");
    try {
      const result = await api.request<{ url: string | null; connected?: boolean }>(
        "/api/google/connect",
        { capability },
      );
      if (result.url) {
        await Linking.openURL(result.url);
        notify("Terminez la connexion dans votre navigateur, puis actualisez votre espace.");
      } else {
        await refresh();
        notify("Les données Google locales sont prêtes.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    setBusy(true);
    setError("");
    try {
      await api.request("/api/google/disconnect", {});
      await refresh();
      notify("Google est déconnecté.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const google = w.connections.find((c) => c.id === "google");
  const connected = google?.status === "connected" || google?.status === "sample";
  const googleComposioConnected = googleComposioIntegrationIds.some((id) =>
    composioConnected(plannedIntegrations[id].toolkitSlug),
  );
  const normalizedQuery = normalizeConnectorSearch(query);
  const rows: {
    id: string;
    name: string;
    icon: LucideIcon;
    color: string;
    tileColor: string;
    brandIcon?: BrandIconName;
    connected: boolean;
    group: string;
    searchTerms?: string;
  }[] = [
    {
      id: "google",
      name: "Google",
      icon: Link2,
      brandIcon: "google" as const,
      color: "#4285F4",
      tileColor: "#EEF4FF",
      connected: connected || googleComposioConnected,
      group: "google",
      searchTerms: "Google Workspace Gmail Agenda Calendar",
    },
    {
      id: "browser",
      name: "Ordinateur de l’assistant",
      icon: Globe2,
      color: "#5B3E65",
      tileColor: colors.sky,
      connected: w.connections.some((c) => c.id === "browser" && c.status === "connected"),
      group: "browser",
    },
  ].filter((row) =>
    normalizeConnectorSearch(`${row.name} ${row.group} ${row.searchTerms ?? ""}`).includes(
      normalizedQuery,
    ),
  );
  const catalogPage = catalogResult?.key === catalogRequestKey ? catalogResult.page : undefined;
  const catalogItems = catalogPage?.items ?? [];
  const selectedToolkitSlug = selected?.startsWith("composio:")
    ? selected.slice("composio:".length)
    : selected
      ? plannedIntegrations[selected]?.toolkitSlug
      : undefined;
  const selectedToolkit = selectedToolkitSlug ? composioToolkit(selectedToolkitSlug) : undefined;
  const selectedCatalogToolkit = selectedToolkitSlug
    ? selectedCatalogItem?.slug === selectedToolkitSlug
      ? selectedCatalogItem
      : catalogItems.find((toolkit) => toolkit.slug === selectedToolkitSlug)
    : undefined;
  const selectedIntegration = selectedToolkitSlug
    ? plannedIntegrationByToolkit.get(selectedToolkitSlug)
    : undefined;
  const selectedConnectionLabel = selectedCatalogToolkit
    ? catalogConnectionLabel(selectedCatalogToolkit)
    : selectedToolkit?.connections.some(
          (connection) => connection.enabled && connection.status.toUpperCase() === "ACTIVE",
        )
      ? "Connecté"
      : composioLoading
        ? "Vérification…"
        : composioError
          ? "État indisponible"
          : composio?.enabled
            ? selectedToolkit
              ? "Non connecté"
              : "État indisponible"
            : "Composio non configuré";
  return (
    <View style={{ gap: 22 }}>
      {!selected && composioError ? (
        <View style={{ gap: 8 }}>
          <ErrorNotice error={composioError} />
          <Button small onPress={() => setComposioAttempt((attempt) => attempt + 1)}>
            Réessayer de charger les connexions
          </Button>
        </View>
      ) : null}
      {[true, false].map((isConnected) => {
        const group = rows.filter((row) => row.connected === isConnected);
        if (!group.length) return null;
        return (
          <View key={String(isConnected)} style={{ gap: 8 }}>
            <Text style={[s.small, { marginLeft: 12 }]}>
              {isConnected
                ? w.mode === "sample"
                  ? "Vos connexions"
                  : "Connecté"
                : "Intégrations disponibles"}
            </Text>
            <View style={{ paddingHorizontal: 16, borderRadius: 23, backgroundColor: colors.sky }}>
              {group.map((row, index) => (
                <Pressable
                  key={row.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Gérer ${row.name}`}
                  onPress={() => {
                    if (row.group === "browser") open({ type: "computer" });
                    else setSelected(row.group === "google" ? row.group : row.id);
                  }}
                  style={[
                    s.row,
                    {
                      gap: 14,
                      minHeight: 68,
                      borderBottomWidth: index < group.length - 1 ? 1 : 0,
                      borderBottomColor: colors.line,
                    },
                  ]}
                >
                  <View
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 12,
                      backgroundColor: row.tileColor,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {row.brandIcon ? (
                      <BrandIcon name={row.brandIcon} size={23} />
                    ) : (
                      <row.icon size={19} strokeWidth={1.8} color={row.color} />
                    )}
                  </View>
                  <Text style={[s.text, { flex: 1 }]}>{row.name}</Text>
                  {row.connected && row.group === "google" && w.mode === "sample" && (
                    <Text style={s.small}>Données locales</Text>
                  )}
                  {row.connected ? (
                    <ChevronRight size={18} color={colors.muted} />
                  ) : (
                    <Text
                      style={{
                        fontSize: 13,
                        color: colors.accentDark,
                      }}
                    >
                      {row.group === "google" ? "Connecter" : "Configurer"}
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
      {catalogLoading ? (
        <View style={{ gap: 12 }} accessibilityLabel="Chargement du catalogue Composio">
          <LoadingNotice label="Chargement du catalogue Composio…" />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {(layout.isPhone
              ? ["phone-a", "phone-b", "phone-c"]
              : ["desktop-a", "desktop-b", "desktop-c", "desktop-d", "desktop-e", "desktop-f"]
            ).map((skeletonKey) => (
              <View
                key={`catalog-skeleton-${skeletonKey}`}
                accessible={false}
                style={{
                  width: layout.isPhone ? "100%" : layout.isTablet ? "47%" : "31%",
                  minHeight: 132,
                  padding: 14,
                  justifyContent: "space-between",
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: colors.line,
                  backgroundColor: colors.card,
                }}
              >
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 14,
                      backgroundColor: colors.disabled,
                    }}
                  />
                  <View style={{ flex: 1, gap: 8, paddingTop: 4 }}>
                    <View
                      style={{
                        width: "58%",
                        height: 12,
                        borderRadius: 6,
                        backgroundColor: colors.disabled,
                      }}
                    />
                    <View
                      style={{
                        width: "92%",
                        height: 10,
                        borderRadius: 6,
                        backgroundColor: colors.disabled,
                      }}
                    />
                    <View
                      style={{
                        width: "72%",
                        height: 10,
                        borderRadius: 6,
                        backgroundColor: colors.disabled,
                      }}
                    />
                  </View>
                </View>
                <View
                  style={{
                    width: "52%",
                    height: 10,
                    borderRadius: 6,
                    backgroundColor: colors.disabled,
                  }}
                />
              </View>
            ))}
          </View>
        </View>
      ) : null}
      {!catalogLoading && !catalogPage && catalogError ? (
        <View style={{ gap: 8 }}>
          <SectionHeading title="Connecteurs Composio" />
          <Text style={s.muted}>Catalogue Composio indisponible pour le moment.</Text>
          <ErrorNotice error={catalogError} />
          <Button small onPress={() => setCatalogAttempt((attempt) => attempt + 1)}>
            Réessayer de charger le catalogue
          </Button>
        </View>
      ) : null}
      {!catalogLoading && catalogPage?.configured === false ? (
        <View style={{ gap: 6 }}>
          <SectionHeading title="Connecteurs Composio" />
          <Text style={s.muted}>
            Composio n’est pas configuré sur le serveur. Le catalogue sera disponible après la
            configuration de la clé API côté serveur.
          </Text>
        </View>
      ) : null}
      {catalogPage?.configured ? (
        <View style={{ gap: 14 }}>
          <View style={{ gap: 5 }}>
            <SectionHeading
              title={normalizedQuery ? "Résultats Composio" : "Connecteurs Composio"}
            />
            <Text style={s.small}>
              {catalogPage.totalItems === null
                ? `${frenchCount(catalogItems.length, "service", "services")} chargés`
                : `${frenchCount(catalogPage.totalItems, "service", "services")} au catalogue · ${frenchCount(catalogItems.length, "service", "services")} chargés`}
            </Text>
          </View>
          {catalogCategories.length ? (
            <View style={{ gap: 7 }}>
              <Text style={s.small}>Filtrer par catégorie</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
              >
                <Button
                  small
                  primary={!categoryFilter}
                  selected={!categoryFilter}
                  accessibilityLabel="Afficher toutes les catégories"
                  onPress={() => setCategoryFilter("")}
                >
                  Toutes
                </Button>
                {catalogCategories.map((category) => (
                  <Button
                    key={category.id}
                    small
                    primary={categoryFilter === category.id}
                    selected={categoryFilter === category.id}
                    accessibilityLabel={`Filtrer par catégorie ${category.name}`}
                    onPress={() => setCategoryFilter(category.id)}
                  >
                    {category.name}
                  </Button>
                ))}
              </ScrollView>
            </View>
          ) : null}
          {catalogItems.length ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {catalogItems.map((toolkit) => {
                const categoryNames = (toolkit.categories ?? [])
                  .map((category) => category.name?.trim() || category.id)
                  .filter((name): name is string => Boolean(name))
                  .slice(0, 2)
                  .join(" · ");
                const statusLabel = catalogConnectionLabel(toolkit);
                return (
                  <Pressable
                    key={toolkit.slug}
                    accessibilityRole="button"
                    accessibilityLabel={`${toolkit.name}, ${statusLabel}. Afficher les détails.`}
                    accessibilityHint={`Ouvrir les détails de ${toolkit.name}.`}
                    onPress={() => {
                      setSelectedCatalogItem(toolkit);
                      setSelected(`composio:${toolkit.slug}`);
                    }}
                    style={({ pressed }) => [
                      {
                        width: layout.isPhone ? "100%" : layout.isTablet ? "47%" : "31%",
                        minHeight: 142,
                        padding: 14,
                        justifyContent: "space-between",
                        gap: 12,
                        borderRadius: 18,
                        borderWidth: 1,
                        borderColor: colors.line,
                        backgroundColor: colors.card,
                      },
                      pressed && { opacity: 0.82 },
                    ]}
                  >
                    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 11 }}>
                      <ConnectorLogo name={toolkit.name} logoUrl={toolkit.logoUrl} />
                      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                        <Text numberOfLines={1} style={[s.text, { fontWeight: "600" }]}>
                          {toolkit.name}
                        </Text>
                        <Text numberOfLines={3} style={s.small}>
                          {toolkit.description || "Aucune description fournie par Composio."}
                        </Text>
                      </View>
                    </View>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text numberOfLines={1} style={[s.small, { flex: 1 }]}>
                        {categoryNames || "Catégorie non renseignée"}
                      </Text>
                      <Chip>{statusLabel}</Chip>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <Empty
              icon={Link2}
              title={catalogSearch || categoryFilter ? "Aucun résultat" : "Catalogue vide"}
              detail={
                catalogSearch || categoryFilter
                  ? "Aucun service Composio ne correspond à ces filtres."
                  : "Composio n’a renvoyé aucun service dans son catalogue."
              }
            >
              {categoryFilter ? (
                <Button small onPress={() => setCategoryFilter("")}>
                  Effacer le filtre de catégorie
                </Button>
              ) : null}
            </Empty>
          )}
          {catalogPage.nextCursor && catalogError ? (
            <View style={{ gap: 8 }}>
              <Text style={s.small}>Impossible de charger la suite du catalogue.</Text>
              <ErrorNotice error={catalogError} />
              <Button small busy={catalogLoadingMore} onPress={() => void loadMoreCatalog()}>
                Réessayer
              </Button>
            </View>
          ) : null}
          {catalogPage.nextCursor && !catalogError ? (
            <Button
              small
              busy={catalogLoadingMore}
              disabled={catalogLoadingMore}
              onPress={() => void loadMoreCatalog()}
            >
              Charger plus de connecteurs
            </Button>
          ) : null}
        </View>
      ) : null}
      {selected && (
        <Sheet
          title={
            selected === "google"
              ? "Google Workspace"
              : selectedCatalogToolkit?.name ||
                selectedIntegration?.name ||
                selectedToolkit?.name ||
                "Intégration"
          }
          subtitle={
            selected === "google"
              ? google?.account || "Gmail · Agenda · Docs · Drive · Sheets · Slides"
              : selectedToolkitSlug
                ? "Catalogue Composio · connexion de compte"
                : "Intégration"
          }
          onClose={() => {
            setSelected(undefined);
            setSelectedCatalogItem(undefined);
          }}
        >
          {selected === "google" ? (
            <View style={{ gap: 20 }}>
              <View style={[s.row, { gap: 12 }]}>
                <View
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 15,
                    backgroundColor: "#FFFFFF",
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: 1,
                    borderColor: colors.line,
                  }}
                >
                  <BrandIcon name="google" size={29} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={s.text}>Un seul espace pour Google</Text>
                  <Text style={s.small}>Gmail · Agenda · Docs · Drive · Sheets · Slides</Text>
                </View>
              </View>

              <View style={{ gap: 12 }}>
                <Text style={s.text}>Gmail et Google Agenda</Text>
                <Text style={s.muted}>
                  Retrouvez vos messages et événements dans vos conversations. Commencez par l’accès
                  en lecture, puis activez l’envoi et la modification lorsque vous en aurez besoin.
                </Text>
                <View style={[s.row, { gap: 7, flexWrap: "wrap" }]}>
                  {google?.capabilities.map((cap) => (
                    <Chip key={cap}>{capabilityLabel(cap)}</Chip>
                  ))}
                </View>
                <ErrorNotice error={error} />
                <Button busy={busy} primary icon={Link2} onPress={() => void connect("read")}>
                  Connecter Google
                </Button>
                <Button busy={busy} onPress={() => void connect("write")}>
                  Autoriser l’envoi et la modification
                </Button>
                {connected && (
                  <Button busy={busy} danger onPress={() => void disconnect()}>
                    Déconnecter Google
                  </Button>
                )}
                <SettingsLine
                  label="Environnement"
                  value={
                    w.mode === "sample" ? "Local · données de démonstration" : "Espace en ligne"
                  }
                />
                <SettingsLine
                  label="Assistant"
                  value={
                    w.runtime.provider === "sample"
                      ? "Parcours guidés"
                      : w.runtime.configured
                        ? "Modèle connecté"
                        : "Modèle non configuré"
                  }
                />
                <SettingsLine
                  label="Conversations enrichies"
                  value={w.runtime.richThreads ? "CopilotKit Intelligence" : "Non connecté"}
                />
                <Button
                  small
                  icon={ArrowDownToLine}
                  onPress={() => void refresh().catch((e) => setError(String(e)))}
                >
                  Actualiser Gmail et Agenda
                </Button>
              </View>

              <View
                style={{ gap: 12, borderTopWidth: 1, borderColor: colors.line, paddingTop: 18 }}
              >
                <Text style={s.text}>Docs, Drive, Sheets et Slides</Text>
                <Text style={s.muted}>
                  Ces services se connectent séparément avec Composio. L’assistant n’y accède qu’en
                  lecture seule; les modifications restent soumises au parcours d’approbation
                  Alineo.
                </Text>
                <ErrorNotice error={composioError} />
                {composioMessage ? <Text style={s.small}>{composioMessage}</Text> : null}
                {composioLoading ? <LoadingNotice label="Chargement des services Google…" /> : null}
                {!composioLoading && !composio?.enabled ? (
                  <Text style={s.muted}>
                    Composio n’est pas configuré sur le serveur. Un administrateur doit définir la
                    clé API; Composio utilise son authentification gérée lorsqu’elle est proposée,
                    sinon une auth-config serveur peut être nécessaire.
                  </Text>
                ) : null}
                {composio?.enabled
                  ? googleComposioIntegrationIds.map((id) => {
                      const integration = plannedIntegrations[id];
                      const toolkit = composioToolkit(integration.toolkitSlug);
                      const active = toolkit?.connections.some(
                        (connection) =>
                          connection.enabled && connection.status.toUpperCase() === "ACTIVE",
                      );
                      return (
                        <View
                          key={id}
                          style={{
                            gap: 9,
                            paddingVertical: 12,
                            borderTopWidth: 1,
                            borderColor: colors.line,
                          }}
                        >
                          <View style={[s.row, { gap: 10 }]}>
                            <View
                              style={{
                                width: 36,
                                height: 36,
                                borderRadius: 11,
                                backgroundColor: colors.sky,
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <ConnectorBrandIcon icon={integration.icon} size={22} />
                            </View>
                            <Text style={[s.text, { flex: 1 }]}>{integration.name}</Text>
                            <Chip>
                              {active
                                ? "Connecté"
                                : toolkit?.canConnect
                                  ? "Disponible"
                                  : toolkit?.noAuth
                                    ? "Sans compte"
                                    : "À configurer"}
                            </Chip>
                          </View>
                          <Text style={s.small}>{integration.detail}</Text>
                          {toolkit?.connections.map((connection) => (
                            <View
                              key={connection.id}
                              style={{
                                gap: 8,
                                paddingVertical: 9,
                                borderTopWidth: 1,
                                borderColor: colors.line,
                              }}
                            >
                              <SettingsLine
                                label="État du compte"
                                value={`${composioStatusLabel(connection.status)}${connection.enabled ? "" : " · désactivé"}`}
                              />
                              <SettingsLine
                                label="Ajouté le"
                                value={dateLabel(connection.createdAt)}
                              />
                              <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
                                <Button
                                  small
                                  busy={composioBusy === connection.id}
                                  disabled={Boolean(composioBusy)}
                                  onPress={() =>
                                    void updateComposioConnection(
                                      connection.id,
                                      !connection.enabled,
                                    )
                                  }
                                >
                                  {connection.enabled ? "Désactiver" : "Réactiver"}
                                </Button>
                                {confirmDisconnect === connection.id ? (
                                  <>
                                    <Text style={s.small}>
                                      La révocation supprimera ce lien et ses autorisations
                                      Composio.
                                    </Text>
                                    <Button
                                      small
                                      disabled={Boolean(composioBusy)}
                                      onPress={() => setConfirmDisconnect(undefined)}
                                    >
                                      Annuler
                                    </Button>
                                    <Button
                                      small
                                      danger
                                      busy={composioBusy === connection.id}
                                      disabled={Boolean(composioBusy)}
                                      onPress={() => void disconnectComposio(connection.id)}
                                    >
                                      Confirmer la révocation
                                    </Button>
                                  </>
                                ) : (
                                  <Button
                                    small
                                    danger
                                    disabled={Boolean(composioBusy)}
                                    onPress={() => setConfirmDisconnect(connection.id)}
                                  >
                                    Déconnecter
                                  </Button>
                                )}
                              </View>
                            </View>
                          ))}
                          {toolkit?.canConnect ? (
                            <Button
                              primary
                              icon={Link2}
                              busy={composioBusy === integration.toolkitSlug}
                              disabled={Boolean(composioBusy)}
                              onPress={() => void connectComposio(integration.toolkitSlug)}
                            >
                              {toolkit.connections.length
                                ? `Ajouter un compte ${integration.name}`
                                : `Connecter ${integration.name}`}
                            </Button>
                          ) : (
                            <Text style={s.small}>
                              {toolkit?.noAuth
                                ? `${integration.name} ne nécessite pas de compte; Alineo ne lance pas de connexion Composio pour ce service.`
                                : `Composio ne propose pas d’authentification gérée pour ${integration.name}. Un auth-config serveur est nécessaire.`}
                            </Text>
                          )}
                        </View>
                      );
                    })
                  : null}
                {composioError ? (
                  <Button small onPress={() => setComposioAttempt((attempt) => attempt + 1)}>
                    Réessayer
                  </Button>
                ) : null}
                <Button
                  small
                  icon={ArrowDownToLine}
                  disabled={Boolean(composioBusy)}
                  onPress={() => setComposioAttempt((attempt) => attempt + 1)}
                >
                  Actualiser les services Google
                </Button>
              </View>
            </View>
          ) : selectedCatalogToolkit || selectedToolkit ? (
            <View style={{ gap: 14 }}>
              <View style={[s.row, { gap: 11 }]}>
                {selectedCatalogToolkit ? (
                  <ConnectorLogo
                    name={selectedCatalogToolkit.name}
                    logoUrl={selectedCatalogToolkit.logoUrl}
                    size={42}
                  />
                ) : (
                  <View
                    style={{
                      width: 42,
                      height: 42,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 13,
                      backgroundColor: colors.sky,
                    }}
                  >
                    <ConnectorBrandIcon icon={selectedIntegration?.icon ?? Link2} size={25} />
                  </View>
                )}
                <Chip>{selectedConnectionLabel}</Chip>
              </View>
              <Text style={s.muted}>
                {selectedCatalogToolkit?.description ||
                  selectedIntegration?.detail ||
                  "Aucune description fournie par Composio."}
              </Text>
              <Text style={s.small}>
                Alineo n’indique « connecté » que lorsqu’un compte actif existe pour cet
                utilisateur. Les outils Composio restent limités à la lecture seule; les actions
                d’écriture sont soumises à la revue et à l’approbation Alineo.
              </Text>
              <ErrorNotice error={composioError} />
              {composioMessage ? <Text style={s.small}>{composioMessage}</Text> : null}
              {composioLoading ? (
                <LoadingNotice label="Chargement de l’état de connexion Composio…" />
              ) : null}
              {!composioLoading && composio && !composio.enabled ? (
                <Text style={s.muted}>Composio n’est pas configuré sur le serveur.</Text>
              ) : null}
              {!composioLoading && composio?.enabled && !selectedToolkit ? (
                <Text style={s.muted}>
                  L’état de connexion de ce service est indisponible pour le moment.
                </Text>
              ) : null}
              {composio?.enabled && selectedToolkit && !selectedToolkit.canConnect ? (
                <Text style={s.muted}>
                  {selectedCatalogToolkit?.noAuth === true || selectedToolkit.noAuth
                    ? `${selectedCatalogToolkit?.name || selectedToolkit.name} ne nécessite pas de compte à connecter.`
                    : `Aucune méthode d’authentification n’est disponible pour ${selectedCatalogToolkit?.name || selectedToolkit.name}.`}
                </Text>
              ) : null}
              <SettingsLine
                label="Toolkit Composio"
                value={
                  selectedCatalogToolkit?.slug || selectedToolkit?.slug || selectedToolkitSlug || ""
                }
              />
              {selectedToolkit?.connections.map((connection) => (
                <View
                  key={connection.id}
                  style={{
                    gap: 8,
                    paddingVertical: 9,
                    borderTopWidth: 1,
                    borderColor: colors.line,
                  }}
                >
                  <SettingsLine
                    label="État du compte"
                    value={`${composioStatusLabel(connection.status)}${connection.enabled ? "" : " · désactivé"}`}
                  />
                  <SettingsLine label="Ajouté le" value={dateLabel(connection.createdAt)} />
                  <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
                    <Button
                      small
                      busy={composioBusy === connection.id}
                      disabled={Boolean(composioBusy)}
                      onPress={() =>
                        void updateComposioConnection(connection.id, !connection.enabled)
                      }
                    >
                      {connection.enabled ? "Désactiver" : "Réactiver"}
                    </Button>
                    {confirmDisconnect === connection.id ? (
                      <>
                        <Text style={s.small}>
                          La révocation supprimera ce lien et ses autorisations Composio.
                        </Text>
                        <Button
                          small
                          disabled={Boolean(composioBusy)}
                          onPress={() => setConfirmDisconnect(undefined)}
                        >
                          Annuler
                        </Button>
                        <Button
                          small
                          danger
                          busy={composioBusy === connection.id}
                          disabled={Boolean(composioBusy)}
                          onPress={() => void disconnectComposio(connection.id)}
                        >
                          Confirmer la révocation
                        </Button>
                      </>
                    ) : (
                      <Button
                        small
                        danger
                        disabled={Boolean(composioBusy)}
                        onPress={() => setConfirmDisconnect(connection.id)}
                      >
                        Déconnecter
                      </Button>
                    )}
                  </View>
                </View>
              ))}
              {composio?.enabled && selectedToolkit?.canConnect && selectedToolkitSlug ? (
                <Button
                  primary
                  icon={Link2}
                  busy={composioBusy === selectedToolkitSlug}
                  disabled={Boolean(composioBusy)}
                  onPress={() => void connectComposio(selectedToolkitSlug)}
                >
                  {selectedToolkit.connections.length
                    ? `Ajouter un compte ${selectedIntegration?.name ?? selectedCatalogToolkit?.name ?? selectedToolkit.name}`
                    : `Connecter ${selectedIntegration?.name ?? selectedCatalogToolkit?.name ?? selectedToolkit.name}`}
                </Button>
              ) : null}
              {composioError ? (
                <Button small onPress={() => setComposioAttempt((attempt) => attempt + 1)}>
                  Réessayer
                </Button>
              ) : null}
              <Button
                small
                icon={ArrowDownToLine}
                disabled={Boolean(composioBusy)}
                onPress={() => setComposioAttempt((attempt) => attempt + 1)}
              >
                Actualiser l’état Composio
              </Button>
            </View>
          ) : (
            <View style={{ gap: 15 }}>
              <Text style={s.muted}>Cette intégration n’est pas configurée.</Text>
            </View>
          )}
        </Sheet>
      )}
    </View>
  );
}
function SettingsLine({ label, value }: { label: string; value: string }) {
  return (
    <View
      style={[
        s.between,
        { gap: 15, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
      ]}
    >
      <Text style={s.muted}>{label}</Text>
      <Text style={[s.text, { fontSize: 12, flexShrink: 1, textAlign: "right" }]}>{value}</Text>
    </View>
  );
}

function capabilityLabel(value: string) {
  const scope = value.split("/").at(-1) || value;
  const names: Record<string, string> = {
    "gmail.readonly": "Lire Gmail",
    "gmail.send": "Envoyer des messages avec Gmail",
    "calendar.events.readonly": "Lire les événements du calendrier",
    "calendar.calendarlist.readonly": "Lire la liste des calendriers",
    "calendar.events": "Gérer les événements du calendrier",
    "calendar.readonly": "Lire les calendriers",
  };
  return names[scope] || scope;
}
