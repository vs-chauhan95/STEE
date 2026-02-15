"use client";

// ─────────────────────────────────────────────
// DEBUGGING COMPONENT - Temporary Test UI
// Add this to your assessment page to test tamper detection
// ─────────────────────────────────────────────

import { useState } from "react";
import { getLocalEvents, EVENT_TYPES } from "../../lib/eventLogger";

export default function TamperTestPanel() {
  const [events, setEvents] = useState([]);
  const [lastUpdate, setLastUpdate] = useState(Date.now());

  const refreshEvents = () => {
    const allEvents = getLocalEvents();
    const tamperEvents = allEvents.filter(
      (e) => e.type === EVENT_TYPES.WATERMARK_TAMPER_ATTEMPT,
    );
    setEvents(tamperEvents);
    setLastUpdate(Date.now());
  };

  const runTamperTest = (testName) => {
    console.log(`[TEST] Running: ${testName}`);

    switch (testName) {
      case "remove_container":
        const container = document.querySelector("[data-stee-container]");
        if (container) {
          container.remove();
          console.log("[TEST] Container removed");
        }
        break;

      case "opacity_zero":
        const cont1 = document.querySelector("[data-stee-container]");
        if (cont1) {
          cont1.style.opacity = "0";
          console.log("[TEST] Opacity set to 0");
        }
        break;

      case "display_none":
        const cont2 = document.querySelector("[data-stee-container]");
        if (cont2) {
          cont2.style.display = "none";
          console.log("[TEST] Display set to none");
        }
        break;

      case "remove_watermark":
        const wm = document.querySelector("[data-stee-wm]");
        if (wm) {
          wm.remove();
          console.log("[TEST] Watermark node removed");
        }
        break;

      case "clear_content":
        const cont3 = document.querySelector("[data-stee-container]");
        if (cont3) {
          cont3.innerHTML = "";
          console.log("[TEST] Container content cleared");
        }
        break;
    }

    // Auto-refresh events after 500ms
    setTimeout(refreshEvents, 500);
  };

  const checkLocalStorage = () => {
    const stored = localStorage.getItem("stee_event_log");
    console.log("[DEBUG] localStorage contents:", stored);
    if (stored) {
      const parsed = JSON.parse(stored);
      console.log("[DEBUG] Total events in localStorage:", parsed.length);
      console.log(
        "[DEBUG] Tamper events:",
        parsed.filter((e) => e.type === "WATERMARK_TAMPER_ATTEMPT").length,
      );
    }
  };

  return (
    <div className="fixed bottom-4 right-4 bg-white border-2 border-indigo-600 rounded-xl shadow-2xl p-4 max-w-md z-[9999999]">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-gray-800">
          🔧 Tamper Test Panel
        </h3>
        <span className="text-xs text-gray-400">Debug Only</span>
      </div>

      <div className="space-y-2 mb-3">
        <button
          onClick={() => runTamperTest("remove_container")}
          className="w-full px-3 py-2 bg-red-500 text-white rounded text-xs font-semibold hover:bg-red-600"
        >
          ❌ Remove Container
        </button>
        <button
          onClick={() => runTamperTest("opacity_zero")}
          className="w-full px-3 py-2 bg-orange-500 text-white rounded text-xs font-semibold hover:bg-orange-600"
        >
          👻 Set Opacity 0
        </button>
        <button
          onClick={() => runTamperTest("display_none")}
          className="w-full px-3 py-2 bg-yellow-500 text-white rounded text-xs font-semibold hover:bg-yellow-600"
        >
          🙈 Display None
        </button>
        <button
          onClick={() => runTamperTest("remove_watermark")}
          className="w-full px-3 py-2 bg-purple-500 text-white rounded text-xs font-semibold hover:bg-purple-600"
        >
          🗑️ Remove Watermark Node
        </button>
        <button
          onClick={() => runTamperTest("clear_content")}
          className="w-full px-3 py-2 bg-pink-500 text-white rounded text-xs font-semibold hover:bg-pink-600"
        >
          🧹 Clear innerHTML
        </button>
      </div>

      <div className="border-t pt-3 space-y-2">
        <button
          onClick={refreshEvents}
          className="w-full px-3 py-2 bg-indigo-600 text-white rounded text-xs font-semibold hover:bg-indigo-700"
        >
          🔄 Refresh Events ({events.length})
        </button>
        <button
          onClick={checkLocalStorage}
          className="w-full px-3 py-2 bg-gray-600 text-white rounded text-xs font-semibold hover:bg-gray-700"
        >
          🔍 Check localStorage
        </button>
      </div>

      {events.length > 0 && (
        <div className="mt-3 pt-3 border-t">
          <div className="text-xs font-bold text-gray-700 mb-2">
            Recent Tamper Events:
          </div>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {events
              .slice(-5)
              .reverse()
              .map((event, idx) => (
                <div
                  key={idx}
                  className="text-xs bg-red-50 border border-red-200 rounded p-2"
                >
                  <div className="font-mono text-red-700">
                    {new Date(event.timestamp).toLocaleTimeString()}
                  </div>
                  <div className="text-gray-600 text-[10px]">
                    {event.metadata?.triggerReason || "Tamper detected"}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      <div className="mt-2 text-[10px] text-gray-400 text-center">
        Last refresh: {new Date(lastUpdate).toLocaleTimeString()}
      </div>
    </div>
  );
}
