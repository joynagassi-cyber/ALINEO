import {
  ArrowRight,
  CheckCircle2,
  Columns3,
  Grid2X2,
  Heart,
  ListChecks,
  Minus,
  Plus,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type {
  PrayerMember,
  PrayerMemberKind,
  PrayerMemberStatus,
  PrayerSession,
  PrayerWorkspace,
} from "../../../packages/domain/src";
import { useContextPanel } from "./context-panel";
import { useLayout } from "./layout";
import {
  addPrayerMember,
  addPrayerSession,
  adjustPrayerSessionStart,
  nextPrayerStatus,
  type PrayerMemberDraft,
  prayerMemberKindLabel,
  prayerMemberQuadrant,
  prayerStatusLabel,
  removePrayerMember,
  removePrayerSession,
  resizePrayerSession,
  setPrayerMemberStatus,
  togglePrayerAssignment,
  togglePrayerMilestone,
  updatePrayerMember,
} from "./prayer-planner";
import {
  Button,
  Card,
  Chip,
  colors,
  Empty,
  ErrorNotice,
  Field,
  Heading,
  LoadingNotice,
  SectionHeading,
  Sheet,
  s,
} from "./ui";
import { useWorkspace } from "./workspace";

const statusOrder: PrayerMemberStatus[] = ["to-pray", "in-prayer", "follow-up"];
const statusDescriptions: Record<PrayerMemberStatus, string> = {
  "to-pray": "À prier",
  "in-prayer": "En prière",
  "follow-up": "À suivre",
};

function createId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function localDateStamp(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function displayMemberName(member: Pick<PrayerMember, "kind" | "name">) {
  if (member.kind === "family" && !/^famille\b/i.test(member.name)) return `Famille ${member.name}`;
  return member.name;
}

function hourRange(startTime: string, index: number) {
  const [hours, minutes] = startTime.split(":").map(Number);
  const start = (hours * 60 + minutes + index * 60) % (24 * 60);
  const end = (start + 60) % (24 * 60);
  const format = (total: number) =>
    `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  return `${format(start)}–${format(end)}`;
}

function ToggleButton({
  children,
  selected,
  onPress,
  small = true,
}: {
  children: string;
  selected: boolean;
  onPress: () => void;
  small?: boolean;
}) {
  return (
    <Button
      small={small}
      selected={selected}
      onPress={onPress}
      style={{
        backgroundColor: selected ? colors.sky : colors.raised,
        borderColor: selected ? colors.accentDark : colors.line,
      }}
    >
      {children}
    </Button>
  );
}

function MemberCard({
  member,
  onEdit,
  onAdvance,
  onSelect,
}: {
  member: PrayerMember;
  onEdit: () => void;
  onAdvance: () => void;
  onSelect?: () => void;
}) {
  const MemberIcon = member.kind === "family" ? Users : Heart;
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <View style={[s.row, { alignItems: "flex-start", gap: 11 }]}>
        <View style={[s.iconBox, { width: 38, height: 38, backgroundColor: colors.lavender }]}>
          <MemberIcon size={18} color={colors.accentDark} />
        </View>
        <View style={{ flex: 1, gap: 5 }}>
          <Heading level={3} style={s.heading}>
            {displayMemberName(member)}
          </Heading>
          <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
            <Chip>{prayerMemberKindLabel(member.kind)}</Chip>
            <Chip tint={member.urgent ? colors.orange : undefined}>
              {member.urgent ? "Urgent" : "À son rythme"}
            </Chip>
            <Chip tint={member.important ? colors.green : undefined}>
              {member.important ? "Important" : "À garder en veille"}
            </Chip>
            <Chip>{prayerStatusLabel(member.status)}</Chip>
          </View>
        </View>
      </View>
      <Text style={s.muted}>{member.description}</Text>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        {onSelect && (
          <Button small onPress={onSelect}>
            Détails
          </Button>
        )}
        <Button small icon={ArrowRight} onPress={onAdvance}>
          Passer à « {prayerStatusLabel(nextPrayerStatus(member.status))} »
        </Button>
        <Button small onPress={onEdit}>
          Modifier
        </Button>
      </View>
    </Card>
  );
}

function PrayerMemberForm({
  member,
  onClose,
  onSave,
  onDelete,
}: {
  member?: PrayerMember;
  onClose: () => void;
  onSave: (draft: PrayerMemberDraft, status: PrayerMemberStatus) => void;
  onDelete?: () => void;
}) {
  const [kind, setKind] = useState<PrayerMemberKind>(member?.kind ?? "person");
  const [name, setName] = useState(member?.name ?? "");
  const [description, setDescription] = useState(member?.description ?? "");
  const [urgent, setUrgent] = useState(member?.urgent ?? false);
  const [important, setImportant] = useState(member?.important ?? true);
  const [status, setStatus] = useState<PrayerMemberStatus>(member?.status ?? "to-pray");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const valid = !!name.trim() && !!description.trim();

  return (
    <Sheet
      title={member ? "Modifier l’entrée" : "Ajouter à la liste de prière"}
      subtitle="Une fiche par personne ou par famille, avec un descriptif et des priorités que vous pouvez faire évoluer."
      onClose={onClose}
    >
      <View style={{ gap: 14 }}>
        <View style={{ gap: 7 }}>
          <Text style={[s.small, { fontWeight: "700", color: colors.text }]}>
            Cette entrée représente
          </Text>
          <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
            <ToggleButton selected={kind === "person"} onPress={() => setKind("person")}>
              Une personne
            </ToggleButton>
            <ToggleButton selected={kind === "family"} onPress={() => setKind("family")}>
              Toute une famille
            </ToggleButton>
          </View>
          {kind === "family" && (
            <Text style={s.small}>
              Une seule fiche représentera la famille entière; vous pourrez préciser les besoins
              communs ci-dessous.
            </Text>
          )}
        </View>
        <Field
          label={kind === "family" ? "Nom de la famille" : "Nom de la personne"}
          value={name}
          onChangeText={setName}
          placeholder={kind === "family" ? "Ex. Ahouansou" : "Ex. Marie"}
          maxLength={120}
          required
        />
        <Field
          label="Descriptif et sujets de prière"
          value={description}
          onChangeText={setDescription}
          placeholder={
            kind === "family"
              ? "Besoins partagés, situation familiale ou sujets à confier…"
              : "Contexte utile, besoins exprimés ou sujets à confier…"
          }
          hint="Évitez les informations que vous ne souhaitez pas partager avec votre assistant."
          multiline
          maxLength={1200}
          required
        />
        <View style={{ gap: 7 }}>
          <Text style={[s.small, { fontWeight: "700", color: colors.text }]}>Urgence</Text>
          <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
            <ToggleButton selected={urgent} onPress={() => setUrgent(true)}>
              Urgent
            </ToggleButton>
            <ToggleButton selected={!urgent} onPress={() => setUrgent(false)}>
              Pas urgent
            </ToggleButton>
          </View>
        </View>
        <View style={{ gap: 7 }}>
          <Text style={[s.small, { fontWeight: "700", color: colors.text }]}>Importance</Text>
          <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
            <ToggleButton selected={important} onPress={() => setImportant(true)}>
              Important
            </ToggleButton>
            <ToggleButton selected={!important} onPress={() => setImportant(false)}>
              À garder en veille
            </ToggleButton>
          </View>
        </View>
        {member && (
          <View style={{ gap: 7 }}>
            <Text style={[s.small, { fontWeight: "700", color: colors.text }]}>Étape actuelle</Text>
            <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
              {statusOrder.map((item) => (
                <ToggleButton key={item} selected={status === item} onPress={() => setStatus(item)}>
                  {statusDescriptions[item]}
                </ToggleButton>
              ))}
            </View>
          </View>
        )}
        <Button
          primary
          disabled={!valid}
          onPress={() =>
            onSave(
              { kind, name: name.trim(), description: description.trim(), urgent, important },
              status,
            )
          }
        >
          {member ? "Enregistrer les changements" : "Ajouter à ma liste"}
        </Button>
        {onDelete && !confirmDelete && (
          <Button danger onPress={() => setConfirmDelete(true)} icon={Trash2}>
            Supprimer cette entrée
          </Button>
        )}
        {onDelete && confirmDelete && (
          <Card style={{ gap: 10, backgroundColor: colors.errorSurface }}>
            <Text style={s.text}>
              Supprimer cette fiche et ses attributions horaires ? Cette action est irréversible.
            </Text>
            <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
              <Button danger onPress={onDelete}>
                Oui, supprimer
              </Button>
              <Button onPress={() => setConfirmDelete(false)}>Annuler</Button>
            </View>
          </Card>
        )}
      </View>
    </Sheet>
  );
}

function PrayerSessionCard({
  session,
  sessionsCount,
  members,
  today,
  onMoveTime,
  onResize,
  onAddHour,
  onRemove,
  onToggleMember,
  onToggleComplete,
}: {
  session: PrayerSession;
  sessionsCount: number;
  members: PrayerMember[];
  today: string;
  onMoveTime: (direction: -1 | 1) => void;
  onResize: (hours: number) => void;
  onAddHour: () => void;
  onRemove: () => void;
  onToggleMember: (milestoneId: string, memberId: string) => void;
  onToggleComplete: (milestoneId: string) => void;
}) {
  return (
    <Card style={{ gap: 14 }}>
      <View style={[s.row, { alignItems: "flex-start", gap: 12, flexWrap: "wrap" }]}>
        <View style={{ flex: 1, minWidth: 180, gap: 4 }}>
          <Heading level={3} style={s.heading}>
            {session.title}
          </Heading>
          <Text style={s.small}>
            {session.milestones.length} jalon{session.milestones.length > 1 ? "s" : ""} d’une heure
          </Text>
        </View>
        {sessionsCount > 2 && (
          <Button small danger icon={Trash2} onPress={onRemove}>
            Retirer cette période
          </Button>
        )}
      </View>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        <Chip tint={colors.sky}>Début · {session.startTime}</Chip>
        <Button small icon={Minus} onPress={() => onMoveTime(-1)}>
          − 30 min
        </Button>
        <Button small icon={Plus} onPress={() => onMoveTime(1)}>
          + 30 min
        </Button>
        <View style={{ width: 1, height: 28, backgroundColor: colors.line, marginHorizontal: 2 }} />
        <Button
          small
          disabled={session.milestones.length <= 1}
          icon={Minus}
          onPress={() => onResize(session.milestones.length - 1)}
        >
          Réduire d’1 h
        </Button>
        <Button small disabled={session.milestones.length >= 6} icon={Plus} onPress={onAddHour}>
          Ajouter 1 h
        </Button>
      </View>
      <View style={{ gap: 10 }}>
        {session.milestones.map((milestone, index) => {
          const complete = milestone.completedOn === today;
          const assigned = new Set(milestone.memberIds);
          return (
            <Card
              key={milestone.id}
              style={{ padding: 14, gap: 11, borderWidth: 1, borderColor: colors.line }}
            >
              <View style={[s.row, { alignItems: "flex-start", gap: 10, flexWrap: "wrap" }]}>
                <View style={{ flex: 1, minWidth: 125, gap: 3 }}>
                  <Text style={s.heading}>{milestone.title}</Text>
                  <Text style={s.small}>{hourRange(session.startTime, index)} · 60 minutes</Text>
                </View>
                <Button
                  small
                  selected={complete}
                  icon={CheckCircle2}
                  onPress={() => onToggleComplete(milestone.id)}
                  style={{
                    backgroundColor: complete ? colors.green : colors.raised,
                    borderColor: complete ? colors.accentDark : colors.line,
                  }}
                >
                  {complete ? "Accomplie aujourd’hui" : "Marquer accomplie"}
                </Button>
              </View>
              <Text style={s.small}>
                {milestone.memberIds.length
                  ? `${milestone.memberIds.length} entrée${milestone.memberIds.length > 1 ? "s" : ""} assignée${milestone.memberIds.length > 1 ? "s" : ""}`
                  : "Choisissez qui porter dans cette heure."}
              </Text>
              {members.length ? (
                <View style={[s.row, { gap: 7, flexWrap: "wrap" }]}>
                  {members.map((member) => (
                    <ToggleButton
                      key={member.id}
                      selected={assigned.has(member.id)}
                      onPress={() => onToggleMember(milestone.id, member.id)}
                    >
                      {displayMemberName(member)}
                    </ToggleButton>
                  ))}
                </View>
              ) : (
                <Text style={s.small}>
                  Ajoutez une personne ou une famille pour commencer à organiser les sujets.
                </Text>
              )}
            </Card>
          );
        })}
      </View>
    </Card>
  );
}

function agentPrayerPrompt(prayer: PrayerWorkspace) {
  const list = prayer.members.map((member) => ({
    type: member.kind === "family" ? "famille entière (une seule entrée)" : "personne",
    name: displayMemberName(member),
    description: member.description,
    urgent: member.urgent,
    important: member.important,
    status: prayerStatusLabel(member.status),
  }));
  const schedule = prayer.sessions.map((session) => ({
    period: session.title,
    startTime: session.startTime,
    hourlyMilestones: session.milestones.length,
    currentAssignments: session.milestones.map((milestone) => ({
      hour: milestone.title,
      people: milestone.memberIds
        .map((id) => prayer.members.find((member) => member.id === id))
        .filter((member): member is PrayerMember => !!member)
        .map(displayMemberName),
    })),
  }));
  return [
    "Aide-moi à configurer et organiser mon espace d’intercession dans Alineo.",
    "Propose un ordre de prière fondé sur l’urgence et l’importance, puis une répartition équilibrée dans mes périodes quotidiennes et leurs jalons d’une heure.",
    "Voici les informations de ma liste, que je choisis de partager pour cette demande :",
    JSON.stringify({ prayerList: list, dailyPeriods: schedule }, null, 2),
    "Ne déduis pas de détails personnels absents, signale les besoins d’informations et ne modifie aucune fiche ni aucun horaire sans me demander confirmation. Réponds en français avec un plan clair que je pourrai appliquer moi-même.",
  ].join("\n\n");
}

export function IntercessionScreen() {
  const { api, ask, notify } = useWorkspace();
  const layout = useLayout();
  const { width } = layout;
  const compact = layout.isPhone;
  const desktop = layout.hasContextPanel;
  const { register } = useContextPanel();
  const [prayer, setPrayer] = useState<PrayerWorkspace | null>(null);
  const prayerRef = useRef<PrayerWorkspace | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveRevision = useRef(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<"list" | "kanban" | "matrix">("list");
  const [editingMember, setEditingMember] = useState<PrayerMember | "new" | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string>();
  const [today, setToday] = useState(localDateStamp);

  useEffect(() => {
    const timer = setInterval(() => {
      const date = localDateStamp();
      setToday((current) => (current === date ? current : date));
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const loaded = await api.request<PrayerWorkspace>("/api/prayer");
      prayerRef.current = loaded;
      setPrayer(loaded);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSnapshot = useCallback(
    (snapshot: PrayerWorkspace, revision: number) => {
      saveQueue.current = saveQueue.current
        .catch(() => undefined)
        .then(async () => {
          try {
            const saved = await api.request<PrayerWorkspace>("/api/prayer", snapshot, "PUT");
            if (revision === saveRevision.current) {
              prayerRef.current = saved;
              setPrayer(saved);
              setSaveError("");
              setSaving(false);
            }
          } catch (error) {
            if (revision === saveRevision.current) {
              setSaveError(error instanceof Error ? error.message : String(error));
              setSaving(false);
            }
          }
        });
    },
    [api],
  );

  const commit = useCallback(
    (update: (current: PrayerWorkspace) => PrayerWorkspace) => {
      const current = prayerRef.current;
      if (!current) return;
      const next = { ...update(current), updatedAt: new Date().toISOString() };
      const revision = ++saveRevision.current;
      prayerRef.current = next;
      setPrayer(next);
      setSaveError("");
      setSaving(true);
      saveSnapshot(next, revision);
    },
    [saveSnapshot],
  );

  const retrySave = useCallback(() => {
    const current = prayerRef.current;
    if (!current) return;
    const next = { ...current, updatedAt: new Date().toISOString() };
    const revision = ++saveRevision.current;
    prayerRef.current = next;
    setPrayer(next);
    setSaving(true);
    setSaveError("");
    saveSnapshot(next, revision);
  }, [saveSnapshot]);

  const counts = useMemo(() => {
    const milestones = prayer?.sessions.flatMap((session) => session.milestones) ?? [];
    return {
      members: prayer?.members.length ?? 0,
      sessions: prayer?.sessions.length ?? 0,
      done: milestones.filter((milestone) => milestone.completedOn === today).length,
      milestones: milestones.length,
    };
  }, [prayer, today]);
  const selectedMember = prayer?.members.find((member) => member.id === selectedMemberId);
  useEffect(() => {
    if (!desktop) return;
    const content = selectedMember ? (
      <View style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <Text style={s.label}>{prayerMemberKindLabel(selectedMember.kind)}</Text>
          <Text style={s.heading}>{displayMemberName(selectedMember)}</Text>
        </View>
        <Text style={s.label}>Descriptif et sujets de prière</Text>
        <Text style={s.muted}>{selectedMember.description || "Aucun descriptif enregistré."}</Text>
        <View style={[s.row, { gap: 7, flexWrap: "wrap" }]}>
          <Chip tint={selectedMember.urgent ? colors.orange : undefined}>
            {selectedMember.urgent ? "Urgent" : "À son rythme"}
          </Chip>
          <Chip tint={selectedMember.important ? colors.green : undefined}>
            {selectedMember.important ? "Important" : "À garder en veille"}
          </Chip>
          <Chip>{prayerStatusLabel(selectedMember.status)}</Chip>
        </View>
        <Button onPress={() => setEditingMember(selectedMember)}>Modifier cette fiche</Button>
      </View>
    ) : (
      <Text style={s.muted}>
        Sélectionnez une entrée dans votre liste pour consulter son détail ici.
      </Text>
    );
    return register(
      selectedMember ? `prayer-member:${selectedMember.id}` : "prayer-details",
      selectedMember ? `Détail · ${displayMemberName(selectedMember)}` : "Prière · Détails",
      content,
    );
  }, [desktop, register, selectedMember]);

  const handleSaveMember = (draft: PrayerMemberDraft, status: PrayerMemberStatus) => {
    const now = new Date();
    if (editingMember === "new") {
      commit((current) => addPrayerMember(current, draft, createId(), now));
      notify("Entrée ajoutée à votre liste de prière.");
    } else if (editingMember) {
      commit((current) => updatePrayerMember(current, editingMember.id, { ...draft, status }, now));
      notify("Fiche de prière mise à jour.");
    }
    setEditingMember(null);
  };

  const editSheetMember = editingMember && editingMember !== "new" ? editingMember : undefined;

  return (
    <View style={{ gap: 20 }}>
      <Card
        style={{
          padding: compact ? 18 : 24,
          gap: 17,
          backgroundColor: colors.sky,
          overflow: "hidden",
        }}
      >
        <View style={[s.row, { gap: 9 }]}>
          <View style={[s.iconBox, { width: 38, height: 38, backgroundColor: colors.card }]}>
            <Heart size={19} color={colors.accentDark} />
          </View>
          <Text style={[s.label, { color: colors.accentDark }]}>Votre espace d’intercession</Text>
        </View>
        <View style={{ gap: 8, maxWidth: 640 }}>
          <Heading
            level={2}
            style={[s.title, { fontSize: compact ? 24 : 30, lineHeight: compact ? 31 : 38 }]}
          >
            Une liste vivante, une heure à la fois.
          </Heading>
          <Text style={[s.muted, { maxWidth: 620 }]}>
            Ajoutez une personne ou une seule fiche pour toute une famille, décrivez les sujets à
            porter et répartissez-les dans vos temps quotidiens de jeûne et d’intercession.
          </Text>
        </View>
        <View style={[s.row, { gap: 10, flexWrap: "wrap" }]}>
          <Stat label="Entrées" value={String(counts.members)} />
          <Stat label="Temps quotidiens" value={String(counts.sessions)} />
          <Stat
            label="Jalons accomplis aujourd’hui"
            value={`${counts.done}/${counts.milestones}`}
          />
        </View>
        <View style={{ gap: 7, alignItems: "flex-start" }}>
          <Button
            primary
            icon={Sparkles}
            disabled={!prayer}
            onPress={() => prayer && ask(agentPrayerPrompt(prayer))}
          >
            Demander un plan à Alineo
          </Button>
          <Text style={[s.small, { maxWidth: 560 }]}>
            À votre demande, les noms, descriptifs et horaires actuels seront transmis à l’agent
            dans le chat. Il propose; vous gardez la main sur les changements.
          </Text>
        </View>
      </Card>

      {loading && !prayer ? (
        <LoadingNotice label="Chargement de votre liste de prière…" centered />
      ) : null}
      <ErrorNotice error={loadError} />
      {!!loadError && (
        <Button small onPress={() => void load()} style={{ alignSelf: "flex-start" }}>
          Réessayer
        </Button>
      )}
      {!!saveError && (
        <Card style={{ gap: 10, borderWidth: 1, borderColor: colors.danger }}>
          <ErrorNotice
            error={`Les changements sont visibles ici, mais ne sont pas enregistrés. ${saveError}`}
          />
          <Button small onPress={retrySave} style={{ alignSelf: "flex-start" }}>
            Réessayer l’enregistrement
          </Button>
        </Card>
      )}
      {saving && !saveError && <Text style={s.small}>Enregistrement de votre espace…</Text>}

      {!!prayer && (
        <View
          style={{
            flexDirection: desktop ? "row" : "column",
            alignItems: "flex-start",
            gap: desktop ? 18 : 20,
          }}
        >
          <View style={[{ gap: 14, minWidth: 0 }, desktop ? { flex: 1 } : { width: "100%" }]}>
            <View style={[s.row, { justifyContent: "space-between", gap: 10, flexWrap: "wrap" }]}>
              <View style={{ flex: 1, minWidth: 180 }}>
                <SectionHeading title="Votre liste de prière" />
              </View>
              <Button primary icon={Plus} onPress={() => setEditingMember("new")}>
                Ajouter une entrée
              </Button>
            </View>
            <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
              <ViewButton
                selected={view === "list"}
                icon={ListChecks}
                onPress={() => setView("list")}
              >
                Liste
              </ViewButton>
              <ViewButton
                selected={view === "kanban"}
                icon={Columns3}
                onPress={() => setView("kanban")}
              >
                Kanban
              </ViewButton>
              <ViewButton
                selected={view === "matrix"}
                icon={Grid2X2}
                onPress={() => setView("matrix")}
              >
                Matrice d’Eisenhower
              </ViewButton>
            </View>
            {!prayer.members.length ? (
              <Empty
                icon={Users}
                title="Votre liste commence ici"
                detail="Ajoutez une personne ou une fiche Famille pour toute la famille, avec un descriptif des sujets à porter."
              >
                <Button primary icon={Plus} onPress={() => setEditingMember("new")}>
                  Ajouter la première entrée
                </Button>
              </Empty>
            ) : view === "list" ? (
              <View style={{ gap: 10 }}>
                {prayer.members.map((member) => (
                  <MemberCard
                    key={member.id}
                    member={member}
                    onEdit={() => setEditingMember(member)}
                    onSelect={desktop ? () => setSelectedMemberId(member.id) : undefined}
                    onAdvance={() =>
                      commit((current) =>
                        setPrayerMemberStatus(current, member.id, nextPrayerStatus(member.status)),
                      )
                    }
                  />
                ))}
              </View>
            ) : view === "kanban" ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator
                contentContainerStyle={{ gap: 12, paddingBottom: 4 }}
              >
                {statusOrder.map((status) => {
                  const members = prayer.members.filter((member) => member.status === status);
                  return (
                    <View
                      key={status}
                      style={{ width: Math.max(252, Math.min(310, (width - 90) / 3)), gap: 10 }}
                    >
                      <Card style={{ padding: 14, gap: 5, backgroundColor: colors.raised }}>
                        <View style={[s.row, { justifyContent: "space-between" }]}>
                          <Heading level={3} style={s.heading}>
                            {statusDescriptions[status]}
                          </Heading>
                          <Chip>{String(members.length)}</Chip>
                        </View>
                        <Text style={s.small}>{kanbanDescription(status)}</Text>
                      </Card>
                      {members.length ? (
                        members.map((member) => (
                          <MemberCard
                            key={member.id}
                            member={member}
                            onEdit={() => setEditingMember(member)}
                            onSelect={desktop ? () => setSelectedMemberId(member.id) : undefined}
                            onAdvance={() =>
                              commit((current) =>
                                setPrayerMemberStatus(
                                  current,
                                  member.id,
                                  nextPrayerStatus(member.status),
                                ),
                              )
                            }
                          />
                        ))
                      ) : (
                        <Card style={{ padding: 16 }}>
                          <Text style={s.small}>Aucune entrée ici pour le moment.</Text>
                        </Card>
                      )}
                    </View>
                  );
                })}
              </ScrollView>
            ) : (
              <EisenhowerMatrix
                members={prayer.members}
                compact={compact}
                onEdit={(member) => setEditingMember(member)}
                onAdvance={(member) =>
                  commit((current) =>
                    setPrayerMemberStatus(current, member.id, nextPrayerStatus(member.status)),
                  )
                }
              />
            )}
          </View>

          <View style={[{ gap: 14, minWidth: 0 }, desktop ? { flex: 1 } : { width: "100%" }]}>
            <View style={[s.row, { justifyContent: "space-between", gap: 10, flexWrap: "wrap" }]}>
              <View style={{ flex: 1, minWidth: 200 }}>
                <SectionHeading title="Rythme quotidien · jeûne et intercession" />
              </View>
              <Button
                small
                icon={Plus}
                onPress={() =>
                  commit((current) => addPrayerSession(current, createId(), createId()))
                }
              >
                Ajouter un temps
              </Button>
            </View>
            <Text style={[s.muted, { marginTop: -9 }]}>
              Au moins deux temps quotidiens sont conservés. Chaque jalon représente exactement une
              heure; ajustez l’heure, la durée et les personnes concernées.
            </Text>
            <View style={{ gap: 12 }}>
              {prayer.sessions.map((session) => (
                <PrayerSessionCard
                  key={session.id}
                  session={session}
                  sessionsCount={prayer.sessions.length}
                  members={prayer.members}
                  today={today}
                  onMoveTime={(direction) =>
                    commit((current) => adjustPrayerSessionStart(current, session.id, direction))
                  }
                  onResize={(hours) =>
                    commit((current) => resizePrayerSession(current, session.id, hours, createId))
                  }
                  onAddHour={() =>
                    commit((current) =>
                      resizePrayerSession(
                        current,
                        session.id,
                        session.milestones.length + 1,
                        createId,
                      ),
                    )
                  }
                  onRemove={() => {
                    commit((current) => removePrayerSession(current, session.id));
                    notify(
                      "Période retirée. Vérifiez les attributions restantes dans votre planning.",
                    );
                  }}
                  onToggleMember={(milestoneId, memberId) =>
                    commit((current) =>
                      togglePrayerAssignment(current, session.id, milestoneId, memberId),
                    )
                  }
                  onToggleComplete={(milestoneId) =>
                    commit((current) =>
                      togglePrayerMilestone(current, session.id, milestoneId, today),
                    )
                  }
                />
              ))}
            </View>
          </View>
        </View>
      )}

      {editingMember && (
        <PrayerMemberForm
          key={editSheetMember?.id ?? "new-prayer-entry"}
          member={editSheetMember}
          onClose={() => setEditingMember(null)}
          onSave={handleSaveMember}
          onDelete={
            editSheetMember
              ? () => {
                  commit((current) => removePrayerMember(current, editSheetMember.id));
                  setEditingMember(null);
                  notify("Entrée supprimée de la liste de prière.");
                }
              : undefined
          }
        />
      )}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View
      style={{
        minWidth: 118,
        paddingVertical: 9,
        paddingHorizontal: 12,
        borderRadius: 13,
        backgroundColor: colors.card,
        gap: 2,
      }}
    >
      <Text style={[s.heading, { fontSize: 18 }]}>{value}</Text>
      <Text style={s.small}>{label}</Text>
    </View>
  );
}

function ViewButton({
  selected,
  icon: Icon,
  onPress,
  children,
}: {
  selected: boolean;
  icon: typeof ListChecks;
  onPress: () => void;
  children: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 7,
        paddingHorizontal: 13,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: selected ? colors.accentDark : colors.line,
        backgroundColor: selected ? colors.sky : pressed ? colors.raised : colors.card,
      })}
    >
      <Icon size={15} color={selected ? colors.accentDark : colors.muted} />
      <Text
        style={[
          s.small,
          {
            color: selected ? colors.accentDark : colors.text,
            fontWeight: selected ? "700" : "500",
          },
        ]}
      >
        {children}
      </Text>
    </Pressable>
  );
}

function kanbanDescription(status: PrayerMemberStatus) {
  switch (status) {
    case "in-prayer":
      return "Les sujets portés dans les temps actuels.";
    case "follow-up":
      return "Les situations à garder en mémoire.";
    default:
      return "Les entrées à intégrer au prochain temps.";
  }
}

function EisenhowerMatrix({
  members,
  compact,
  onEdit,
  onAdvance,
}: {
  members: PrayerMember[];
  compact: boolean;
  onEdit: (member: PrayerMember) => void;
  onAdvance: (member: PrayerMember) => void;
}) {
  const quadrants = [
    {
      id: "priority",
      title: "Urgent et important",
      detail: "À porter en priorité.",
      tint: colors.orange,
    },
    {
      id: "plan",
      title: "Important, non urgent",
      detail: "À planifier dans un temps dédié.",
      tint: colors.green,
    },
    {
      id: "share",
      title: "Urgent, moins important",
      detail: "À discerner ou à partager.",
      tint: colors.lavender,
    },
    {
      id: "watch",
      title: "Ni urgent ni important",
      detail: "À garder en veille sans pression.",
      tint: colors.raised,
    },
  ] as const;
  const rows = compact
    ? quadrants.map((quadrant) => [quadrant])
    : [quadrants.slice(0, 2), quadrants.slice(2)];
  return (
    <View style={{ gap: 12 }}>
      <Text style={s.small}>
        Classez chaque entrée selon l’urgence et l’importance que vous lui attribuez. Vous pouvez
        réviser ces deux axes à tout moment.
      </Text>
      {rows.map((row) => (
        <View
          key={row.map((quadrant) => quadrant.id).join("-")}
          style={{ flexDirection: compact ? "column" : "row", gap: 12 }}
        >
          {row.map((quadrant) => {
            const items = members.filter((member) => prayerMemberQuadrant(member) === quadrant.id);
            return (
              <View key={quadrant.id} style={{ flex: 1, minWidth: 0 }}>
                <Card style={{ padding: 15, gap: 11, minHeight: 150 }}>
                  <View style={[s.row, { justifyContent: "space-between", gap: 8 }]}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Heading level={3} style={s.heading}>
                        {quadrant.title}
                      </Heading>
                      <Text style={s.small}>{quadrant.detail}</Text>
                    </View>
                    <Chip tint={quadrant.tint}>{String(items.length)}</Chip>
                  </View>
                  {items.length ? (
                    <View style={{ gap: 9 }}>
                      {items.map((member) => (
                        <MemberCard
                          key={member.id}
                          member={member}
                          onEdit={() => onEdit(member)}
                          onAdvance={() => onAdvance(member)}
                        />
                      ))}
                    </View>
                  ) : (
                    <Text style={s.small}>Aucune entrée dans ce quadrant.</Text>
                  )}
                </Card>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
