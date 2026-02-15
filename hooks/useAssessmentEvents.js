"use client";

// ─────────────────────────────────────────────
// STEE — useAssessmentEvents (Module 2)
// ─────────────────────────────────────────────
// Captures all browser behavior events during
// an assessment and routes them through logEvent.
//
// Events covered:
//   - Tab visibility / focus changes
//   - Fullscreen enter / exit
//   - Copy / paste / cut attempts
//   - Context menu (right-click)
//   - Print attempt (Ctrl+P)
//   - DevTools open (heuristic)
//   - Timer lifecycle
// ─────────────────────────────────────────────

import { useEffect, useRef, useCallback } from "react";
import {
  logEvent,
  EVENT_TYPES,
  startFlushScheduler,
  stopFlushScheduler,
} from "../lib/eventLogger";

/**
 * @param {object} options
 * @param {string}   options.attemptId
 * @param {string}   [options.questionId]   - current question, update as needed
 * @param {number}   [options.timerSeconds] - total assessment time in seconds
 * @param {Function} [options.onTimerExpired]
 * @param {number}   [options.warningAt]    - seconds remaining to trigger WARNING (default 60)
 */
export function useAssessmentEvents({
  attemptId,
  questionId,
  timerSeconds,
  onTimerExpired,
  warningAt = 60,
}) {
  const timerRef = useRef(null);
  const remainingRef = useRef(timerSeconds || 0);
  const warningFiredRef = useRef(false);
  const devtoolsRef = useRef(false);

  // Shared meta builder
  const meta = useCallback(
    (extra = {}) => ({
      attemptId,
      questionId: questionId || null,
      ...extra,
    }),
    [attemptId, questionId],
  );

  // ─── Tab / Visibility ────────────────────
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        logEvent(
          EVENT_TYPES.TAB_HIDDEN,
          meta({ metadata: { visibilityState: "hidden" } }),
        );
      } else {
        logEvent(
          EVENT_TYPES.TAB_VISIBLE,
          meta({ metadata: { visibilityState: "visible" } }),
        );
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [meta]);

  // ─── Window Focus / Blur ─────────────────
  useEffect(() => {
    const onBlur = () => logEvent(EVENT_TYPES.WINDOW_BLUR, meta());
    const onFocus = () => logEvent(EVENT_TYPES.WINDOW_FOCUS, meta());

    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, [meta]);

  // ─── Fullscreen ───────────────────────────
  useEffect(() => {
    const onFullscreenChange = () => {
      const isFullscreen = !!document.fullscreenElement;
      logEvent(
        isFullscreen
          ? EVENT_TYPES.FULLSCREEN_ENTERED
          : EVENT_TYPES.FULLSCREEN_EXITED,
        meta({ metadata: { isFullscreen } }),
      );
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    // Firefox
    document.addEventListener("mozfullscreenchange", onFullscreenChange);
    // Safari
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("mozfullscreenchange", onFullscreenChange);
      document.removeEventListener(
        "webkitfullscreenchange",
        onFullscreenChange,
      );
    };
  }, [meta]);

  // ─── Copy / Paste / Cut ──────────────────
  useEffect(() => {
    const onCopy = (e) => {
      const selected = window.getSelection()?.toString().slice(0, 100) || "";
      logEvent(
        EVENT_TYPES.COPY_ATTEMPT,
        meta({
          metadata: { selectedText: selected, length: selected.length },
        }),
      );
      // Do NOT preventDefault — don't break legitimate UX, just log
    };

    const onPaste = () => logEvent(EVENT_TYPES.PASTE_ATTEMPT, meta());
    const onCut = () => logEvent(EVENT_TYPES.CUT_ATTEMPT, meta());

    document.addEventListener("copy", onCopy);
    document.addEventListener("paste", onPaste);
    document.addEventListener("cut", onCut);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("cut", onCut);
    };
  }, [meta]);

  // ─── Context Menu ────────────────────────
  useEffect(() => {
    const onContextMenu = (e) => {
      logEvent(
        EVENT_TYPES.CONTEXT_MENU_ATTEMPT,
        meta({
          metadata: { x: e.clientX, y: e.clientY },
        }),
      );
      // Do NOT preventDefault — breaks accessibility
    };

    document.addEventListener("contextmenu", onContextMenu);
    return () => document.removeEventListener("contextmenu", onContextMenu);
  }, [meta]);

  // ─── Print Attempt ───────────────────────
  useEffect(() => {
    const onBeforePrint = () => logEvent(EVENT_TYPES.PRINT_ATTEMPT, meta());
    window.addEventListener("beforeprint", onBeforePrint);

    // Keyboard shortcut fallback (Ctrl+P / Cmd+P)
    const onKeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "p") {
        logEvent(
          EVENT_TYPES.PRINT_ATTEMPT,
          meta({ metadata: { via: "keyboard" } }),
        );
        // Do NOT preventDefault — not our role to block, just audit
      }
    };
    document.addEventListener("keydown", onKeydown);

    return () => {
      window.removeEventListener("beforeprint", onBeforePrint);
      document.removeEventListener("keydown", onKeydown);
    };
  }, [meta]);

  // ─── DevTools Detection (heuristic) ──────
  // Uses window size delta — not 100% reliable, best-effort only
  useEffect(() => {
    const THRESHOLD = 160;

    const checkDevTools = () => {
      const widthDelta = window.outerWidth - window.innerWidth;
      const heightDelta = window.outerHeight - window.innerHeight;
      const isOpen = widthDelta > THRESHOLD || heightDelta > THRESHOLD;

      if (isOpen && !devtoolsRef.current) {
        devtoolsRef.current = true;
        logEvent(
          EVENT_TYPES.DEVTOOLS_OPEN,
          meta({
            metadata: { widthDelta, heightDelta, heuristic: true },
          }),
        );
      } else if (!isOpen) {
        devtoolsRef.current = false;
      }
    };

    const interval = setInterval(checkDevTools, 1000);
    return () => clearInterval(interval);
  }, [meta]);

  // ─── Timer ───────────────────────────────
  useEffect(() => {
    if (!timerSeconds || timerSeconds <= 0) return;

    remainingRef.current = timerSeconds;
    warningFiredRef.current = false;

    logEvent(
      EVENT_TYPES.TIMER_STARTED,
      meta({
        metadata: { totalSeconds: timerSeconds },
      }),
    );

    timerRef.current = setInterval(() => {
      remainingRef.current -= 1;

      // Warning threshold
      if (!warningFiredRef.current && remainingRef.current <= warningAt) {
        warningFiredRef.current = true;
        logEvent(
          EVENT_TYPES.TIMER_WARNING,
          meta({
            metadata: { remainingSeconds: remainingRef.current },
          }),
        );
      }

      // Expired
      if (remainingRef.current <= 0) {
        clearInterval(timerRef.current);
        logEvent(
          EVENT_TYPES.TIMER_EXPIRED,
          meta({
            metadata: { totalSeconds: timerSeconds },
          }),
        );
        onTimerExpired?.();
      }
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [timerSeconds, warningAt, onTimerExpired, meta]); // eslint-disable-line

  // ─── Flush scheduler lifecycle ───────────
  useEffect(() => {
    startFlushScheduler();
    return () => stopFlushScheduler();
  }, []);

  // ─── Return remaining time for UI ────────
  return {
    getRemainingSeconds: () => remainingRef.current,
  };
}
