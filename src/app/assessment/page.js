"use client";

// ─────────────────────────────────────────────
// STEE — Assessment Page with Log Viewer
// Fixed: Scroll now works properly in log viewer
// ─────────────────────────────────────────────

import { useState, useCallback, useEffect } from "react";
import WatermarkOverlay from "../../components/WatermarkOverlay";
import { useWatermarkConfig } from "../../../hooks/useWatermarkConfig";
import { useAssessmentEvents } from "../../../hooks/useAssessmentEvents";
import {
  logEvent,
  lockLogs,
  EVENT_TYPES,
  getLocalEvents,
} from "../../../lib/eventLogger";

const TIMER_SECONDS = 30 * 60; // 30 minutes

export default function AssessmentPage() {
  // TODO: Get userId from your auth context, URL params, or session
  const userId = "1"; // Change this to dynamic: useParams(), useSession(), etc.

  const { config, loading, error } = useWatermarkConfig(userId);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [timeExpired, setTimeExpired] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  // Capture all assessment events
  const { getRemainingSeconds } = useAssessmentEvents({
    attemptId: config.attemptId,
    questionId: `Q${currentQuestion + 1}`,
    timerSeconds: TIMER_SECONDS,
    warningAt: 60,
    onTimerExpired: () => {
      setTimeExpired(true);
      handleSubmit(true);
    },
  });

  // Log assessment start once config is loaded
  useEffect(() => {
    if (!loading && config.attemptId) {
      logEvent(EVENT_TYPES.ASSESSMENT_STARTED, {
        attemptId: config.attemptId,
        candidateId: config.candidateId,
      });
    }
  }, [loading, config.attemptId, config.candidateId]);

  // Log question navigation
  const goToQuestion = useCallback(
    (index) => {
      setCurrentQuestion(index);
      logEvent(EVENT_TYPES.QUESTION_VIEWED, {
        attemptId: config.attemptId,
        questionId: `Q${index + 1}`,
      });
    },
    [config.attemptId],
  );

  const handleAnswerChange = (qIndex, value) => {
    setAnswers((prev) => ({ ...prev, [qIndex]: value }));
  };

  const handleSubmit = useCallback(
    async (expired = false) => {
      if (submitted) return;
      setSubmitted(true);

      await logEvent(EVENT_TYPES.ASSESSMENT_SUBMITTED, {
        attemptId: config.attemptId,
        candidateId: config.candidateId,
        metadata: {
          expiredSubmission: expired,
          answeredCount: Object.keys(answers).length,
          totalQuestions: questions.length,
        },
      });

      // Lock logs — immutable from this point
      lockLogs();
    },
    [submitted, config.attemptId, config.candidateId, answers],
  );

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center p-10">
          <div className="inline-block w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-gray-600 text-sm">Loading assessment...</p>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center p-10 bg-white rounded-xl shadow-md max-w-md">
          <div className="text-4xl mb-4">⚠️</div>
          <h2 className="text-xl font-bold text-gray-800 mb-2">
            Unable to Load Assessment
          </h2>
          <p className="text-gray-500 text-sm mb-4">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-2 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 transition"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // Submitted state with log viewer
  if (submitted) {
    return (
      <>
        <WatermarkOverlay config={config} />

        {!showLogs ? (
          // Success screen
          <div className="min-h-screen bg-gradient-to-br from-green-50 to-emerald-50 flex items-center justify-center p-6">
            <div className="text-center p-10 bg-white rounded-2xl shadow-xl max-w-lg border border-green-100">
              <div className="inline-flex items-center justify-center w-20 h-20 bg-green-100 rounded-full mb-6">
                <div className="text-5xl">{timeExpired ? "⏰" : "✅"}</div>
              </div>

              <h2 className="text-2xl font-bold text-gray-800 mb-3">
                {timeExpired ? "Time's Up!" : "Assessment Submitted"}
              </h2>

              <p className="text-gray-600 text-base mb-2">
                Thank you,{" "}
                <span className="font-semibold text-gray-800">
                  {config.candidateName}
                </span>
                !
              </p>

              <p className="text-gray-400 text-sm mb-8">
                Your responses have been recorded successfully.
              </p>

              <div className="border-t border-gray-200 pt-6">
                <button
                  onClick={() => setShowLogs(true)}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 transition shadow-md hover:shadow-lg"
                >
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                  View Activity Logs
                </button>
                <p className="text-xs text-gray-400 mt-3">
                  See all captured events during your assessment
                </p>
              </div>
            </div>
          </div>
        ) : (
          // Log viewer
          <LogViewer
            config={config}
            onClose={() => setShowLogs(false)}
            timeExpired={timeExpired}
          />
        )}
      </>
    );
  }

  const question = questions[currentQuestion];

  return (
    <>
      {/* ── Watermark (Module 1 + 1.1) ── */}
      <WatermarkOverlay config={config} />

      {/* ── Assessment UI ── */}
      <div className="min-h-screen bg-gray-50">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-gray-800">
              Technical Assessment
            </h1>
            <p className="text-xs text-gray-400 mt-0.5">
              {config.candidateName} · {config.email}
            </p>
          </div>
          <div className="text-sm font-mono text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full">
            Q {currentQuestion + 1} / {questions.length}
          </div>
        </header>

        {/* Question nav */}
        <div className="bg-white border-b border-gray-100 px-6 py-2 flex gap-2">
          {questions.map((_, i) => (
            <button
              key={i}
              onClick={() => goToQuestion(i)}
              className={`w-8 h-8 rounded text-xs font-semibold transition ${
                i === currentQuestion
                  ? "bg-indigo-600 text-white"
                  : answers[i]
                    ? "bg-green-100 text-green-700 border border-green-300"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {i + 1}
            </button>
          ))}
        </div>

        {/* Question body */}
        <main className="max-w-3xl mx-auto px-6 py-8">
          <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
            <p className="text-xs font-semibold text-indigo-400 uppercase tracking-wide mb-3">
              Question {currentQuestion + 1}
            </p>
            <p className="text-gray-800 text-base leading-relaxed mb-5">
              {question.text}
            </p>
            <textarea
              className="w-full border border-gray-200 rounded-lg p-3 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none"
              rows={6}
              placeholder="Type your answer here..."
              value={answers[currentQuestion] || ""}
              onChange={(e) =>
                handleAnswerChange(currentQuestion, e.target.value)
              }
            />
          </div>

          {/* Nav buttons */}
          <div className="flex justify-between mt-6">
            <button
              onClick={() => goToQuestion(currentQuestion - 1)}
              disabled={currentQuestion === 0}
              className="px-5 py-2 rounded-lg text-sm font-semibold border border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-40 transition"
            >
              ← Previous
            </button>

            {currentQuestion < questions.length - 1 ? (
              <button
                onClick={() => goToQuestion(currentQuestion + 1)}
                className="px-5 py-2 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition"
              >
                Next →
              </button>
            ) : (
              <button
                onClick={() => handleSubmit(false)}
                className="px-5 py-2 rounded-lg text-sm font-semibold bg-green-600 text-white hover:bg-green-700 transition"
              >
                Submit Assessment ✓
              </button>
            )}
          </div>
        </main>
      </div>
    </>
  );
}

// ─────────────────────────────────────────────
// Log Viewer Component (Fixed with scroll)
// ─────────────────────────────────────────────

function LogViewer({ config, onClose, timeExpired }) {
  const [logs, setLogs] = useState([]);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    console.log("[LogViewer] Fetching events from localStorage...");
    const allLogs = getLocalEvents();
    console.log("[LogViewer] Total events loaded:", allLogs.length);
    console.log("[LogViewer] All events:", allLogs);

    const tamperEvents = allLogs.filter(
      (e) => e.type === "WATERMARK_TAMPER_ATTEMPT",
    );
    console.log("[LogViewer] Tamper events found:", tamperEvents.length);
    console.log("[LogViewer] Tamper events:", tamperEvents);

    setLogs(allLogs);
  }, []);

  const eventCategories = {
    watermark: ["WATERMARK_RENDERED", "WATERMARK_TAMPER_ATTEMPT"],
    browser: [
      "FULLSCREEN_ENTERED",
      "FULLSCREEN_EXITED",
      "TAB_HIDDEN",
      "TAB_VISIBLE",
      "WINDOW_BLUR",
      "WINDOW_FOCUS",
    ],
    content: [
      "COPY_ATTEMPT",
      "PASTE_ATTEMPT",
      "CUT_ATTEMPT",
      "CONTEXT_MENU_ATTEMPT",
      "PRINT_ATTEMPT",
      "DEVTOOLS_OPEN",
    ],
    timer: ["TIMER_STARTED", "TIMER_WARNING", "TIMER_EXPIRED"],
    assessment: [
      "ASSESSMENT_STARTED",
      "QUESTION_VIEWED",
      "ANSWER_SUBMITTED",
      "ASSESSMENT_SUBMITTED",
    ],
  };

  const filteredLogs = logs.filter((log) => {
    const matchesFilter =
      filter === "all" || eventCategories[filter]?.includes(log.type);
    const matchesSearch =
      search === "" ||
      log.type.toLowerCase().includes(search.toLowerCase()) ||
      JSON.stringify(log.metadata).toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const getEventColor = (type) => {
    if (eventCategories.watermark.includes(type))
      return "bg-purple-100 text-purple-700 border-purple-200";
    if (eventCategories.browser.includes(type))
      return "bg-blue-100 text-blue-700 border-blue-200";
    if (eventCategories.content.includes(type))
      return "bg-orange-100 text-orange-700 border-orange-200";
    if (eventCategories.timer.includes(type))
      return "bg-red-100 text-red-700 border-red-200";
    if (eventCategories.assessment.includes(type))
      return "bg-green-100 text-green-700 border-green-200";
    return "bg-gray-100 text-gray-700 border-gray-200";
  };

  const exportLogs = () => {
    const dataStr = JSON.stringify(logs, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `assessment-logs-${config.attemptId}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 bg-gray-50 overflow-y-auto">
      {/* Header - Sticky */}
      <header className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 z-20 shadow-sm">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
              <svg
                className="w-6 h-6 text-indigo-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
              Activity Logs
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              {config.candidateName} · {config.email} · {logs.length} events
              recorded
              {logs.filter((e) => e.type === "WATERMARK_TAMPER_ATTEMPT")
                .length > 0 && (
                <span className="ml-2 text-red-600 font-semibold">
                  · ⚠️{" "}
                  {
                    logs.filter((e) => e.type === "WATERMARK_TAMPER_ATTEMPT")
                      .length
                  }{" "}
                  tamper{" "}
                  {logs.filter((e) => e.type === "WATERMARK_TAMPER_ATTEMPT")
                    .length === 1
                    ? "attempt"
                    : "attempts"}
                </span>
              )}
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={exportLogs}
              className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-200 transition flex items-center gap-2"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                />
              </svg>
              Export JSON
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition"
            >
              Close
            </button>
          </div>
        </div>
      </header>

      {/* Main Content - Scrollable */}
      <main className="max-w-6xl mx-auto px-6 py-6 pb-20">
        {/* Filters */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6 shadow-sm">
          <div className="flex flex-wrap gap-3 items-center">
            <span className="text-sm font-medium text-gray-600">Filter:</span>
            {[
              "all",
              "watermark",
              "browser",
              "content",
              "timer",
              "assessment",
            ].map((cat) => (
              <button
                key={cat}
                onClick={() => setFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  filter === cat
                    ? "bg-indigo-600 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {cat.charAt(0).toUpperCase() + cat.slice(1)}
              </button>
            ))}
            <div className="ml-auto flex-1 max-w-xs">
              <input
                type="text"
                placeholder="Search events..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
          {Object.entries(eventCategories).map(([cat, types]) => {
            const count = logs.filter((l) => types.includes(l.type)).length;
            return (
              <div
                key={cat}
                className="bg-white rounded-lg border border-gray-200 p-4 text-center shadow-sm"
              >
                <div className="text-2xl font-bold text-gray-800">{count}</div>
                <div className="text-xs text-gray-500 capitalize mt-1">
                  {cat}
                </div>
              </div>
            );
          })}
        </div>

        {/* Log entries - Scrollable */}
        <div className="space-y-3">
          {filteredLogs.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <div className="text-4xl mb-3">📭</div>
              <p className="text-gray-500">No events match your filter</p>
            </div>
          ) : (
            filteredLogs.map((log, idx) => (
              <div
                key={idx}
                className={`rounded-lg border p-4 shadow-sm hover:shadow-md transition ${
                  log.type === "WATERMARK_TAMPER_ATTEMPT"
                    ? "bg-red-50 border-red-300"
                    : "bg-white border-gray-200"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2 flex-wrap">
                      {log.type === "WATERMARK_TAMPER_ATTEMPT" && (
                        <span className="text-xl">⚠️</span>
                      )}
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-semibold border ${getEventColor(log.type)}`}
                      >
                        {log.type}
                      </span>
                      <span className="text-xs font-mono text-gray-400">
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                      {log.questionId && (
                        <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">
                          {log.questionId}
                        </span>
                      )}
                      {log.candidateId && (
                        <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-200">
                          ID: {log.candidateId}
                        </span>
                      )}
                    </div>
                    {log.metadata && Object.keys(log.metadata).length > 0 && (
                      <details className="mt-2">
                        <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-700 font-semibold">
                          {log.type === "WATERMARK_TAMPER_ATTEMPT"
                            ? "🔍 View Tamper Details"
                            : "Metadata"}
                        </summary>
                        <pre className="mt-2 text-xs bg-gray-50 p-3 rounded border border-gray-200 overflow-x-auto">
                          {JSON.stringify(log.metadata, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </main>
    </div>
  );
}

// Sample questions
const questions = [
  {
    id: "Q1",
    text: "Describe the difference between null and undefined in JavaScript, and give one example of when you would encounter each.",
  },
  {
    id: "Q2",
    text: "What is the event loop in JavaScript and how does it handle asynchronous operations?",
  },
  {
    id: "Q3",
    text: "Explain the difference between var, let, and const. When would you use each?",
  },
];
