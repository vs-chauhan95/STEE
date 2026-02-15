"use client";

// ─────────────────────────────────────────────
// STEE — Unified Event Logger (Module 2)
// ─────────────────────────────────────────────
// - localStorage-only persistence
// - Batch flush to backend API
// - Immutable logs post-submission
// - Event bus for cross-module communication
// ─────────────────────────────────────────────

const LS_KEY = "stee_event_log";
const LOCK_KEY = "stee_submitted";
const SYNC_KEY = "stee_last_sync_index";
const BATCH_SIZE = 20;
const FLUSH_INTERVAL_MS = 5000;
const API_URL = "https://assessment-dsv-backend.onrender.com/logs";

let eventQueue = [];
let isSubmitted = false;
let flushTimer = null;
let isFlushing = false;

// ─── Event Bus ────────────────────────────────
const listeners = {};

export const eventBus = {
  on(type, fn) {
    if (!listeners[type]) listeners[type] = [];
    listeners[type].push(fn);
  },
  off(type, fn) {
    if (!listeners[type]) return;
    listeners[type] = listeners[type].filter((l) => l !== fn);
  },
  emit(type, payload) {
    (listeners[type] || []).forEach((fn) => {
      try {
        fn(payload);
      } catch {
        /* listener errors must not break logging */
      }
    });
    // Wildcard listeners receive all events
    (listeners["*"] || []).forEach((fn) => {
      try {
        fn({ type, payload });
      } catch {}
    });
  },
};

// ─── localStorage Helpers ─────────────────────
function getStoredEvents() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setStoredEvents(events) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(events));
  } catch (e) {
    // Quota exceeded — try to make space
    try {
      const half = Math.floor(events.length / 2);
      localStorage.setItem(LS_KEY, JSON.stringify(events.slice(half)));
    } catch {
      // Still failing — keep in memory only
    }
  }
}

function getLastSyncIndex() {
  try {
    const val = localStorage.getItem(SYNC_KEY);
    return val ? parseInt(val, 10) : 0;
  } catch {
    return 0;
  }
}

function setLastSyncIndex(index) {
  try {
    localStorage.setItem(SYNC_KEY, String(index));
  } catch {}
}

// ─── Immutability Lock ────────────────────────
export function lockLogs() {
  isSubmitted = true;
  try {
    localStorage.setItem(LOCK_KEY, "true");
  } catch {}
  stopFlushScheduler();
}

export function isLocked() {
  if (isSubmitted) return true;
  try {
    return localStorage.getItem(LOCK_KEY) === "true";
  } catch {
    return false;
  }
}

// ─── Backend Flush ────────────────────────────
async function flushToBackend(events) {
  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ events }),
    });

    if (!res.ok) {
      throw new Error(`Backend responded with ${res.status}`);
    }

    const data = await res.json();

    if (process.env.NODE_ENV !== "production") {
      console.log(`[STEE] Flushed ${events.length} events to backend`, data);
    }

    return true;
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[STEE] Flush failed:", error.message);
    }
    return false;
  }
}

async function batchFlush() {
  if (isLocked() || isFlushing) return;

  const allEvents = getStoredEvents();
  const lastSynced = getLastSyncIndex();
  const unsynced = allEvents.slice(lastSynced);

  if (!unsynced.length) return;

  isFlushing = true;
  const batch = unsynced.slice(0, BATCH_SIZE);

  try {
    const success = await flushToBackend(batch);

    if (success) {
      // Mark these events as synced
      const newSyncIndex = lastSynced + batch.length;
      setLastSyncIndex(newSyncIndex);

      // Optional: Clean up old synced events to save space
      // Keep last 100 synced events for reference
      if (newSyncIndex > 100) {
        const trimmed = allEvents.slice(newSyncIndex - 100);
        setStoredEvents(trimmed);
        setLastSyncIndex(100);
      }
    }
  } catch (error) {
    // Network error — events remain in localStorage, will retry
    if (process.env.NODE_ENV !== "production") {
      console.error("[STEE] Batch flush error:", error);
    }
  } finally {
    isFlushing = false;
  }
}

export async function recoverAndFlush() {
  if (isLocked()) return;

  // Check if there are unsynced events
  const allEvents = getStoredEvents();
  const lastSynced = getLastSyncIndex();
  const unsynced = allEvents.slice(lastSynced);

  if (unsynced.length > 0) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`[STEE] Recovering ${unsynced.length} unsynced events`);
    }
    await batchFlush();
  }
}

// ─── Core logEvent ────────────────────────────
/**
 * Log a STEE event
 * @param {string} type - One of EVENT_TYPES
 * @param {object} [meta] - { attemptId, questionId, candidateId, metadata: {} }
 */
