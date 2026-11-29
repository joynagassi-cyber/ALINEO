import { Move, Pause, Play, X } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";
import { colors, layoutTokens } from "./design-tokens";
import { useFocusTimer } from "./focus-session";
import { formatTimerValue, getPomodoroRemainingMs, getStopwatchElapsedMs } from "./focus-timer";

export function FocusWidgetDock({
  desktop,
  safeBottomInset,
  visible,
  chatActive,
  toastVisible,
  onOpenFocus,
}: {
  desktop: boolean;
  safeBottomInset: number;
  visible: boolean;
  chatActive: boolean;
  toastVisible: boolean;
  onOpenFocus: () => void;
}) {
  const { focus, now, hydrated, widgetDetached, popupWidgetOpen, toggleTimer, reattachWidget } =
    useFocusTimer();
  if (!visible || !widgetDetached || popupWidgetOpen) return null;

  const timerValue =
    focus.mode === "pomodoro"
      ? getPomodoroRemainingMs(focus, now)
      : getStopwatchElapsedMs(focus, now);
  const started = focus.mode === "pomodoro" ? focus.phaseStartedAt !== null : timerValue > 0;
  const toggleLabel = focus.isRunning ? "Pause" : started ? "Reprendre" : "Démarrer";
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: desktop
          ? (chatActive ? 112 : 24) + (toastVisible ? 60 : 0) + layoutTokens.desktopOrbSize + 16
          : chatActive
            ? safeBottomInset + layoutTokens.mobileNavBottom + layoutTokens.mobileNavHeight + 12
            : safeBottomInset +
              98 +
              (toastVisible ? 60 : 0) +
              layoutTokens.mobileOrbSize +
              layoutTokens.mobileOrbGap +
              16,
        alignItems: "flex-end",
        paddingHorizontal: 14,
        zIndex: 80,
      }}
    >
      <View
        accessibilityLabel="Widget Focus détaché"
        style={{
          width: desktop ? 310 : "100%",
          maxWidth: 340,
          gap: 9,
          padding: 13,
          borderRadius: 18,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.raised,
          shadowColor: "#000000",
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.22,
          shadowRadius: 18,
          elevation: 10,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Revenir au mode Focus"
            onPress={onOpenFocus}
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 48,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Move size={16} color={colors.accentDark} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text
                style={{
                  color: colors.accentDark,
                  fontSize: 12,
                  fontWeight: "700",
                  letterSpacing: 1,
                }}
              >
                FOCUS · WIDGET
              </Text>
              <Text
                numberOfLines={1}
                style={{ color: colors.text, fontSize: 13, fontWeight: "600" }}
              >
                {focus.taskName.trim() || "Un moment pour l’essentiel"}
              </Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Rattacher le widget Focus"
            onPress={reattachWidget}
            style={{
              width: 48,
              height: 48,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 20,
              backgroundColor: colors.card,
            }}
          >
            <X size={17} color={colors.muted} />
          </Pressable>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <Text
            accessibilityRole="timer"
            style={{
              color: colors.text,
              fontSize: 25,
              fontVariant: ["tabular-nums"],
              fontWeight: "600",
              letterSpacing: -0.7,
            }}
          >
            {formatTimerValue(timerValue)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={focus.isRunning ? "Mettre Focus en pause" : `${toggleLabel} Focus`}
            onPress={toggleTimer}
            disabled={!hydrated}
            style={{
              minHeight: 48,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
              paddingHorizontal: 14,
              borderRadius: 12,
              backgroundColor: colors.accent,
            }}
          >
            {focus.isRunning ? (
              <Pause size={16} color={colors.text} />
            ) : (
              <Play size={16} color={colors.text} />
            )}
            <Text style={{ color: colors.text, fontSize: 12, fontWeight: "700" }}>
              {toggleLabel}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
