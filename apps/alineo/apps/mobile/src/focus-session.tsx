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
import type { FocusWorkspace } from "../../../packages/domain/src/focus";
import {
  discardLegacyFocusTimerState,
  hasLegacyFocusTimerState,
  importLegacyFocusTimerState,
  loadFocusTimerState,
  saveFocusTimerState,
} from "./focus-storage";
import {
  focusSyncFingerprint,
  mergeRemoteFocusWorkspace,
  mergeStoredFocusState,
  sessionFallbackScope,
  toFocusWorkspacePayload,
} from "./focus-sync";
import {
  advanceExpiredPomodoro,
  createFocusTimerState,
  type FocusTimerState,
  normalizeFocusTimerState,
  pauseFocusTimer,
  startFocusTimer,
} from "./focus-timer";
import { openFocusWidgetWindow, renderFocusWidgetWindow } from "./focus-widget-window";
import { useWorkspace } from "./workspace";

interface FocusTimerContextValue {
  focus: FocusTimerState;
  setFocus: Dispatch<SetStateAction<FocusTimerState>>;
  now: number;
  hydrated: boolean;
  notice: string;
  setNotice: Dispatch<SetStateAction<string>>;
  storageWarning: string;
  hasLegacyData: boolean;
  importLegacyData: () => Promise<void>;
  dismissLegacyData: () => Promise<void>;
  widgetDetached: boolean;
  popupWidgetOpen: boolean;
  toggleTimer: () => void;
  detachWidget: () => void;
  reattachWidget: () => void;
}

const FocusTimerContext = createContext<FocusTimerContextValue | null>(null);

