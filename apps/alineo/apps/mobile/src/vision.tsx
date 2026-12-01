import {
  AlarmClock,
  BookOpen,
  Check,
  CheckCircle2,
  Heart,
  Moon,
  Pencil,
  Plus,
  Sparkles,
  Timer,
  Trash2,
  Wind,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import type {
  VisionRoutine,
  VisionRoutineKind,
  VisionWorkspace,
} from "../../../packages/domain/src";
import { useContextPanel } from "./context-panel";
import { loadFocusTimerState, saveFocusTimerState } from "./focus-storage";
import {
  createFocusTimerState,
  normalizeFocusTimerState,
  prepareFocusSession,
} from "./focus-timer";
import { useLayout } from "./layout";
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
import {
  requestVisionNotificationPermission,
  synchronizeVisionNotifications,
  type VisionNotificationSyncResult,
} from "./vision-notifications";
import {
  completionForDay,
  daySummary,
  localDayStamp,
  toggleVisionCompletion,
  visionKindLabels,
  visionWeekdays,
  weekSummary,
} from "./vision-planner";
import { useWorkspace } from "./workspace";

const templates: {
  title: string;
  kind: VisionRoutineKind;
  durationMinutes: number;
  icon: typeof Heart;
  detail: string;
}[] = [
  {
    title: "Temps de prière",
    kind: "prayer",
    durationMinutes: 25,
    icon: Heart,
    detail: "Un temps choisi pour prier, sans objectif imposé.",
  },
  {
    title: "Lecture biblique",
    kind: "scripture",
    durationMinutes: 45,
    icon: BookOpen,
    detail: "Lecture et réflexion à votre rythme.",
  },
  {
    title: "Silence dans la présence de Dieu",
    kind: "silence",
    durationMinutes: 60,
    icon: Moon,
    detail: "Un espace sans obligation de résultat.",
  },
  {
    title: "Méditation et recueillement",
    kind: "meditation",
    durationMinutes: 60,
    icon: Wind,
    detail: "Une pratique à définir selon vos convictions.",
  },
  {
    title: "Retraite personnelle",
    kind: "spiritual-reading",
    durationMinutes: 120,
    icon: Sparkles,
    detail: "Un long bloc modulable, avec une pause si vous le souhaitez.",
  },
];

const breakFor = (minutes: number) =>
  minutes >= 120 ? 20 : minutes >= 90 ? 15 : minutes >= 45 ? 10 : 5;

function newId() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function formatReminder(value?: string) {
  return value ? `Horaire choisi · ${value}` : "Sans horaire choisi";
}

function routineDays(routine: VisionRoutine) {
  if (!routine.daysOfWeek.length) return "Aucun jour choisi";
  return visionWeekdays
    .filter((day) => routine.daysOfWeek.includes(day.value))
    .map((day) => day.short)
    .join(" · ");
}

function RoutineEditor({
  initial,
  onClose,
  onSave,
}: {
  initial: Partial<VisionRoutine>;
  onClose: () => void;
  onSave: (routine: VisionRoutine) => void;
}) {
  const now = new Date().toISOString();
  const [title, setTitle] = useState(initial.title ?? "");
  const [kind, setKind] = useState<VisionRoutineKind>(initial.kind ?? "custom");
  const [duration, setDuration] = useState(String(initial.durationMinutes ?? 25));
  const [days, setDays] = useState<number[]>(initial.daysOfWeek ?? []);
  const [reminder, setReminder] = useState(initial.reminderTime ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const validDuration =
    Number.isInteger(Number(duration)) && Number(duration) >= 1 && Number(duration) <= 240;
  const validReminder = !reminder.trim() || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(reminder.trim());

  function save() {
    if (!title.trim() || !validDuration || !validReminder) {
      setError("Vérifiez le nom, une durée de 1 à 240 minutes et l’horaire au format HH:MM.");
      return;
    }
    setBusy(true);
    onSave({
      id: initial.id ?? newId(),
      title: title.trim(),
      kind,
      durationMinutes: Number(duration),
      daysOfWeek: [...new Set(days)].sort((a, b) => a - b),
      ...(reminder.trim() ? { reminderTime: reminder.trim() } : {}),
      active: initial.active ?? true,
      createdAt: initial.createdAt ?? now,
      updatedAt: now,
    });
  }

  return (
    <Sheet
      title={initial.id ? "Modifier une pratique" : "Ajouter à ma Vision"}
      subtitle="Les jours et horaires restent vides jusqu’à ce que vous les choisissiez."
      onClose={onClose}
    >
      <View style={{ gap: 14 }}>
        <Field
          label="Nom de la pratique"
          value={title}
          onChangeText={setTitle}
          placeholder="Ex. temps de prière du matin"
          maxLength={120}
          required
        />
        <View style={{ gap: 8 }}>
          <Text style={[s.small, { color: colors.text, fontWeight: "700" }]}>Type</Text>
          <View style={[s.row, { flexWrap: "wrap", gap: 7 }]}>
            {(Object.keys(visionKindLabels) as VisionRoutineKind[]).map((item) => (
              <Button
                key={item}
                small
                selected={kind === item}
                onPress={() => setKind(item)}
                style={{
                  backgroundColor: kind === item ? colors.green : colors.raised,
                  borderColor: kind === item ? colors.accentDark : colors.line,
                }}
              >
                {visionKindLabels[item]}
              </Button>
            ))}
          </View>
        </View>
        <Field
          label="Durée prévue (minutes)"
          value={duration}
          onChangeText={setDuration}
          keyboardType="number-pad"
          maxLength={3}
          hint="De 1 à 240 minutes. Le Focus pourra démarrer ce bloc avec un minuteur adapté."
        />
        <View style={{ gap: 8 }}>
          <Text style={[s.small, { color: colors.text, fontWeight: "700" }]}>Jours choisis</Text>
          <View style={[s.row, { flexWrap: "wrap", gap: 7 }]}>
            {visionWeekdays.map((day) => {
              const selected = days.includes(day.value);
              return (
                <Button
                  key={day.value}
                  small
                  selected={selected}
                  accessibilityLabel={`${selected ? "Retirer" : "Choisir"} ${day.label}`}
                  onPress={() =>
                    setDays((current) =>
                      selected
                        ? current.filter((value) => value !== day.value)
                        : [...current, day.value].sort((a, b) => a - b),
                    )
                  }
                  style={{
                    backgroundColor: selected ? colors.green : colors.raised,
                    borderColor: selected ? colors.accentDark : colors.line,
                  }}
                >
                  {day.label}
                </Button>
              );
            })}
          </View>
          {!days.length && (
            <Text style={s.small}>Aucune récurrence : la pratique reste à la demande.</Text>
          )}
        </View>
        <Field
          label="Heure de rappel (facultatif)"
          value={reminder}
          onChangeText={setReminder}
          placeholder="06:30"
          maxLength={5}
          keyboardType="numbers-and-punctuation"
          hint="Un rappel local récurrent sera programmé seulement si vous choisissez au moins un jour et autorisez Alineo sur cet appareil."
        />
        <ErrorNotice error={error} />
        <Button
          primary
          busy={busy}
          disabled={!title.trim() || !validDuration || !validReminder}
          onPress={save}
        >
          Enregistrer ma pratique
        </Button>
      </View>
    </Sheet>
  );
}

function RoutineCard({
  routine,
  complete,
  busy,
  onToggleComplete,
  onEdit,
  onToggleActive,
  onDelete,
  onStart,
  onSelect,
}: {
  routine: VisionRoutine;
  complete: boolean;
  busy: boolean;
  onToggleComplete: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
  onStart: () => void;
  onSelect?: () => void;
}) {
  return (
    <Card style={{ padding: 16, gap: 12, opacity: routine.active ? 1 : 0.72 }}>
      <View style={[s.row, { alignItems: "flex-start", gap: 11 }]}>
        <View style={[s.iconBox, { width: 40, height: 40, backgroundColor: colors.green }]}>
          {routine.kind === "prayer" ? (
            <Heart size={18} color={colors.accentDark} />
          ) : routine.kind === "scripture" || routine.kind === "spiritual-reading" ? (
            <BookOpen size={18} color={colors.accentDark} />
          ) : routine.kind === "silence" ? (
            <Moon size={18} color={colors.accentDark} />
          ) : routine.kind === "meditation" ? (
            <Wind size={18} color={colors.accentDark} />
          ) : (
            <Sparkles size={18} color={colors.accentDark} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Heading level={3} style={[s.heading, { fontSize: 16 }]}>
            {routine.title}
          </Heading>
          <Text style={s.small}>
            {visionKindLabels[routine.kind]} · {formatDuration(routine.durationMinutes)}
          </Text>
          <View style={[s.row, { flexWrap: "wrap", gap: 6 }]}>
            <Chip tint={colors.green}>{routineDays(routine)}</Chip>
            <Chip>{formatReminder(routine.reminderTime)}</Chip>
            {!routine.active && <Chip>En pause</Chip>}
          </View>
        </View>
      </View>
      <View style={[s.row, { gap: 7, flexWrap: "wrap" }]}>
        {onSelect && (
          <Button small onPress={onSelect}>
            Détails
          </Button>
        )}
        <Button
          primary={!complete}
          selected={complete}
          icon={complete ? CheckCircle2 : Check}
          disabled={!routine.active || busy}
          onPress={onToggleComplete}
        >
          {complete ? "Pratique accomplie · annuler" : "Marquer accomplie"}
        </Button>
        <Button small icon={Timer} disabled={!routine.active || busy} onPress={onStart}>
          Démarrer le Focus
        </Button>
        <Button small icon={Pencil} disabled={busy} onPress={onEdit}>
          Modifier
        </Button>
        <Button small disabled={busy} onPress={onToggleActive}>
          {routine.active ? "Mettre en pause" : "Réactiver"}
        </Button>
        <Button small danger icon={Trash2} disabled={busy} onPress={onDelete}>
          Supprimer
        </Button>
      </View>
    </Card>
  );
}

export function VisionScreen() {
  const { api, navigate, notify } = useWorkspace();
  const layout = useLayout();
  const compact = layout.isPhone;
  const desktop = layout.hasContextPanel;
  const sideBySide = desktop && layout.width >= 1280;
  const { register } = useContextPanel();
  const [vision, setVision] = useState<VisionWorkspace | null>(null);
  const visionRef = useRef<VisionWorkspace | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingSave = useRef<VisionWorkspace | null>(null);
  const revision = useRef(0);
  const notificationSyncNeeded = useRef(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [editor, setEditor] = useState<Partial<VisionRoutine> | null>(null);
  const [selectedRoutineId, setSelectedRoutineId] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState<VisionRoutine | null>(null);
  const [timerError, setTimerError] = useState("");
  const [notificationSync, setNotificationSync] = useState<VisionNotificationSyncResult | null>(
    null,
  );
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [notificationError, setNotificationError] = useState("");

  const refreshNotificationState = useCallback(async (routines: VisionRoutine[]) => {
    setNotificationBusy(true);
    setNotificationError("");
    try {
      setNotificationSync(await synchronizeVisionNotifications(routines));
    } catch (error) {
      setNotificationError(
        error instanceof Error ? error.message : "Impossible de synchroniser les rappels locaux.",
      );
    } finally {
      setNotificationBusy(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const loaded = await api.request<VisionWorkspace>("/api/vision");
      visionRef.current = loaded;
      setVision(loaded);
      void refreshNotificationState(loaded.routines);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, [api, refreshNotificationState]);

  useEffect(() => {
    void load();
    const clock = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(clock);
  }, [load]);

  const persist = useCallback(
    (snapshot: VisionWorkspace, message?: string) => {
      const nextRevision = ++revision.current;
      const routinesChanged = visionRef.current?.routines !== snapshot.routines;
      if (routinesChanged) notificationSyncNeeded.current = true;
      pendingSave.current = snapshot;
      visionRef.current = snapshot;
      setVision(snapshot);
      setSaving(true);
      setSaveError("");
      saveQueue.current = saveQueue.current
        .catch(() => undefined)
        .then(async () => {
          try {
            const saved = await api.request<VisionWorkspace>("/api/vision", snapshot, "PUT");
            if (nextRevision === revision.current) {
              visionRef.current = saved;
              pendingSave.current = null;
              setVision(saved);
              setSaving(false);
              if (message) notify(message);
              if (notificationSyncNeeded.current) {
                notificationSyncNeeded.current = false;
                void refreshNotificationState(saved.routines);
              }
            }
          } catch (error) {
            if (nextRevision === revision.current) {
              setSaveError(error instanceof Error ? error.message : String(error));
              setSaving(false);
            }
          }
        });
    },
    [api, notify, refreshNotificationState],
  );

  const today = useMemo(() => (vision ? daySummary(vision, now) : null), [vision, now]);
  const week = useMemo(() => (vision ? weekSummary(vision, now) : []), [vision, now]);
  const routines = vision?.routines ?? [];
  const weekDates = new Set(week.map((day) => day.date));
  const completionsThisWeek =
    vision?.completions.filter((completion) => weekDates.has(completion.completedOn)).length ?? 0;
  const activeCount = routines.filter((routine) => routine.active).length;
  const remindersConfigured = routines.some(
    (routine) => routine.active && routine.reminderTime && routine.daysOfWeek.length > 0,
  );
  const selectedRoutine = routines.find((routine) => routine.id === selectedRoutineId);
  useEffect(() => {
    if (!desktop) return;
    const complete = selectedRoutine
      ? Boolean(
          vision && completionForDay(vision.completions, selectedRoutine.id, localDayStamp(now)),
        )
      : false;
    const content = selectedRoutine ? (
      <View style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <Text style={s.label}>{visionKindLabels[selectedRoutine.kind]}</Text>
          <Text style={s.heading}>{selectedRoutine.title}</Text>
        </View>
        <Text style={s.muted}>{routineDays(selectedRoutine)}</Text>
        <View style={[s.row, { gap: 7, flexWrap: "wrap" }]}>
          <Chip tint={selectedRoutine.active ? colors.green : colors.disabled}>
            {selectedRoutine.active ? "Active" : "En pause"}
          </Chip>
          <Chip>{formatDuration(selectedRoutine.durationMinutes)}</Chip>
          <Chip>{formatReminder(selectedRoutine.reminderTime)}</Chip>
          <Chip tint={complete ? colors.green : undefined}>
            {complete ? "Accomplie aujourd’hui" : "Pas encore validée aujourd’hui"}
          </Chip>
        </View>
        <Button onPress={() => setEditor(selectedRoutine)}>Modifier cette pratique</Button>
      </View>
    ) : (
      <Text style={s.muted}>Sélectionnez une pratique pour consulter ses détails ici.</Text>
    );
    return register(
      selectedRoutine ? `vision-routine:${selectedRoutine.id}` : "vision-details",
      selectedRoutine ? `Pratique · ${selectedRoutine.title}` : "Vision · Détails",
      content,
    );
  }, [desktop, now, register, selectedRoutine, vision]);

  function toggleComplete(routine: VisionRoutine) {
    const current = visionRef.current;
    if (!current) return;
    persist(
      toggleVisionCompletion(current, routine, now),
      "Votre suivi de pratique est enregistré.",
    );
  }

  function saveRoutine(routine: VisionRoutine) {
    const current = visionRef.current;
    if (!current) return;
    const exists = current.routines.some((item) => item.id === routine.id);
    const next = {
      ...current,
      routines: exists
        ? current.routines.map((item) => (item.id === routine.id ? routine : item))
        : [...current.routines, routine],
      updatedAt: new Date().toISOString(),
    };
    setEditor(null);
    persist(next, exists ? "Votre pratique est mise à jour." : "Votre pratique est ajoutée.");
  }

  function toggleActive(routine: VisionRoutine) {
    const current = visionRef.current;
    if (!current) return;
    persist(
      {
        ...current,
        routines: current.routines.map((item) =>
          item.id === routine.id
            ? { ...item, active: !item.active, updatedAt: new Date().toISOString() }
            : item,
        ),
        updatedAt: new Date().toISOString(),
      },
      routine.active ? "La pratique est en pause." : "La pratique est réactivée.",
    );
  }

  function deleteRoutine(routine: VisionRoutine) {
    const current = visionRef.current;
    if (!current) return;
    persist(
      {
        ...current,
        routines: current.routines.filter((item) => item.id !== routine.id),
        updatedAt: new Date().toISOString(),
      },
      "La pratique est supprimée. Les confirmations passées restent dans votre historique.",
    );
    setConfirmDelete(null);
  }

  async function startRoutine(routine: VisionRoutine) {
    setTimerError("");
    try {
      const current = normalizeFocusTimerState(
        (await loadFocusTimerState()) ?? createFocusTimerState(),
      );
      if (current.isRunning) {
        setTimerError(
          "Un minuteur Focus est déjà en cours. Terminez-le ou mettez-le en pause avant de lancer une autre pratique.",
        );
        return;
      }
      const ready = prepareFocusSession(
        current,
        routine.durationMinutes,
        breakFor(routine.durationMinutes),
        routine.title,
      );
      if (ready === current) {
        setTimerError("Ce bloc ne peut pas être préparé avec la durée choisie.");
        return;
      }
      await saveFocusTimerState(ready);
      notify(`${routine.title} · minuteur prêt pour ${formatDuration(routine.durationMinutes)}.`);
      navigate("focus");
    } catch (error) {
      setTimerError(
        error instanceof Error ? error.message : "Impossible de préparer le minuteur Focus.",
      );
    }
  }

  async function enableReminders() {
    const current = visionRef.current;
    if (!current) return;
    setNotificationBusy(true);
    setNotificationError("");
    try {
      const result = await requestVisionNotificationPermission(current.routines);
      setNotificationSync(result);
      if (result.permission === "granted") {
        notify("Les rappels locaux de vos pratiques sont activés sur cet appareil.");
      } else {
        setNotificationError(
          "L’autorisation n’a pas été accordée. Vous pouvez la modifier dans les réglages de l’appareil.",
        );
      }
    } catch (error) {
      setNotificationError(
        error instanceof Error ? error.message : "Impossible d’activer les rappels locaux.",
      );
    } finally {
      setNotificationBusy(false);
    }
  }

  async function openNotificationSettings() {
    try {
      await Linking.openSettings();
    } catch (error) {
      setNotificationError(
        error instanceof Error
          ? error.message
          : "Ouvrez les réglages de l’appareil pour autoriser les notifications.",
      );
    }
  }

  function retrySave() {
    if (pendingSave.current) {
      persist(pendingSave.current, "Votre Vision est enregistrée.");
    } else {
      void load();
    }
  }

  function discardPendingChangesAndReload() {
    pendingSave.current = null;
    notificationSyncNeeded.current = false;
    void load();
  }

  return (
    <View style={{ gap: compact ? 16 : 22 }}>
      <Card
        style={{
          padding: compact ? 19 : 26,
          gap: 13,
          borderRadius: 24,
          backgroundColor: colors.green,
        }}
      >
        <View style={[s.row, { gap: 8 }]}>
          <Sparkles size={17} color={colors.accentDark} />
          <Text style={[s.label, { color: colors.accentDark }]}>MA VISION · MES PRATIQUES</Text>
        </View>
        <Heading level={2} style={[s.title, { fontSize: compact ? 26 : 31 }]}>
          Garder de la place pour l’essentiel.
        </Heading>
        <Text style={[s.muted, { maxWidth: 660 }]}>
          Choisissez vos temps de prière, de lecture, de méditation et de silence. Alineo vous aide
          à les planifier et à les suivre sans inventer vos habitudes ni mesurer votre foi.
        </Text>
        <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
          <Chip tint={colors.card}>
            {activeCount} pratique{activeCount === 1 ? "" : "s"} active
            {activeCount === 1 ? "" : "s"}
          </Chip>
          <Chip tint={colors.card}>
            {completionsThisWeek} accomplie{completionsThisWeek === 1 ? "" : "s"} cette semaine
          </Chip>
          {today && today.routines.length > 0 && (
            <Chip tint={colors.card}>
              {today.completed.length}/{today.routines.length} aujourd’hui
            </Chip>
          )}
        </View>
      </Card>

      <ErrorNotice error={loadError || saveError || timerError} />
      {saving && (
        <Text accessibilityLiveRegion="polite" style={s.small}>
          Enregistrement de votre Vision…
        </Text>
      )}
      {!!saveError && (
        <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
          <Button small primary disabled={saving} onPress={retrySave}>
            Réessayer l’enregistrement
          </Button>
          <Button small disabled={saving} onPress={discardPendingChangesAndReload}>
            Abandonner les modifications et recharger
          </Button>
        </View>
      )}

      {loading ? (
        <LoadingNotice label="Chargement de votre Vision…" />
      ) : !vision ? (
        <Card>
          <Empty
            icon={Sparkles}
            title="Votre espace Vision n’est pas chargé"
            detail="Réessayez lorsque votre connexion sera disponible. Aucun suivi n’a été modifié."
          >
            <Button primary onPress={() => void load()}>
              Réessayer
            </Button>
          </Empty>
        </Card>
      ) : (
        <>
          <View
            style={{
              flexDirection: sideBySide ? "row" : "column",
              gap: sideBySide ? 16 : compact ? 16 : 22,
              alignItems: "flex-start",
            }}
          >
            <Card style={{ gap: 12, minWidth: 0, flex: sideBySide ? 1 : undefined }}>
              <View style={[s.between, { gap: 12, flexWrap: "wrap" }]}>
                <View style={{ gap: 4 }}>
                  <SectionHeading title="Aujourd’hui" />
                  <Text style={s.muted}>
                    {now.toLocaleDateString("fr-FR", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}
                  </Text>
                </View>
                {today?.progress !== null && today?.progress !== undefined && (
                  <Chip tint={colors.green}>
                    {today.completed.length} / {today.routines.length} choisie
                    {today.routines.length === 1 ? "" : "s"}
                  </Chip>
                )}
              </View>
              {today?.routines.length ? (
                <View style={{ gap: 8 }}>
                  {today.routines.map((routine) => {
                    const complete = today.completed.some((item) => item.id === routine.id);
                    return (
                      <Pressable
                        key={routine.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${complete ? "Annuler" : "Marquer accomplie"} : ${routine.title}`}
                        accessibilityState={{ selected: complete }}
                        onPress={() => toggleComplete(routine)}
                        style={({ pressed }) => [
                          s.row,
                          {
                            minHeight: 52,
                            padding: 10,
                            gap: 10,
                            borderRadius: 14,
                            backgroundColor: complete ? colors.green : colors.raised,
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <View
                          style={[
                            s.iconBox,
                            { width: 30, height: 30, backgroundColor: colors.card },
                          ]}
                        >
                          {complete ? (
                            <Check size={16} color={colors.accentDark} />
                          ) : (
                            <AlarmClock size={16} color={colors.muted} />
                          )}
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={[s.text, { fontWeight: "600" }]}>{routine.title}</Text>
                          <Text style={s.small}>
                            {formatDuration(routine.durationMinutes)} ·{" "}
                            {formatReminder(routine.reminderTime)}
                          </Text>
                        </View>
                        <Text
                          style={[s.small, { color: complete ? colors.accentDark : colors.muted }]}
                        >
                          {complete ? "Accomplie" : "À votre rythme"}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Empty
                  icon={Heart}
                  title="Aucun temps n’est planifié aujourd’hui"
                  detail="Ajoutez une pratique et choisissez vous-même les jours où vous souhaitez la retrouver."
                >
                  <Button
                    small
                    primary
                    icon={Plus}
                    onPress={() => setEditor({ kind: "prayer", durationMinutes: 25 })}
                  >
                    Ajouter un temps de prière
                  </Button>
                </Empty>
              )}
            </Card>

            <Card style={{ gap: 12, minWidth: 0, flex: sideBySide ? 1 : undefined }}>
              <SectionHeading title="Cette semaine" />
              <View style={[s.row, { gap: 7, flexWrap: "wrap" }]}>
                {week.map((day) => (
                  <View
                    key={day.date}
                    accessibilityLabel={`${day.label} ${day.scheduled ? `${day.completed} sur ${day.scheduled} pratiques choisies accomplies` : "aucune pratique planifiée"}`}
                    style={{
                      flex: 1,
                      minWidth: 58,
                      alignItems: "center",
                      gap: 5,
                      padding: 9,
                      borderRadius: 14,
                      backgroundColor: day.isToday ? colors.green : colors.raised,
                      borderWidth: day.isToday ? 1 : 0,
                      borderColor: colors.accentDark,
                    }}
                  >
                    <Text style={s.small}>{day.short}</Text>
                    <Text style={[s.text, { fontWeight: "700" }]}>
                      {day.scheduled ? `${day.completed}/${day.scheduled}` : "—"}
                    </Text>
                    <Text style={s.small}>{day.date.slice(-2)}</Text>
                  </View>
                ))}
              </View>
              <Text style={s.small}>
                Le suivi reflète uniquement les validations que vous avez enregistrées. Pas de
                série, score de foi ni rappel système activé.
              </Text>
            </Card>
          </View>

          <View
            style={{
              flexDirection: sideBySide ? "row" : "column",
              gap: sideBySide ? 16 : compact ? 16 : 22,
              alignItems: "flex-start",
            }}
          >
            <View style={{ gap: 12, minWidth: 0, flex: sideBySide ? 1 : undefined }}>
              <View style={[s.between, { gap: 10, flexWrap: "wrap" }]}>
                <View style={{ gap: 3 }}>
                  <Heading level={2} style={[s.heading, { fontSize: 20 }]}>
                    Mes pratiques
                  </Heading>
                  <Text style={s.muted}>
                    Des routines choisies par vous, modifiables ou supprimables.
                  </Text>
                </View>
                <Button
                  primary
                  icon={Plus}
                  onPress={() => setEditor({ kind: "custom", durationMinutes: 25 })}
                >
                  Ajouter une pratique
                </Button>
              </View>
              {routines.length ? (
                routines
                  .slice()
                  .sort(
                    (a, b) =>
                      Number(b.active) - Number(a.active) || a.title.localeCompare(b.title, "fr"),
                  )
                  .map((routine) => (
                    <RoutineCard
                      key={routine.id}
                      routine={routine}
                      complete={Boolean(
                        vision &&
                          completionForDay(vision.completions, routine.id, localDayStamp(now)),
                      )}
                      busy={saving}
                      onToggleComplete={() => toggleComplete(routine)}
                      onEdit={() => setEditor(routine)}
                      onToggleActive={() => toggleActive(routine)}
                      onDelete={() => setConfirmDelete(routine)}
                      onStart={() => void startRoutine(routine)}
                      onSelect={desktop ? () => setSelectedRoutineId(routine.id) : undefined}
                    />
                  ))
              ) : (
                <Card style={{ gap: 12 }}>
                  <Empty
                    icon={Sparkles}
                    title="Votre Vision commence par vos choix"
                    detail="Ces modèles sont de simples points de départ. Rien ne sera ajouté tant que vous ne l’aurez pas sélectionné puis enregistré."
                  />
                </Card>
              )}
            </View>

            <View style={{ gap: 12, minWidth: 0, flex: sideBySide ? 1 : undefined }}>
              <SectionHeading title="Points de départ facultatifs" />
              <View style={[s.row, { flexWrap: "wrap", gap: 10 }]}>
                {templates.map((template) => (
                  <Pressable
                    key={template.title}
                    accessibilityRole="button"
                    accessibilityLabel={`Personnaliser le modèle ${template.title}, ${template.durationMinutes} minutes`}
                    onPress={() =>
                      setEditor({
                        title: template.title,
                        kind: template.kind,
                        durationMinutes: template.durationMinutes,
                        daysOfWeek: [],
                        active: true,
                      })
                    }
                    style={({ pressed }) => ({
                      flex: 1,
                      minWidth: compact ? 150 : 210,
                      opacity: pressed ? 0.8 : 1,
                    })}
                  >
                    <Card style={{ flex: 1, gap: 9, minHeight: 130 }}>
                      <View style={[s.row, { gap: 8 }]}>
                        <template.icon size={17} color={colors.accentDark} />
                        <Chip tint={colors.green}>{formatDuration(template.durationMinutes)}</Chip>
                      </View>
                      <Text style={[s.text, { fontWeight: "700" }]}>{template.title}</Text>
                      <Text style={s.small}>{template.detail}</Text>
                    </Card>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>

          <Card style={{ gap: 10, backgroundColor: colors.raised }}>
            <View style={[s.row, { gap: 8 }]}>
              <AlarmClock size={18} color={colors.accentDark} />
              <Text style={[s.text, { fontWeight: "700" }]}>Horaires et rappels locaux</Text>
            </View>
            <Text style={s.muted}>
              Un rappel récurrent est créé sur cet appareil seulement pour une pratique active avec
              au moins un jour, une heure et votre autorisation. Il est planifié par le système
              iOS/Android; l’économie d’énergie et les réglages de l’appareil peuvent en modifier la
              présentation. Ce n’est pas une notification push.
            </Text>
            {notificationBusy && (
              <Text accessibilityLiveRegion="polite" style={s.small}>
                Vérification ou synchronisation des rappels…
              </Text>
            )}
            {notificationSync?.supported === false && (
              <Text style={s.small}>
                Les notifications locales ne sont pas disponibles dans la version Web. Vos heures
                restent visibles dans Alineo.
              </Text>
            )}
            {notificationSync?.supported && notificationSync.permission === "granted" && (
              <View style={{ gap: 6 }}>
                {notificationSync.total === 0 ? (
                  <Text style={s.small}>
                    Aucun rappel n’est planifié. Choisissez une heure et au moins un jour sur une
                    pratique active.
                  </Text>
                ) : (
                  <Text style={s.small}>
                    {notificationSync.scheduled} / {notificationSync.total} rappel
                    {notificationSync.total === 1 ? "" : "s"} récurrent
                    {notificationSync.total === 1 ? "" : "s"} programmé
                    {notificationSync.scheduled === 1 ? "" : "s"} sur cet appareil.
                  </Text>
                )}
                {notificationSync.deferred > 0 && (
                  <Text style={s.small}>
                    {notificationSync.deferred} rappel{notificationSync.deferred === 1 ? "" : "s"}{" "}
                    non programmé{notificationSync.deferred === 1 ? "" : "s"} : limite de
                    notifications locales atteinte. Les prochains rappels sont prioritaires.
                  </Text>
                )}
                {notificationSync.failed > 0 && (
                  <Text style={s.small}>
                    {notificationSync.failed} rappel{notificationSync.failed === 1 ? "" : "s"} n’a
                    pas pu être programmé{notificationSync.failed === 1 ? "" : "s"} par le système.
                    Vérifiez ses réglages puis réessayez.
                  </Text>
                )}
              </View>
            )}
            {notificationSync?.supported && notificationSync.permission !== "granted" && (
              <View style={{ gap: 9 }}>
                <Text style={s.small}>
                  {remindersConfigured
                    ? "Les rappels sont prêts, mais Alineo n’a pas l’autorisation de les afficher."
                    : "Ajoutez une heure et au moins un jour à une pratique active pour préparer un rappel. Alineo ne demande pas l’autorisation avant ce choix."}
                </Text>
                {remindersConfigured &&
                  (notificationSync.permission === "denied" ? (
                    <Button small onPress={() => void openNotificationSettings()}>
                      Ouvrir les réglages de l’appareil
                    </Button>
                  ) : (
                    <Button
                      small
                      primary
                      busy={notificationBusy}
                      onPress={() => void enableReminders()}
                    >
                      Autoriser les rappels sur cet appareil
                    </Button>
                  ))}
              </View>
            )}
            {!!notificationError && <ErrorNotice error={notificationError} />}
          </Card>
        </>
      )}

      {editor && (
        <RoutineEditor initial={editor} onClose={() => setEditor(null)} onSave={saveRoutine} />
      )}
      {confirmDelete && (
        <Sheet
          title="Supprimer cette pratique ?"
          subtitle="Les confirmations passées restent comme historique; elles ne seront pas attribuées à une nouvelle pratique."
          onClose={() => setConfirmDelete(null)}
        >
          <View style={{ gap: 14 }}>
            <Text style={s.text}>{confirmDelete.title}</Text>
            <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
              <Button
                danger
                icon={Trash2}
                disabled={saving}
                onPress={() => deleteRoutine(confirmDelete)}
              >
                Supprimer
              </Button>
              <Button disabled={saving} onPress={() => setConfirmDelete(null)}>
                Garder
              </Button>
            </View>
          </View>
        </Sheet>
      )}
    </View>
  );
}
