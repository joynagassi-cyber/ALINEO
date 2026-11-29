import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, Platform } from "react-native";
import { loadFocusTimerState, saveFocusTimerState } from "./focus-storage";
import {
  advanceExpiredPomodoro,
  createFocusTimerState,
  type FocusTimerState,
  normalizeFocusTimerState,
  pauseFocusTimer,
  startFocusTimer,
} from "./focus-timer";
import { openFocusWidgetWindow, renderFocusWidgetWindow } from "./focus-widget-window";

interface FocusTimerContextValue {
  focus: FocusTimerState;
  setFocus: Dispatch<SetStateAction<FocusTimerState>>;
  now: number;
  hydrated: boolean;
  notice: string;
  setNotice: Dispatch<SetStateAction<string>>;
  storageWarning: string;
  widgetDetached: boolean;
  popupWidgetOpen: boolean;
  toggleTimer: () => void;
  detachWidget: () => void;
  reattachWidget: () => void;
}

const FocusTimerContext = createContext<FocusTimerContextValue | null>(null);

export function FocusTimerProvider({ children }: { children: ReactNode }) {
  const [focus, setFocus] = useState<FocusTimerState>(createFocusTimerState);
  const [now, setNow] = useState(() => Date.now());
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [widgetDetached, setWidgetDetached] = useState(false);
  const [popupWidgetOpen, setPopupWidgetOpen] = useState(false);
  const popupRef = useRef<Window | null>(null);

  useEffect(() => {
    let active = true;
    void loadFocusTimerState().then((stored) => {
      if (!active) return;
      const restored = normalizeFocusTimerState(stored ?? createFocusTimerState());
      const currentTime = Date.now();
      const advanced = advanceExpiredPomodoro(restored, currentTime);
      if (advanced !== restored) {
        setNotice(
          restored.phase === "focus"
            ? "Session terminée. Une pause est prête quand vous le souhaitez."
            : "La pause est terminée. Votre prochain cycle est prêt.",
        );
      }
      setFocus(advanced);
      setNow(currentTime);
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void saveFocusTimerState(focus).catch(() =>
      setStorageWarning(
        "La session fonctionne, mais n’a pas pu être enregistrée sur cet appareil.",
      ),
    );
  }, [focus, hydrated]);

  useEffect(() => {
    if (!hydrated || !focus.isRunning) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [focus.isRunning, hydrated]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setNow(Date.now());
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (
      !hydrated ||
      focus.mode !== "pomodoro" ||
      !focus.isRunning ||
      focus.deadlineAt === null ||
      now < focus.deadlineAt
    ) {
      return;
    }
    setNotice(
      focus.phase === "focus"
        ? "Session terminée. Une pause est prête quand vous le souhaitez."
        : "La pause est terminée. Votre prochain cycle est prêt.",
    );
    setFocus((current) =>
      current.deadlineAt === focus.deadlineAt ? advanceExpiredPomodoro(current, now) : current,
    );
  }, [focus.deadlineAt, focus.isRunning, focus.mode, focus.phase, hydrated, now]);

  const toggleTimer = useCallback(() => {
    setNotice("");
    setFocus((current) =>
      current.isRunning
        ? pauseFocusTimer(current, Date.now())
        : startFocusTimer(current, Date.now()),
    );
  }, []);

  const reattachWidget = useCallback(() => {
    const popup = popupRef.current;
    if (popup && !popup.closed) popup.close();
    popupRef.current = null;
    setPopupWidgetOpen(false);
    setWidgetDetached(false);
  }, []);

  const detachWidget = useCallback(() => {
    if (widgetDetached) return;
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const existing = popupRef.current;
      if (existing && !existing.closed) {
        existing.focus();
        setPopupWidgetOpen(true);
        setWidgetDetached(true);
        return;
      }
      const popup = openFocusWidgetWindow({
        toggleTimer,
        closeWidget: reattachWidget,
      });
      if (popup) {
        popupRef.current = popup;
        popup.setInterval(() => {
          void loadFocusTimerState().then((stored) => {
            if (stored && !popup.closed) renderFocusWidgetWindow(popup, stored, Date.now());
          });
        }, 1000);
        setPopupWidgetOpen(true);
        setWidgetDetached(true);
        return;
      }
      setNotice(
        "La fenêtre séparée a été bloquée. Le minuteur reste disponible en widget flottant.",
      );
    }
    setPopupWidgetOpen(false);
    setWidgetDetached(true);
  }, [reattachWidget, toggleTimer, widgetDetached]);

  useEffect(() => {
    if (!popupWidgetOpen) return;
    const interval = setInterval(() => {
      if (popupRef.current && !popupRef.current.closed) return;
      popupRef.current = null;
      setPopupWidgetOpen(false);
      setWidgetDetached(false);
    }, 500);
    return () => clearInterval(interval);
  }, [popupWidgetOpen]);

  useEffect(() => {
    const popup = popupRef.current;
    if (!popup || popup.closed) return;
    renderFocusWidgetWindow(popup, focus, now);
  }, [focus, now, popupWidgetOpen]);

  const value = useMemo(
    () => ({
      focus,
      setFocus,
      now,
      hydrated,
      notice,
      setNotice,
      storageWarning,
      widgetDetached,
      popupWidgetOpen,
      toggleTimer,
      detachWidget,
      reattachWidget,
    }),
    [
      focus,
      now,
      hydrated,
      notice,
      storageWarning,
      widgetDetached,
      popupWidgetOpen,
      toggleTimer,
      detachWidget,
      reattachWidget,
    ],
  );

  return <FocusTimerContext.Provider value={value}>{children}</FocusTimerContext.Provider>;
}

export function useFocusTimer() {
  const context = useContext(FocusTimerContext);
  if (!context) throw new Error("Le minuteur Focus n’est pas disponible.");
  return context;
}
