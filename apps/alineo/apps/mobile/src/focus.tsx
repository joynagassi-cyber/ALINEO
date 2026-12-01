import {
  Check,
  Clock3,
  Flag,
  Maximize2,
  Minimize2,
  Move,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Trophy,
} from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { ImageBackground, Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, G } from "react-native-svg";
import { focusTokens } from "./design-tokens";
import { useFocusTimer } from "./focus-session";
import type { FocusBackgroundId, FocusMode, FocusTimerState } from "./focus-timer";
import {
  completePomodoroPhase,
  FOCUS_BACKGROUND_IDS,
  finishStopwatch,
  formatSessionDuration,
  formatTimerValue,
  getPomodoroRemainingMs,
  getStopwatchElapsedMs,
  getTodayFocusStats,
  phaseDurationMs,
  recordStopwatchLap,
  resetFocusTimer,
  setFocusBackground,
  setFocusTaskName,
  setPomodoroPreset,
  switchFocusMode,
} from "./focus-timer";
import { useLayout } from "./layout";
import { Button, Card, Chip, colors, Empty, Field, SectionHeading, s } from "./ui";

const backgrounds: Record<FocusBackgroundId, { label: string; image: number }> = {
  canopy: { label: "Canopée", image: require("../assets/focus/focus-canopy.jpg") },
  tide: { label: "Marée", image: require("../assets/focus/focus-tide.jpg") },
  dusk: { label: "Crépuscule", image: require("../assets/focus/focus-dusk.jpg") },
};
const pomodoroPresets = [
  { focus: 25, rest: 5, label: "25 / 5" },
  { focus: 45, rest: 10, label: "45 / 10" },
  { focus: 50, rest: 10, label: "50 / 10" },
  { focus: 60, rest: 10, label: "1 h / 10" },
  { focus: 90, rest: 15, label: "1 h 30 / 15" },
  { focus: 120, rest: 20, label: "2 h / 20" },
];

function phaseTitle(phase: FocusTimerState["phase"]) {
  if (phase === "short-break") return "Petite pause";
  if (phase === "long-break") return "Pause longue";
  return "Concentration";
}

function sessionDate(value: string) {
  return new Date(value).toLocaleString("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function FocusRing({
  value,
  label,
  caption,
  compact,
  size: requestedSize,
}: {
  value: number;
  label: string;
  caption: string;
  compact: boolean;
  size?: number;
}) {
  const size = requestedSize ?? (compact ? 200 : 248);
  const center = size / 2;
  const radius = size / 2 - 12;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.max(0, Math.min(1, value));
  return (
    <View
      accessible
      accessibilityRole="timer"
      accessibilityLabel={`${caption} : ${label}`}
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={focusTokens.ringTrack}
          strokeWidth={5}
        />
        <G rotation={-90} originX={center} originY={center}>
          <Circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={focusTokens.accent}
            strokeWidth={6}
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={circumference * (1 - progress)}
          />
        </G>
      </Svg>
      <View
        pointerEvents="none"
        style={{ position: "absolute", alignItems: "center", justifyContent: "center", gap: 5 }}
      >
        <Text
          style={{
            color: focusTokens.text,
            fontSize: size < 220 ? 38 : size < 280 ? 48 : 58,
            lineHeight: size < 220 ? 46 : size < 280 ? 58 : 68,
            letterSpacing: -2.1,
            fontVariant: ["tabular-nums"],
            fontWeight: "600",
          }}
        >
          {label}
        </Text>
        <Text
          style={{
            color: focusTokens.textMuted,
            fontSize: 12,
            lineHeight: 16,
            fontWeight: "700",
            letterSpacing: size < 220 ? 0.4 : 1.1,
            textTransform: "uppercase",
          }}
        >
          {caption}
        </Text>
      </View>
    </View>
  );
}