export async function logEvent(type, meta = {}) {
  if (isLocked()) {
    console.log("[STEE] Event blocked - logs are locked", type);
    return;
  }

  const event = {
    type,
    timestamp: new Date().toISOString(),
    attemptId: meta.attemptId || null,
    questionId: meta.questionId || null,
    ...(meta.candidateId ? { candidateId: meta.candidateId } : {}),
    metadata: {
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      language: typeof navigator !== "undefined" ? navigator.language : null,
      online: typeof navigator !== "undefined" ? navigator.onLine : null,
      focusState:
        typeof document !== "undefined" ? document.visibilityState : null,
      screenSize:
        typeof window !== "undefined"
          ? `${window.screen.width}x${window.screen.height}`
          : null,
      ...meta.metadata,
    },
  };

  // 1. Persist to localStorage
  const allEvents = getStoredEvents();
  allEvents.push(event);
  setStoredEvents(allEvents);

  // 2. Add to in-memory queue (for immediate access)
  eventQueue.push(event);

  // 3. Emit on event bus
  eventBus.emit(type, event);

  console.log(
    "[STEE Event Logged]",
    event.type,
    "| Total events:",
    allEvents.length,
  );

  if (process.env.NODE_ENV !== "production") {
    console.log("[STEE Event Full]", event);
  }
}

export function getEventQueue() {
  return [...eventQueue];
}

export function getLocalEvents() {
  return getStoredEvents();
}

export function getUnsyncedCount() {
  const allEvents = getStoredEvents();
  const lastSynced = getLastSyncIndex();
  return Math.max(0, allEvents.length - lastSynced);
}

// ─── Flush Scheduler ─────────────────────────
export function startFlushScheduler() {
  if (flushTimer) return;

  // Initial flush on start (recover any pending events)
  recoverAndFlush();

  // Then flush periodically
  flushTimer = setInterval(batchFlush, FLUSH_INTERVAL_MS);

  // Flush on reconnect
  if (typeof window !== "undefined") {
    window.addEventListener("online", recoverAndFlush);
  }

  // Flush before page unload (best effort)
  if (typeof window !== "undefined") {
    const beforeUnload = () => {
      // Force synchronous flush of remaining events
      const allEvents = getStoredEvents();
      const lastSynced = getLastSyncIndex();
      const unsynced = allEvents.slice(lastSynced);

      if (unsynced.length > 0) {
        // Use sendBeacon for more reliable delivery on page close
        const blob = new Blob([JSON.stringify({ events: unsynced })], {
          type: "application/json",
        });
        navigator.sendBeacon?.(API_URL, blob);
      }
    };

    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("pagehide", beforeUnload);
  }
}

export function stopFlushScheduler() {
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = null;
  }
  if (typeof window !== "undefined") {
    window.removeEventListener("online", recoverAndFlush);
  }
}

// ─── All Event Types ─────────────────────────
export const EVENT_TYPES = {
  // Watermark
  WATERMARK_RENDERED: "WATERMARK_RENDERED",
  WATERMARK_TAMPER_ATTEMPT: "WATERMARK_TAMPER_ATTEMPT",
  // Browser enforcement
  FULLSCREEN_ENTERED: "FULLSCREEN_ENTERED",
  FULLSCREEN_EXITED: "FULLSCREEN_EXITED",
  TAB_HIDDEN: "TAB_HIDDEN",
  TAB_VISIBLE: "TAB_VISIBLE",
  WINDOW_BLUR: "WINDOW_BLUR",
  WINDOW_FOCUS: "WINDOW_FOCUS",
  // Content protection
  COPY_ATTEMPT: "COPY_ATTEMPT",
  PASTE_ATTEMPT: "PASTE_ATTEMPT",
  CUT_ATTEMPT: "CUT_ATTEMPT",
  CONTEXT_MENU_ATTEMPT: "CONTEXT_MENU_ATTEMPT",
  PRINT_ATTEMPT: "PRINT_ATTEMPT",
  DEVTOOLS_OPEN: "DEVTOOLS_OPEN",
  // Timer
  TIMER_STARTED: "TIMER_STARTED",
  TIMER_WARNING: "TIMER_WARNING",
  TIMER_EXPIRED: "TIMER_EXPIRED",
  // Assessment lifecycle
  ASSESSMENT_STARTED: "ASSESSMENT_STARTED",
  QUESTION_VIEWED: "QUESTION_VIEWED",
  ANSWER_SUBMITTED: "ANSWER_SUBMITTED",
  ASSESSMENT_SUBMITTED: "ASSESSMENT_SUBMITTED",
};
