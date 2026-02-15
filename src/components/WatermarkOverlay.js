"use client";

// ─────────────────────────────────────────────
// STEE — WatermarkOverlay (Module 1 + 1.1)
// ─────────────────────────────────────────────
// Module 1:   Render distributed, diagonal watermark nodes
// Module 1.1: Tamper resistance via MutationObserver +
//             style enforcement + z-index protection +
//             CSSStyleObserver (best-effort inline override detection)
// ─────────────────────────────────────────────

import { useEffect, useRef, useCallback } from "react";
import { logEvent, EVENT_TYPES } from "../../lib/eventLogger";

const WATERMARK_ATTR = "data-stee-wm";
const CONTAINER_ATTR = "data-stee-container";
const WATERMARK_COUNT = 12;
const TIMESTAMP_REFRESH_MS = 30000;
const TAMPER_COOLDOWN_MS = 500; // debounce re-renders on rapid tamper attempts
const Z_INDEX = 2147483647;

// Inline styles as a frozen object — cannot be mutated externally
const CONTAINER_STYLES = Object.freeze({
  position: "fixed",
  inset: "0",
  top: "0",
  left: "0",
  width: "100vw",
  height: "100vh",
  zIndex: String(Z_INDEX),
  pointerEvents: "none",
  overflow: "hidden",
  display: "block",
  visibility: "visible",
  opacity: "1",
});

const NODE_BASE_STYLES = Object.freeze({
  position: "fixed",
  zIndex: String(Z_INDEX),
  pointerEvents: "none",
  userSelect: "none",
  opacity: "0.13",
  fontSize: "13px",
  fontFamily: "'Courier New', monospace",
  fontWeight: "600",
  color: "#1a1a2e",
  whiteSpace: "nowrap",
  letterSpacing: "0.04em",
  textShadow: "0 1px 2px rgba(255,255,255,0.6)",
  lineHeight: "1.6",
  textAlign: "center",
  maxWidth: "320px",
  overflow: "hidden",
  visibility: "visible",
  display: "block",
});

const getTimestamp = () =>
  new Date().toLocaleString("en-US", {
    dateStyle: "short",
    timeStyle: "medium",
  });