export function FocusTimerProvider({
  children,
  sessionToken = "",
}: {
  children: ReactNode;
  sessionToken?: string;
}) {
  const { api, workspace } = useWorkspace();
  const [ownerScope, setOwnerScope] = useState<string>(() =>
    workspace.mode === "sample" ? "sample" : sessionFallbackScope(sessionToken),
  );
  const [focus, setFocusState] = useState<FocusTimerState>(createFocusTimerState);
  const focusRef = useRef<FocusTimerState>(focus);
  focusRef.current = focus;
  const [now, setNow] = useState(() => Date.now());
  const [hydrated, setHydrated] = useState(false);
  const [remoteLoaded, setRemoteLoaded] = useState(false);
  const [syncRetryTick, setSyncRetryTick] = useState(0);
  const [notice, setNotice] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [hasLegacyData, setHasLegacyData] = useState(false);
  const [widgetDetached, setWidgetDetached] = useState(false);
  const [popupWidgetOpen, setPopupWidgetOpen] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const lastSyncedFingerprintRef = useRef<string>("");
  const localDirtyRef = useRef(false);
  const syncPendingRef = useRef(false);
  const retryAttemptsRef = useRef(0);
  const putRetryAttemptsRef = useRef(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    void hasLegacyFocusTimerState().then((exists) => {
      if (active) setHasLegacyData(exists);
    });
    return () => {
      active = false;
    };
  }, []);

  const importLegacyData = useCallback(async () => {
    const imported = await importLegacyFocusTimerState(ownerScope);
    if (imported) {
      localDirtyRef.current = true;
      setFocusState((current) => mergeStoredFocusState(current, imported));
      setNotice("Historique local précédent importé dans cet espace.");
    }
    setHasLegacyData(false);
  }, [ownerScope]);

  const dismissLegacyData = useCallback(async () => {
    await discardLegacyFocusTimerState();
    setHasLegacyData(false);
  }, []);

  const setFocus = useCallback<Dispatch<SetStateAction<FocusTimerState>>>((updater) => {
    localDirtyRef.current = true;
    setFocusState(updater);
  }, []);

  useEffect(() => {
    let active = true;
    setHydrated(false);
    void loadFocusTimerState(ownerScope).then((stored) => {
      if (!active) return;
      if (stored) {
        const restored = normalizeFocusTimerState(stored);
        const currentTime = Date.now();
        const advanced = advanceExpiredPomodoro(restored, currentTime);
        if (advanced !== restored) {
          setNotice(
            restored.phase === "focus"
              ? "Session terminée. Une pause est prête quand vous le souhaitez."
              : "La pause est terminée. Votre prochain cycle est prêt.",
          );
        }
        setFocusState((current) =>
          localDirtyRef.current ? mergeStoredFocusState(current, advanced) : advanced,
        );
        setNow(currentTime);
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [ownerScope]);

  useEffect(() => {
    let active = true;
    let backoffTimer: ReturnType<typeof setTimeout> | undefined;
    void api
      .request<FocusWorkspace>("/api/focus")
      .then((remote) => {
        if (!active) return;
        retryAttemptsRef.current = 0;
        const resolvedScope =
          workspace.mode === "sample"
            ? "sample"
            : remote.ownerKey
              ? `owner-${remote.ownerKey}`
              : ownerScope;
        if (resolvedScope !== ownerScope) {
          setOwnerScope(resolvedScope);
        }
        lastSyncedFingerprintRef.current = focusSyncFingerprint(remote);
        setFocusState((current) =>
          mergeRemoteFocusWorkspace(current, remote, { hasLocalEdits: localDirtyRef.current }),
        );
        setRemoteLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        syncPendingRef.current = true;
        retryAttemptsRef.current = Math.min(retryAttemptsRef.current + 1, 5);
        const delayMs = Math.min(30_000, 2_000 * 2 ** (retryAttemptsRef.current - 1));
        backoffTimer = setTimeout(() => {
          if (active) setSyncRetryTick((tick) => tick + 1);
        }, delayMs);
      });
    return () => {
      active = false;
      if (backoffTimer) clearTimeout(backoffTimer);
    };
  }, [api, workspace.mode, syncRetryTick, ownerScope]);

  useEffect(() => {
    if (!hydrated) return;
    void saveFocusTimerState(focus, ownerScope).catch(() =>
      setStorageWarning(
        "La session fonctionne, mais n’a pas pu être enregistrée sur cet appareil.",
      ),
    );
  }, [focus, hydrated, ownerScope]);

  const syncedPayload = useMemo(() => toFocusWorkspacePayload(focus), [focus]);
  const syncedFingerprint = useMemo(() => focusSyncFingerprint(syncedPayload), [syncedPayload]);

  useEffect(() => {
    if (!hydrated || !remoteLoaded) return;
    if (syncedFingerprint === lastSyncedFingerprintRef.current && !syncPendingRef.current) return;
    syncPendingRef.current = true;
    let active = true;
    let putBackoffTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      saveQueueRef.current = saveQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          try {
            const saved = await api.request<FocusWorkspace>("/api/focus", syncedPayload, "PUT");
            if (!active) return;
            lastSyncedFingerprintRef.current = focusSyncFingerprint(saved);
            syncPendingRef.current = false;
            putRetryAttemptsRef.current = 0;
            setStorageWarning("");
            setFocusState((current) =>
              mergeRemoteFocusWorkspace(current, saved, { hasLocalEdits: true }),
            );
          } catch {
            if (!active) return;
            syncPendingRef.current = true;
            putRetryAttemptsRef.current = Math.min(putRetryAttemptsRef.current + 1, 5);
            setStorageWarning("Synchronisation Focus en attente : nouvelle tentative automatique…");
            const delayMs = Math.min(30_000, 2_000 * 2 ** (putRetryAttemptsRef.current - 1));
            putBackoffTimer = setTimeout(() => {
              if (active) setSyncRetryTick((tick) => tick + 1);
            }, delayMs);
          }
        });
    }, 800);
    return () => {
      active = false;
      clearTimeout(timer);
      if (putBackoffTimer) clearTimeout(putBackoffTimer);
    };
  }, [api, hydrated, remoteLoaded, syncedFingerprint, syncedPayload, syncRetryTick]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && syncPendingRef.current) {
        setSyncRetryTick((tick) => tick + 1);
      }
    });
    const onOnline = () => {
      if (syncPendingRef.current) setSyncRetryTick((tick) => tick + 1);
    };
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.addEventListener("online", onOnline);
    }
    return () => {
      subscription.remove();
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.removeEventListener("online", onOnline);
      }
    };
  }, []);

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
        renderFocusWidgetWindow(popup, focusRef.current, Date.now());
        popup.setInterval(() => {
          if (!popup.closed) renderFocusWidgetWindow(popup, focusRef.current, Date.now());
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
      hasLegacyData,
      importLegacyData,
      dismissLegacyData,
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
      hasLegacyData,
      importLegacyData,
      dismissLegacyData,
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