function BackgroundChoice({
  id,
  selected,
  onPress,
}: {
  id: FocusBackgroundId;
  selected: boolean;
  onPress: () => void;
}) {
  const background = backgrounds[id];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Choisir le fond ${background.label}`}
      accessibilityHint="Modifie l’ambiance visuelle du minuteur."
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        flexGrow: 1,
        flexBasis: 80,
        minWidth: 80,
        maxWidth: 220,
        height: 78,
        borderRadius: 15,
        borderWidth: selected ? 3 : 1,
        borderColor: selected ? colors.accentDark : colors.line,
        overflow: "hidden",
      }}
    >
      <ImageBackground
        source={background.image}
        resizeMode="cover"
        style={{ flex: 1, justifyContent: "flex-end", padding: 5 }}
        imageStyle={{ opacity: 0.84 }}
      >
        <View style={{ backgroundColor: "rgba(8, 11, 15, 0.74)", borderRadius: 6, padding: 4 }}>
          <Text
            numberOfLines={1}
            style={{ color: "#FFFFFF", fontSize: 12, lineHeight: 16, fontWeight: "700" }}
          >
            {background.label}
          </Text>
        </View>
      </ImageBackground>
    </Pressable>
  );
}

function FocusFullscreenModal({
  visible,
  onClose,
  focus,
  hydrated,
  compact,
  timerProgress,
  timerValue,
  timerCaption,
  started,
  notice,
  onToggle,
  onReset,
  onFinish,
}: {
  visible: boolean;
  onClose: () => void;
  focus: FocusTimerState;
  hydrated: boolean;
  compact: boolean;
  timerProgress: number;
  timerValue: number;
  timerCaption: string;
  started: boolean;
  notice: string;
  onToggle: () => void;
  onReset: () => void;
  onFinish: () => void;
}) {
  const { width, height } = useLayout();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const isPomodoro = focus.mode === "pomodoro";
  const compactHeight = compact && height <= 360;
  const ringSize = compactHeight
    ? 140
    : Math.max(
        176,
        Math.min(compact ? 296 : 360, width - 36, Math.max(176, (height - 320) * 0.65)),
      );

  useEffect(() => {
    if (!visible || Platform.OS !== "web" || typeof document === "undefined") return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusDialog = () => {
      const closeButton = document.getElementById("alineo-focus-fullscreen-close");
      closeButton?.focus();
    };
    const frame = window.requestAnimationFrame(focusDialog);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = document.getElementById("alineo-focus-fullscreen-dialog");
      const focusable = dialog?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      const items = Array.from(focusable ?? []).filter(
        (element) => !element.hasAttribute("aria-hidden") && element.offsetParent !== null,
      );
      if (!items.length) {
        event.preventDefault();
        dialog?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      window.requestAnimationFrame(() => {
        const anotherDialogIsOpen = Array.from(
          document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'),
        ).some((dialog) => dialog.id !== "alineo-focus-fullscreen-dialog");
        if (anotherDialogIsOpen) return;
        const target = previousFocus?.isConnected
          ? previousFocus
          : document.getElementById("alineo-focus-fullscreen-trigger");
        target?.focus();
      });
    };
  }, [visible]);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView
        edges={["top", "right", "bottom", "left"]}
        style={{ flex: 1, backgroundColor: focusTokens.canvas }}
      >
        <ImageBackground
          source={backgrounds[focus.backgroundId].image}
          resizeMode="cover"
          style={{ flex: 1, width: "100%" }}
        >
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ flexGrow: 1 }}
            keyboardShouldPersistTaps="handled"
          >
            <View
              nativeID="alineo-focus-fullscreen-dialog"
              role="dialog"
              aria-modal={true}
              aria-label="Session Focus plein écran"
              accessibilityViewIsModal
              accessibilityLabel="Session Focus plein écran"
              onAccessibilityEscape={onClose}
              tabIndex={-1}
              style={{
                flexGrow: 1,
                alignItems: "center",
                justifyContent: "space-between",
                gap: compactHeight ? 6 : 18,
                paddingHorizontal: compact ? 18 : 36,
                paddingVertical: compactHeight ? 4 : compact ? 14 : 24,
                backgroundColor: focusTokens.overlay,
              }}
            >
              <View style={[s.between, { width: "100%", maxWidth: 900, minHeight: 48, gap: 12 }]}>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <Text
                    style={{
                      color: focusTokens.accent,
                      fontSize: 12,
                      fontWeight: "700",
                      letterSpacing: 1.1,
                    }}
                  >
                    ALINEO · FOCUS
                  </Text>
                  <Text
                    numberOfLines={compact ? 2 : 1}
                    style={{ color: focusTokens.text, fontSize: 15, fontWeight: "600" }}
                  >
                    {focus.taskName.trim() || "Un moment pour l’essentiel"}
                  </Text>
                </View>
                <Pressable
                  nativeID="alineo-focus-fullscreen-close"
                  accessibilityRole="button"
                  accessibilityLabel="Quitter le plein écran"
                  onPress={onClose}
                  style={{
                    width: 48,
                    height: 48,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 22,
                    borderWidth: 1,
                    borderColor: focusTokens.controlBorder,
                    backgroundColor: focusTokens.controlSurface,
                  }}
                >
                  <Minimize2 size={18} color={focusTokens.text} />
                </Pressable>
              </View>

              <View
                style={{
                  alignItems: "center",
                  justifyContent: "center",
                  gap: compactHeight ? 6 : compact ? 14 : 22,
                }}
              >
                <FocusRing
                  value={timerProgress}
                  label={formatTimerValue(timerValue)}
                  caption={timerCaption}
                  compact={compact}
                  size={ringSize}
                />
                {isPomodoro && (
                  <Text style={{ color: focusTokens.textMuted, fontSize: 13, textAlign: "center" }}>
                    {focus.phase === "focus"
                      ? `${focus.focusMinutes} min de concentration · ${focus.shortBreakMinutes} min de pause`
                      : focus.phase === "short-break"
                        ? "Détendez-vous avant le prochain cycle"
                        : "Une pause plus longue après quatre cycles"}
                  </Text>
                )}
                <View style={[s.row, { justifyContent: "center", flexWrap: "wrap", gap: 9 }]}>
                  <Button
                    primary
                    icon={focus.isRunning ? Pause : Play}
                    onPress={onToggle}
                    disabled={!hydrated}
                    style={{ minWidth: 148, justifyContent: "center" }}
                  >
                    {focus.isRunning ? "Mettre en pause" : started ? "Reprendre" : "Démarrer"}
                  </Button>
                  <Button
                    icon={RotateCcw}
                    onPress={onReset}
                    disabled={!hydrated}
                    style={{ justifyContent: "center" }}
                  >
                    Réinitialiser
                  </Button>
                  {((isPomodoro && started) || (!isPomodoro && timerValue > 0)) && (
                    <Button
                      icon={Check}
                      onPress={onFinish}
                      disabled={!hydrated}
                      style={{ justifyContent: "center" }}
                    >
                      {isPomodoro ? "Terminer la phase" : "Enregistrer"}
                    </Button>
                  )}
                </View>
                {!hydrated && (
                  <Text style={{ color: focusTokens.textMuted, fontSize: 12 }}>
                    Récupération de votre minuteur…
                  </Text>
                )}
              </View>

              <Text
                accessibilityLiveRegion="polite"
                style={{
                  width: "100%",
                  maxWidth: 900,
                  minHeight: 20,
                  color: focusTokens.textMuted,
                  fontSize: 12,
                }}
              >
                {notice}
              </Text>
            </View>
          </ScrollView>
        </ImageBackground>
      </SafeAreaView>
    </Modal>
  );
}

export function FocusScreen() {
  const layout = useLayout();
  const compact = layout.isPhone;
  const desktop = layout.hasContextPanel;
  const sideBySide = desktop && layout.width >= 1280;
  const [fullScreen, setFullScreen] = useState(false);
  const {
    focus,
    setFocus,
    now,
    hydrated,
    notice,
    setNotice,
    storageWarning,
    hasLegacyData,
    importLegacyData,
    dismissLegacyData,
    widgetDetached,
    popupWidgetOpen,
    toggleTimer,
    detachWidget,
    reattachWidget,
  } = useFocusTimer();

  const remainingMs = getPomodoroRemainingMs(focus, now);
  const elapsedMs = getStopwatchElapsedMs(focus, now);
  const phaseLength = phaseDurationMs(focus);
  const timerProgress =
    focus.mode === "pomodoro"
      ? phaseLength > 0
        ? (phaseLength - remainingMs) / phaseLength
        : 0
      : (elapsedMs % (25 * 60_000)) / (25 * 60_000);
  const timerValue = focus.mode === "pomodoro" ? remainingMs : elapsedMs;
  const todayStats = useMemo(() => getTodayFocusStats(focus.history, now), [focus.history, now]);
  const isPomodoro = focus.mode === "pomodoro";
  const timerCaption = isPomodoro
    ? `${phaseTitle(focus.phase)} · cycle ${Math.max(1, (focus.completedPomodoros % 4) + 1)}/4`
    : focus.isRunning
      ? "Chronomètre en cours"
      : elapsedMs > 0
        ? "Chronomètre en pause"
        : "Prêt à démarrer";
  const started = isPomodoro ? focus.phaseStartedAt !== null : elapsedMs > 0;

  function selectMode(mode: FocusMode) {
    setNotice("");
    setFocus((current) => switchFocusMode(current, mode, Date.now()));
  }

  function resetTimer() {
    setNotice("");
    setFocus((current) => resetFocusTimer(current));
  }

  function finishTimer() {
    setFocus((current) =>
      current.mode === "pomodoro"
        ? completePomodoroPhase(current, Date.now())
        : finishStopwatch(current, Date.now()),
    );
    setNotice(
      isPomodoro
        ? focus.phase === "focus"
          ? "Session enregistrée. Votre pause est prête."
          : "Pause terminée. Votre prochain cycle est prêt."
        : elapsedMs >= 1_000
          ? "Session au chronomètre ajoutée à votre suivi."
          : "Le chronomètre a été réinitialisé.",
    );
  }

  function saveLap() {
    setFocus((current) => recordStopwatchLap(current, Date.now()));
    setNotice("Tour enregistré.");
  }

  function choosePreset(focusMinutes: number, shortBreakMinutes: number) {
    setFocus((current) => setPomodoroPreset(current, focusMinutes, shortBreakMinutes));
  }

  return (
    <>
      <View style={{ gap: compact ? 14 : 22 }}>
        <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
          <Button
            small
            primary={isPomodoro}
            selected={isPomodoro}
            onPress={() => selectMode("pomodoro")}
            icon={Timer}
          >
            Pomodoro
          </Button>
          <Button
            small
            primary={!isPomodoro}
            selected={!isPomodoro}
            onPress={() => selectMode("stopwatch")}
            icon={Clock3}
          >
            Chronomètre
          </Button>
        </View>

        <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
          <Button
            nativeID="alineo-focus-fullscreen-trigger"
            small
            icon={Maximize2}
            onPress={() => setFullScreen(true)}
          >
            Plein écran
          </Button>
          <Button
            small
            icon={widgetDetached ? Minimize2 : Move}
            onPress={widgetDetached ? reattachWidget : detachWidget}
            disabled={!hydrated}
          >
            {widgetDetached ? "Rattacher le widget" : "Détacher le widget"}
          </Button>
          {widgetDetached && popupWidgetOpen && (
            <Text style={s.small}>Ouvert dans une fenêtre séparée.</Text>
          )}
        </View>

        <View
          style={{
            flexDirection: sideBySide ? "row" : "column",
            alignItems: "flex-start",
            gap: sideBySide ? 18 : compact ? 14 : 22,
          }}
        >
          <View style={[{ minWidth: 0 }, sideBySide ? { flex: 1 } : { width: "100%" }]}>
            <ImageBackground
              source={backgrounds[focus.backgroundId].image}
              resizeMode="cover"
              imageStyle={{ borderRadius: 26 }}
              style={{ width: "100%", alignSelf: "stretch", borderRadius: 26, overflow: "hidden" }}
            >
              <View
                style={{
                  width: "100%",
                  minHeight: compact ? 365 : 440,
                  paddingHorizontal: compact ? 14 : 18,
                  paddingVertical: compact ? 14 : 22,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: compact ? 9 : 15,
                  backgroundColor: focusTokens.cardOverlay,
                }}
              >
                <View style={[s.between, { width: "100%", gap: 10 }]}>
                  <View style={{ gap: 3, flex: 1 }}>
                    <Text
                      style={{
                        color: focusTokens.textMuted,
                        fontSize: 12,
                        lineHeight: 16,
                        fontWeight: "700",
                        letterSpacing: 1.2,
                      }}
                    >
                      {isPomodoro ? "POMODORO" : "CHRONOMÈTRE"}
                    </Text>
                    <Text
                      numberOfLines={compact ? 2 : 1}
                      style={{ color: focusTokens.text, fontSize: 16, fontWeight: "600" }}
                    >
                      {focus.taskName.trim() || "Un moment pour l’essentiel"}
                    </Text>
                  </View>
                  <Chip>{focus.isRunning ? "En cours" : started ? "En pause" : "Prêt"}</Chip>
                </View>

                <FocusRing
                  value={timerProgress}
                  label={formatTimerValue(timerValue)}
                  caption={timerCaption}
                  compact={compact}
                />

                {isPomodoro && (
                  <Text style={{ color: focusTokens.textMuted, fontSize: 12, textAlign: "center" }}>
                    {focus.phase === "focus"
                      ? `${focus.focusMinutes} min de concentration · ${focus.shortBreakMinutes} min de pause`
                      : focus.phase === "short-break"
                        ? "Détendez-vous avant le prochain cycle"
                        : "Une pause plus longue après quatre cycles"}
                  </Text>
                )}

                <View style={[s.row, { justifyContent: "center", flexWrap: "wrap", gap: 9 }]}>
                  <Button
                    primary
                    icon={focus.isRunning ? Pause : Play}
                    onPress={toggleTimer}
                    disabled={!hydrated}
                    style={{ minWidth: 148, justifyContent: "center" }}
                  >
                    {focus.isRunning ? "Mettre en pause" : started ? "Reprendre" : "Démarrer"}
                  </Button>
                  {!isPomodoro && focus.isRunning && (
                    <Button icon={Flag} onPress={saveLap} style={{ justifyContent: "center" }}>
                      Tour
                    </Button>
                  )}
                  <Button
                    icon={RotateCcw}
                    onPress={resetTimer}
                    disabled={!hydrated}
                    style={{ justifyContent: "center" }}
                  >
                    Réinitialiser
                  </Button>
                  {((isPomodoro && started) || (!isPomodoro && elapsedMs > 0)) && (
                    <Button
                      icon={Check}
                      onPress={finishTimer}
                      disabled={!hydrated}
                      style={{ justifyContent: "center" }}
                    >
                      {isPomodoro ? "Terminer la phase" : "Enregistrer"}
                    </Button>
                  )}
                </View>

                {!hydrated && (
                  <Text style={{ color: focusTokens.textMuted, fontSize: 12 }}>
                    Récupération de votre minuteur…
                  </Text>
                )}
              </View>
            </ImageBackground>
          </View>
          <View
            style={{
              minWidth: 0,
              gap: compact ? 14 : 22,
              flex: sideBySide ? 0.9 : undefined,
              width: sideBySide ? undefined : "100%",
            }}
          >
            <Card style={{ gap: 12 }}>
              <SectionHeading title="Ambiance" />
              <Text style={s.small}>
                {FOCUS_BACKGROUND_IDS.length} fonds abstraits, adaptés au cadrage mobile et
                ordinateur. Le choix s’applique au minuteur et au plein écran.
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 9 }}>
                {FOCUS_BACKGROUND_IDS.map((id) => (
                  <BackgroundChoice
                    key={id}
                    id={id}
                    selected={focus.backgroundId === id}
                    onPress={() => setFocus((current) => setFocusBackground(current, id))}
                  />
                ))}
              </View>
            </Card>

            <Field
              label="Votre intention pour cette session"
              value={focus.taskName}
              onChangeText={(value) => setFocus((current) => setFocusTaskName(current, value))}
              placeholder="Ex. préparer le dossier de présentation"
              maxLength={160}
            />

            {isPomodoro && (
              <Card style={{ gap: 12 }}>
                <SectionHeading title="Choisir un cycle" />
                <Text style={s.small}>
                  Concentration / pause courte. Les durées d’une heure et de deux heures sont des
                  blocs continus; une pause longue reste proposée après quatre cycles terminés.
                </Text>
                <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
                  {pomodoroPresets.map((preset) => {
                    const selected =
                      focus.focusMinutes === preset.focus &&
                      focus.shortBreakMinutes === preset.rest;
                    return (
                      <Button
                        key={preset.label}
                        small
                        primary={selected}
                        selected={selected}
                        disabled={focus.isRunning}
                        accessibilityLabel={`${preset.focus} minutes de concentration, pause de ${preset.rest} minutes`}
                        onPress={() => choosePreset(preset.focus, preset.rest)}
                      >
                        {preset.label}
                      </Button>
                    );
                  })}
                </View>
              </Card>
            )}

            <View style={{ gap: 12 }}>
              <SectionHeading title="Votre suivi aujourd’hui" />
              <View style={[s.row, { flexWrap: "wrap", gap: 12 }]}>
                <Card style={{ flex: 1, minWidth: 140, gap: 6 }}>
                  <View style={[s.row, { gap: 8 }]}>
                    <Clock3 size={16} color={colors.accentDark} />
                    <Text style={s.small}>TEMPS CONCENTRÉ</Text>
                  </View>
                  <Text style={[s.title, { fontSize: 25 }]}>
                    {formatSessionDuration(todayStats.seconds)}
                  </Text>
                </Card>
                <Card style={{ flex: 1, minWidth: 140, gap: 6 }}>
                  <View style={[s.row, { gap: 8 }]}>
                    <Trophy size={16} color={colors.accentDark} />
                    <Text style={s.small}>SESSIONS TERMINÉES</Text>
                  </View>
                  <Text style={[s.title, { fontSize: 25 }]}>{todayStats.sessions}</Text>
                </Card>
              </View>
            </View>

            <Card style={{ gap: 10 }}>
              <SectionHeading title="Historique des sessions" />
              {focus.mode === "stopwatch" && focus.laps.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Text style={[s.small, { color: colors.text, fontWeight: "600" }]}>
                    Tours récents
                  </Text>
                  {[...focus.laps]
                    .reverse()
                    .slice(0, 4)
                    .map((lap, index) => (
                      <View key={lap.id} style={[s.between, { paddingVertical: 5 }]}>
                        <Text style={s.muted}>Tour {focus.laps.length - index}</Text>
                        <Text style={[s.text, { fontVariant: ["tabular-nums"] }]}>
                          {formatTimerValue(lap.elapsedMs)}
                        </Text>
                      </View>
                    ))}
                </View>
              )}
              {focus.history.length ? (
                [...focus.history]
                  .reverse()
                  .slice(0, 8)
                  .map((session) => (
                    <View
                      key={session.id}
                      style={[
                        s.row,
                        {
                          gap: 11,
                          minHeight: 58,
                          borderTopWidth: 1,
                          borderTopColor: colors.line,
                        },
                      ]}
                    >
                      <View
                        style={{
                          width: 34,
                          height: 34,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 12,
                          backgroundColor: session.mode === "pomodoro" ? colors.green : colors.sky,
                        }}
                      >
                        {session.mode === "pomodoro" ? (
                          <Check size={17} color={colors.accentDark} />
                        ) : (
                          <Clock3 size={17} color={colors.accentDark} />
                        )}
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                        <Text numberOfLines={1} style={[s.text, { fontWeight: "600" }]}>
                          {session.label}
                        </Text>
                        <Text style={s.small}>
                          {session.mode === "pomodoro" ? "Pomodoro" : "Chronomètre"} ·{" "}
                          {sessionDate(session.startedAt)}
                        </Text>
                      </View>
                      <Chip>{formatSessionDuration(session.durationSeconds)}</Chip>
                    </View>
                  ))
              ) : (
                <Empty
                  icon={Timer}
                  title="Votre première session vous attend"
                  detail="Une fois votre première session terminée, elle apparaîtra ici avec sa durée."
                />
              )}
            </Card>

            {!!notice && (
              <View
                accessibilityLiveRegion="polite"
                style={{
                  padding: 13,
                  borderRadius: 14,
                  backgroundColor: colors.green,
                }}
              >
                <Text style={[s.text, { fontSize: 13 }]}>{notice}</Text>
              </View>
            )}
            {!!storageWarning && (
              <Text style={[s.small, { color: colors.danger }]}>{storageWarning}</Text>
            )}
            {hasLegacyData && (
              <View
                style={{
                  borderRadius: 14,
                  padding: 12,
                  gap: 8,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.line,
                }}
              >
                <Text style={[s.small, { color: colors.text }]}>
                  Un historique Focus local antérieur a été détecté sur cet appareil.
                </Text>
                <View style={[s.row, { gap: 8 }]}>
                  <Button small primary onPress={() => void importLegacyData()}>
                    Importer dans cet espace
                  </Button>
                  <Button small onPress={() => void dismissLegacyData()}>
                    Ignorer
                  </Button>
                </View>
              </View>
            )}
          </View>
        </View>
      </View>
      <FocusFullscreenModal
        visible={fullScreen}
        onClose={() => setFullScreen(false)}
        focus={focus}
        hydrated={hydrated}
        compact={compact}
        timerProgress={timerProgress}
        timerValue={timerValue}
        timerCaption={timerCaption}
        started={started}
        notice={notice}
        onToggle={toggleTimer}
        onReset={resetTimer}
        onFinish={finishTimer}
      />
    </>
  );
}