export default function WatermarkOverlay({ config }) {
  console.log(config);
  const containerRef = useRef(null);
  const mutationObserverRef = useRef(null);
  const styleObserverRef = useRef(null);
  const timestampTimerRef = useRef(null);
  const tamperTimerRef = useRef(null);
  const isMountedRef = useRef(true);
  const lastTamperRef = useRef(0);

  // ─── Text builder ──────────────────────────
  const buildText = useCallback(
    (ts) =>
      [
        config.candidateName || "Candidate",
        config.email || config.attemptId || "",
        ts,
      ].join("  ·  "),
    [config],
  );

  // ─── Apply styles imperatively ─────────────
  // Using cssText to override any !important or external overrides
  const applyContainerStyles = useCallback((el) => {
    if (!el) return;
    const css = Object.entries(CONTAINER_STYLES)
      .map(
        ([k, v]) =>
          `${k.replace(/([A-Z])/g, "-$1").toLowerCase()}:${v} !important`,
      )
      .join(";");
    el.style.cssText = css;
    el.setAttribute("aria-hidden", "true");
    el.setAttribute("role", "presentation");
    el.setAttribute(CONTAINER_ATTR, "true");
  }, []);

  const applyNodeStyles = useCallback((el, left, top) => {
    if (!el) return;
    const css = Object.entries(NODE_BASE_STYLES)
      .map(
        ([k, v]) =>
          `${k.replace(/([A-Z])/g, "-$1").toLowerCase()}:${v} !important`,
      )
      .join(";");
    el.style.cssText =
      css +
      `;left:${left}% !important;top:${top}% !important;transform:translate(-50%,-50%) rotate(-35deg) !important`;
  }, []);

  // ─── Create a single watermark node ────────
  const createNode = useCallback(
    (index, ts) => {
      const node = document.createElement("span");
      node.setAttribute(WATERMARK_ATTR, String(index));

      const cols = 3;
      const rows = Math.ceil(WATERMARK_COUNT / cols);
      const col = index % cols;
      const row = Math.floor(index / rows);
      const left = cols > 1 ? (col / (cols - 1)) * 80 + 10 : 50;
      const top = rows > 1 ? (row / (rows - 1)) * 80 + 10 : 50;

      applyNodeStyles(node, left, top);
      node.innerText = buildText(ts);
      return node;
    },
    [buildText, applyNodeStyles],
  );

  // ─── Render all watermark nodes ────────────
  const renderWatermarks = useCallback(
    (ts) => {
      const container = containerRef.current;
      if (!container) return;
      container.innerHTML = "";
      const fragment = document.createDocumentFragment();
      for (let i = 0; i < WATERMARK_COUNT; i++) {
        fragment.appendChild(createNode(i, ts));
      }
      container.appendChild(fragment);
    },
    [createNode],
  );

  // ─── Refresh timestamps in-place ───────────
  const refreshTimestamps = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const ts = getTimestamp();
    container.querySelectorAll(`[${WATERMARK_ATTR}]`).forEach((n) => {
      n.innerText = buildText(ts);
    });
  }, [buildText]);

  // ─── Full recovery after tamper ────────────
  const recoverWatermark = useCallback(() => {
    if (!isMountedRef.current) return;

    const now = Date.now();
    if (now - lastTamperRef.current < TAMPER_COOLDOWN_MS) return;
    lastTamperRef.current = now;

    logEvent(EVENT_TYPES.WATERMARK_TAMPER_ATTEMPT, {
      attemptId: config.attemptId,
      metadata: { recoveredAt: new Date().toISOString() },
    });

    const container = containerRef.current;
    if (!container) return;

    // Re-attach to DOM if removed
    if (!document.body.contains(container)) {
      document.body.appendChild(container);
    }

    // Re-enforce styles (overrides any cssText manipulation)
    applyContainerStyles(container);
    renderWatermarks(getTimestamp());

    // Re-attach observer since DOM changed
    mountObservers();
  }, [config.attemptId, applyContainerStyles, renderWatermarks]); // eslint-disable-line

  // ─── MutationObserver (DOM tamper) ─────────
  const mountMutationObserver = useCallback(() => {
    mutationObserverRef.current?.disconnect();

    const observer = new MutationObserver((mutations) => {
      if (!isMountedRef.current) return;

      let tampered = false;

      for (const mutation of mutations) {
        const container = containerRef.current;

        // 1. Container or watermark nodes removed from DOM
        if (mutation.removedNodes.length) {
          mutation.removedNodes.forEach((node) => {
            if (
              node === container ||
              (node instanceof Element &&
                (node.hasAttribute(WATERMARK_ATTR) ||
                  node.hasAttribute(CONTAINER_ATTR)))
            ) {
              tampered = true;
            }
          });
        }

        // 2. style or class attribute changed on container
        if (
          mutation.target === container &&
          (mutation.attributeName === "style" ||
            mutation.attributeName === "class")
        ) {
          tampered = true;
        }

        // 3. style changed on a watermark node
        if (
          mutation.target instanceof Element &&
          mutation.target.hasAttribute(WATERMARK_ATTR) &&
          mutation.attributeName === "style"
        ) {
          tampered = true;
        }

        // 4. Watermark node children cleared (innerHTML = "")
        if (
          mutation.type === "childList" &&
          mutation.target instanceof Element &&
          mutation.target.hasAttribute(WATERMARK_ATTR) &&
          mutation.target.childNodes.length === 0
        ) {
          tampered = true;
        }
      }

      if (tampered) recoverWatermark();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class"],
      characterData: false,
    });

    mutationObserverRef.current = observer;
  }, [recoverWatermark]);

  // ─── CSS style polling (z-index / opacity override detection) ──
  // MutationObserver only catches inline style changes.
  // This polling catches stylesheet-level overrides (e.g. injected <style> tags).
  const mountStylePoller = useCallback(() => {
    if (styleObserverRef.current) clearInterval(styleObserverRef.current);

    styleObserverRef.current = setInterval(() => {
      if (!isMountedRef.current) return;
      const container = containerRef.current;
      if (!container) return;

      const computed = window.getComputedStyle(container);
      const zIndex = parseInt(computed.zIndex, 10);
      const opacity = parseFloat(computed.opacity);
      const visibility = computed.visibility;
      const display = computed.display;

      const isTampered =
        (isFinite(zIndex) && zIndex < Z_INDEX) ||
        opacity < 0.9 ||
        visibility === "hidden" ||
        display === "none";

      if (isTampered) recoverWatermark();
    }, 1000); // poll every second
  }, [recoverWatermark]);

  // ─── Mount all observers ───────────────────
  const mountObservers = useCallback(() => {
    mountMutationObserver();
    mountStylePoller();
  }, [mountMutationObserver, mountStylePoller]);

  // ─── Main effect ───────────────────────────
  useEffect(() => {
    isMountedRef.current = true;
    const container = containerRef.current;
    if (!container) return;

    applyContainerStyles(container);
    renderWatermarks(getTimestamp());
    mountObservers();

    logEvent(EVENT_TYPES.WATERMARK_RENDERED, {
      attemptId: config.attemptId,
      candidateId: config.candidateId,
      metadata: { nodeCount: WATERMARK_COUNT },
    });

    // Periodic timestamp refresh
    timestampTimerRef.current = setInterval(
      refreshTimestamps,
      TIMESTAMP_REFRESH_MS,
    );

    // Also re-enforce on resize (window resize can expose coverage gaps)
    const onResize = () => {
      if (!isMountedRef.current) return;
      applyContainerStyles(containerRef.current);
    };
    window.addEventListener("resize", onResize, { passive: true });

    return () => {
      isMountedRef.current = false;
      mutationObserverRef.current?.disconnect();
      if (styleObserverRef.current) clearInterval(styleObserverRef.current);
      if (timestampTimerRef.current) clearInterval(timestampTimerRef.current);
      if (tamperTimerRef.current) clearTimeout(tamperTimerRef.current);
      window.removeEventListener("resize", onResize);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // ^ intentionally empty deps — config is read via closure at render time,
  //   and we never want to tear down/re-mount the watermark on config updates.

  // ─── Render: single container div ─────────
  // All watermark nodes are appended imperatively above.
  // This div is the React-managed anchor point only.
  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      role="presentation"
      data-stee-container="true"
    />
  );
}
