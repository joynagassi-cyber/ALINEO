import { focusTokens } from "./design-tokens";
import {
  type FocusTimerState,
  formatTimerValue,
  getPomodoroRemainingMs,
  getStopwatchElapsedMs,
  phaseDurationMs,
} from "./focus-timer";

export interface FocusWidgetWindowActions {
  toggleTimer: () => void;
  closeWidget: () => void;
}

/** Opens a tiny same-origin window so Focus can stay visible beside the workspace. */
export function openFocusWidgetWindow(actions: FocusWidgetWindowActions): Window | null {
  if (typeof window === "undefined") return null;
  const popup = window.open(
    "",
    "alineo-focus-widget",
    "popup=yes,width=360,height=300,resizable=yes",
  );
  if (!popup) return null;

  const document = popup.document;
  document.open();
  document.write(`<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Alineo · Focus</title>
    <style>
      :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: ${focusTokens.widgetCanvas}; color: ${focusTokens.widgetText}; }
      * { box-sizing: border-box; }
      body { margin: 0; min-width: 280px; min-height: 100vh; background: radial-gradient(ellipse at 90% 0%, ${focusTokens.widgetGlow} 0, transparent 48%), ${focusTokens.widgetCanvas}; }
      main { padding: 20px; }
      header, .timer-row, footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      footer { flex-wrap: wrap; }
      .brand { color: ${focusTokens.widgetAccent}; font-size: 12px; font-weight: 700; letter-spacing: 1.2px; text-transform: uppercase; }
      #close { width: 48px; height: 48px; flex: 0 0 48px; border: 1px solid ${focusTokens.widgetBorder}; border-radius: 50%; color: ${focusTokens.widgetText}; background: ${focusTokens.widgetSurface}; cursor: pointer; font-size: 19px; }
      #task { min-height: 20px; margin: 16px 0 0; overflow: hidden; color: ${focusTokens.widgetMuted}; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
      .timer-row { justify-content: flex-start; margin-top: 4px; }
      #timer { color: ${focusTokens.widgetText}; font-size: clamp(44px, 17vw, 58px); font-variant-numeric: tabular-nums; font-weight: 600; letter-spacing: -3px; line-height: 1.15; }
      #phase { margin-left: auto; color: ${focusTokens.widgetSubtle}; font-size: 12px; text-align: right; }
      .track { height: 5px; margin-top: 12px; overflow: hidden; border-radius: 9px; background: ${focusTokens.widgetTrack}; }
      #progress { width: 0; height: 100%; border-radius: inherit; background: linear-gradient(90deg, ${focusTokens.widgetProgressStart}, ${focusTokens.widgetProgressEnd}); transition: width .25s linear; }
      footer { margin-top: 18px; }
      button.action { min-height: 48px; padding: 0 16px; border: 0; border-radius: 11px; color: ${focusTokens.widgetAccentText}; background: ${focusTokens.widgetAccent}; cursor: pointer; font: inherit; font-size: 13px; font-weight: 700; }
      #hint { color: ${focusTokens.widgetSubtle}; font-size: 12px; }
      button:focus-visible { outline: 3px solid ${focusTokens.focusRing}; outline-offset: 2px; }
    </style>
  </head>
  <body>
    <main>
      <header><span class="brand">Alineo · Focus</span><button id="close" type="button" aria-label="Rattacher le widget">×</button></header>
      <p id="task">Un moment pour l’essentiel</p>
      <div class="timer-row"><strong id="timer" role="timer" aria-live="off">25:00</strong><span id="phase">Concentration</span></div>
      <div class="track" aria-hidden="true"><div id="progress"></div></div>
      <footer><button id="toggle" class="action" type="button">Démarrer</button><span id="hint">Synchronisé avec votre espace</span></footer>
    </main>
  </body>
</html>`);
  document.close();
  document.getElementById("toggle")?.addEventListener("click", actions.toggleTimer);
  document.getElementById("close")?.addEventListener("click", actions.closeWidget);
  popup.focus();
  return popup;
}

export function renderFocusWidgetWindow(popup: Window, state: FocusTimerState, now: number) {
  if (popup.closed) return;
  const document = popup.document;
  const isPomodoro = state.mode === "pomodoro";
  const elapsedMs = getStopwatchElapsedMs(state, now);
  const timerValue = isPomodoro ? getPomodoroRemainingMs(state, now) : elapsedMs;
  const totalMs = isPomodoro ? phaseDurationMs(state) : 25 * 60_000;
  const timerLabel = formatTimerValue(timerValue);
  const phaseLabel = isPomodoro
    ? state.phase === "short-break"
      ? "Petite pause"
      : state.phase === "long-break"
        ? "Pause longue"
        : "Concentration"
    : state.isRunning
      ? "Chronomètre en cours"
      : elapsedMs > 0
        ? "Chronomètre en pause"
        : "Chronomètre";
  const started = isPomodoro ? state.phaseStartedAt !== null : elapsedMs > 0;
  const timer = document.getElementById("timer");
  const task = document.getElementById("task");
  const phase = document.getElementById("phase");
  const toggle = document.getElementById("toggle");
  const progress = document.getElementById("progress");
  if (timer) timer.textContent = timerLabel;
  if (task) task.textContent = state.taskName.trim() || "Un moment pour l’essentiel";
  if (phase) phase.textContent = phaseLabel;
  if (toggle)
    toggle.textContent = state.isRunning ? "Mettre en pause" : started ? "Reprendre" : "Démarrer";
  if (progress) {
    const ratio = totalMs > 0 ? Math.min(1, Math.max(0, timerValue / totalMs)) : 0;
    (progress as HTMLElement).style.width = `${(isPomodoro ? 1 - ratio : ratio) * 100}%`;
  }
}
