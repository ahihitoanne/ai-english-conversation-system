"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  completeSession,
  createSession,
  fetchCurrentUser,
  fetchHealth,
  fetchScenarios,
  fetchTopics,
  getApiBaseUrl,
  getStoredToken,
  logoutUser,
  sendTextTurn,
  sendVoiceTurn,
  setStoredToken,
} from "@/lib/api";
import { MAX_RECORDING_SECONDS, useAudioRecorder } from "@/hooks/useAudioRecorder";
import type {
  ChatTurnResponse,
  HealthResponse,
  Scenario,
  SessionSummary,
  TopicItem,
  TurnLogItem,
  UserProfile,
} from "@/types/chat";
import { AdminPortalView } from "@/components/AdminPortalView";
import { AuthModal } from "@/components/AuthModal";
import { HistoryAndProfileView } from "@/components/HistoryAndProfileView";
import { ResultPanel } from "@/components/ResultPanel";
import { ScenarioLibraryView } from "@/components/ScenarioLibraryView";
import { ScenarioSelector } from "@/components/ScenarioSelector";
import { SessionReportView } from "@/components/SessionReportView";

type ActiveView = "library" | "practice" | "report" | "history" | "admin";

function formatTimer(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function parseOptionalPositiveInt(raw: string): { valid: boolean; value: number | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  if (!/^\d+$/.test(trimmed)) return { valid: false, value: null };
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return { valid: false, value: null };
  return { valid: true, value: parsed };
}

export function VoiceTestWorkbench() {
  const [activeView, setActiveView] = useState<ActiveView>("library");

  // Auth state (US01)
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"login" | "register">("login");

  // Backend & Catalog state (US02, US03)
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [libraryFilters, setLibraryFilters] = useState({
    category: "",
    difficulty: "",
    search: "",
  });
  const [selectedScenarioId, setSelectedScenarioId] = useState<number | null>(null);
  const [scenariosLoading, setScenariosLoading] = useState(true);
  const [scenariosError, setScenariosError] = useState<string | null>(null);

  // Practice room state (US04, PB22, PB23, U009)
  const [sessionIdInput, setSessionIdInput] = useState("");
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);
  const [turnIndexInput, setTurnIndexInput] = useState("1");
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [turnIndexError, setTurnIndexError] = useState<string | null>(null);
  const [manualFallbackMode, setManualFallbackMode] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [textInput, setTextInput] = useState("");
  const [textError, setTextError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [turns, setTurns] = useState<TurnLogItem[]>([]);

  // Post-session summary state (US05 / PB24)
  const [latestSummary, setLatestSummary] = useState<SessionSummary | null>(null);

  const sessionInputRef = useRef<HTMLInputElement | null>(null);
  const turnInputRef = useRef<HTMLInputElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const recorder = useAudioRecorder();

  const restoreAuthSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) return;
    try {
      const profile = await fetchCurrentUser();
      setCurrentUser(profile);
    } catch {
      setStoredToken(null);
      setCurrentUser(null);
    }
  }, []);

  const loadBackendData = useCallback(
    async (overrideFilters?: { category: string; difficulty: string; search: string }) => {
      const activeFilters = overrideFilters ?? libraryFilters;
      setScenariosLoading(true);
      setScenariosError(null);
      setHealthError(null);

      try {
        const [healthRes, scenarioList, topicList] = await Promise.all([
          fetchHealth(),
          fetchScenarios({
            category: activeFilters.category || undefined,
            difficulty: activeFilters.difficulty || undefined,
            search: activeFilters.search || undefined,
          }),
          fetchTopics().catch(() => []),
        ]);
        setHealth(healthRes);
        setScenarios(scenarioList);
        setTopics(topicList);
        setSelectedScenarioId((prev) =>
          prev !== null && scenarioList.some((s) => s.id === prev)
            ? prev
            : scenarioList[0]?.id ?? null
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        setHealth(null);
        setHealthError(msg);
        setScenariosError(
          `Không kết nối được tới Backend (${getApiBaseUrl()}). Hãy chắc chắn dịch vụ FastAPI và PostgreSQL đang chạy.`
        );
      } finally {
        setScenariosLoading(false);
      }
    },
    [libraryFilters]
  );

  useEffect(() => {
    restoreAuthSession();
  }, [restoreAuthSession]);

  useEffect(() => {
    loadBackendData();
  }, [loadBackendData]);

  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === selectedScenarioId) ?? null,
    [scenarios, selectedScenarioId]
  );

  // Compute live achieved goals & detected vocabulary across turns in current room
  const achievedGoalsSet = useMemo(() => {
    const set = new Set<string>();
    for (const t of turns) {
      for (const g of t.response.goals_achieved ?? []) {
        set.add(g.trim().toLowerCase());
      }
    }
    return set;
  }, [turns]);

  const usedVocabWords = useMemo(() => {
    if (!activeScenario?.vocabulary_items?.length || turns.length === 0) return [];
    const combined = turns.map((t) => t.response.user_text.toLowerCase()).join(" ");
    return activeScenario.vocabulary_items
      .map((v) => v.word)
      .filter((w) => w && combined.includes(w.toLowerCase()));
  }, [activeScenario, turns]);

  const handleLogout = async () => {
    await logoutUser();
    setCurrentUser(null);
    setSessionIdInput("");
    setSessionStartedAt(null);
    setTurns([]);
    if (activeView === "admin") {
      setActiveView("library");
    }
  };

  const handleStartPracticeFromLibrary = async (scenario: Scenario) => {
    setSelectedScenarioId(scenario.id);
    setTurns([]);
    setTurnIndexInput("1");
    setSubmitError(null);
    setSessionError(null);
    setActiveView("practice");

    setIsSubmitting(true);
    try {
      const created = await createSession(scenario.id);
      setSessionIdInput(String(created.session_id));
      setSessionStartedAt(Date.now());
      setStatusMessage(
        `Đã khởi tạo phiên #${created.session_id} cho kịch bản "${scenario.title}".`
      );
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const validateTurnParams = (): {
    scenarioId: number;
    turnIndex: number;
    sessionId: number | null;
  } | null => {
    setSessionError(null);
    setTurnIndexError(null);

    if (selectedScenarioId === null) {
      setSubmitError("Chưa có kịch bản nào được chọn. Hãy chọn kịch bản trước.");
      return null;
    }

    const sessionCheck = parseOptionalPositiveInt(sessionIdInput);
    if (!sessionCheck.valid) {
      setSessionError("Session ID phải là số nguyên dương hoặc để trống.");
      sessionInputRef.current?.focus();
      return null;
    }

    const turnCheck = parseOptionalPositiveInt(turnIndexInput);
    if (!turnCheck.valid || turnCheck.value === null) {
      setTurnIndexError("Turn index phải là số nguyên >= 1.");
      turnInputRef.current?.focus();
      return null;
    }

    return {
      scenarioId: selectedScenarioId,
      turnIndex: turnCheck.value,
      sessionId: sessionCheck.value,
    };
  };

  const recordTurnResult = (
    source: TurnLogItem["source"],
    turnIndex: number,
    scenarioId: number,
    response: ChatTurnResponse
  ) => {
    const scenarioTitle =
      scenarios.find((item) => item.id === scenarioId)?.title ?? `Scenario #${scenarioId}`;
    const entry: TurnLogItem = {
      id: `${Date.now()}-${turnIndex}`,
      source,
      turnIndex,
      scenarioTitle,
      response,
    };
    setTurns((prev) => [entry, ...prev]);
    setTurnIndexInput(String(turnIndex + 1));
    setStatusMessage(
      `Đã nhận phản hồi cho lượt ${turnIndex}. AI trả lời: ${response.ai_reply}`
    );
  };

  const handleSendRecordedAudio = async () => {
    setSubmitError(null);
    if (!recorder.audioBlob) {
      setSubmitError("Chưa có bản ghi âm nào. Hãy bấm Bắt đầu ghi âm trước.");
      return;
    }
    const params = validateTurnParams();
    if (!params) return;

    setIsSubmitting(true);
    try {
      const response = await sendVoiceTurn({
        audio: recorder.audioBlob,
        filename: recorder.filename,
        scenarioId: params.scenarioId,
        turnIndex: params.turnIndex,
        sessionId: params.sessionId,
        forceFallback: manualFallbackMode,
      });
      recordTurnResult("mic", params.turnIndex, params.scenarioId, response);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendUploadedFile = async () => {
    setSubmitError(null);
    if (!selectedFile) {
      setSubmitError("Bạn chưa chọn file audio nào.");
      fileInputRef.current?.focus();
      return;
    }
    const params = validateTurnParams();
    if (!params) return;

    setIsSubmitting(true);
    try {
      const response = await sendVoiceTurn({
        audio: selectedFile,
        filename: selectedFile.name,
        scenarioId: params.scenarioId,
        turnIndex: params.turnIndex,
        sessionId: params.sessionId,
        forceFallback: manualFallbackMode,
      });
      recordTurnResult("file", params.turnIndex, params.scenarioId, response);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTextSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    setTextError(null);

    const trimmed = textInput.trim();
    if (!trimmed) {
      setTextError("Vui lòng nhập nội dung câu muốn nói trước khi gửi.");
      textAreaRef.current?.focus();
      return;
    }

    const params = validateTurnParams();
    if (!params) return;

    setIsSubmitting(true);
    try {
      const response = await sendTextTurn({
        userText: trimmed,
        scenarioId: params.scenarioId,
        turnIndex: params.turnIndex,
        sessionId: params.sessionId,
        forceFallback: manualFallbackMode,
      });
      recordTurnResult("text", params.turnIndex, params.scenarioId, response);
      setTextInput("");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTextareaKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (event.nativeEvent.isComposing || event.keyCode === 229) {
        return;
      }
      if (!isSubmitting) {
        event.currentTarget.form?.requestSubmit();
      }
    }
  };

  const handleUseHint = (hint: string) => {
    setTextInput(hint);
    setTextError(null);
    textAreaRef.current?.focus();
  };

  const handleCreateSession = async () => {
    setSubmitError(null);
    setSessionError(null);
    if (selectedScenarioId === null) {
      setSubmitError("Chưa chọn kịch bản để tạo session.");
      return;
    }
    setIsSubmitting(true);
    try {
      const created = await createSession(selectedScenarioId);
      setSessionIdInput(String(created.session_id));
      setSessionStartedAt(Date.now());
      setTurns([]);
      setTurnIndexInput("1");
      const intro = created.initial_ai_message
        ? ` · AI mở đầu: "${created.initial_ai_message}"`
        : "";
      setStatusMessage(`Đã tạo session mới #${created.session_id}${intro}`);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCompleteSession = async () => {
    setSubmitError(null);
    const parsedSession = parseOptionalPositiveInt(sessionIdInput);
    if (!parsedSession.valid || parsedSession.value === null) {
      setSubmitError(
        "Bạn cần bấm 'Tạo Session' trước khi kết thúc phiên để lưu điểm và báo cáo vào PostgreSQL."
      );
      return;
    }

    const durationSec = sessionStartedAt
      ? Math.max(10, Math.round((Date.now() - sessionStartedAt) / 1000))
      : Math.max(15, turns.length * 25);

    setIsCompleting(true);
    try {
      const summary = await completeSession(parsedSession.value, {
        duration_seconds: durationSec,
        target_vocab_used: usedVocabWords,
      });
      setLatestSummary(summary);
      if (currentUser) {
        const refreshedUser = await fetchCurrentUser().catch(() => currentUser);
        setCurrentUser(refreshedUser);
      }
      setActiveView("report");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsCompleting(false);
    }
  };

  const isAdmin = Boolean(
    currentUser && (currentUser.is_admin || currentUser.role === "admin")
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 space-y-6">
      {/* Top Application Header & Primary Navigation */}
      <header className="surface-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              VocabTalk — Luyện Hội thoại Tiếng Anh Nhập vai AI
            </h1>
            <p className="text-xs sm:text-sm mt-0.5" style={{ color: "var(--text-muted)" }}>
              Luyện nói theo ngữ cảnh với Groq Whisper STT, Google Gemini, Better Phrasing &amp; Báo cáo năng lực CEFR.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
            <span
              className="rounded-md px-3 py-1.5 font-medium"
              style={{
                backgroundColor: health ? "var(--ok-bg)" : "var(--danger-bg)",
                color: health ? "var(--ok-text)" : "var(--danger-text)",
              }}
            >
              {health
                ? `Backend: Online · ${health.database}`
                : healthError
                ? "Backend: Chưa kết nối"
                : "Backend: Đang kiểm tra..."}
            </span>

            {currentUser ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="surface-muted px-3 py-1.5 font-semibold">
                  {currentUser.full_name || currentUser.email} ({currentUser.level}
                  {isAdmin ? " · Admin" : ""}) · 🔥 {currentUser.streak_count}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-md border px-3 py-1.5 font-semibold"
                  style={{ borderColor: "var(--border)" }}
                >
                  Đăng xuất
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode("login");
                    setAuthModalOpen(true);
                  }}
                  className="rounded-md px-3.5 py-1.5 font-semibold"
                  style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode("register");
                    setAuthModalOpen(true);
                  }}
                  className="rounded-md border px-3.5 py-1.5 font-semibold"
                  style={{ borderColor: "var(--border)" }}
                >
                  Đăng ký
                </button>
              </div>
            )}
          </div>
        </div>

        <nav
          aria-label="Điều hướng phân hệ VocabTalk"
          className="flex flex-wrap gap-2 border-t pt-3"
          style={{ borderColor: "var(--border)" }}
        >
          {(
            [
              { id: "library", label: "1. Thư viện & Từ vựng" },
              { id: "practice", label: "2. Phòng luyện thoại AI" },
              ...(latestSummary ? [{ id: "report" as const, label: "3. Báo cáo phiên vừa học" }] : []),
              { id: "history", label: "Lịch sử & Hồ sơ" },
              { id: "admin", label: isAdmin ? "Quản trị Nội dung (Admin)" : "Cổng Admin" },
            ] as Array<{ id: ActiveView; label: string }>
          ).map((navItem) => {
            const active = activeView === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setActiveView(navItem.id)}
                className="tap-target rounded-md px-4 py-2 text-xs sm:text-sm font-semibold transition"
                style={
                  active
                    ? { backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }
                    : { border: "1px solid var(--border)" }
                }
              >
                {navItem.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* VIEW 1: SCENARIO LIBRARY & VOCAB WARM-UP (MH02 & MH03) */}
      {activeView === "library" && (
        <ScenarioLibraryView
          scenarios={scenarios}
          topics={topics}
          selectedScenarioId={selectedScenarioId}
          isLoading={scenariosLoading}
          loadError={scenariosError}
          filters={libraryFilters}
          onApplyFilters={setLibraryFilters}
          onSelectScenario={setSelectedScenarioId}
          onStartPractice={handleStartPracticeFromLibrary}
        />
      )}

      {/* VIEW 2: VOICE PRACTICE ROOM (MH04) */}
      {activeView === "practice" && (
        <main className="grid gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-5 space-y-6">
            <ScenarioSelector
              scenarios={scenarios}
              selectedId={selectedScenarioId}
              isLoading={scenariosLoading}
              loadError={scenariosError}
              onSelect={(id) => {
                setSelectedScenarioId(id);
                setTurns([]);
                setTurnIndexInput("1");
              }}
              onRetry={() => loadBackendData()}
            />

            {/* Live Goals Tracker & Vocab Cheat Sheet (MH04 HUD) */}
            {activeScenario && (
              <section className="surface-card p-4 space-y-3 text-sm" aria-label="Mục tiêu và phao từ vựng trong phiên">
                {activeScenario.goals?.length > 0 && (
                  <div className="space-y-1.5">
                    <h2 className="text-sm font-bold">
                      Tiến độ mục tiêu kịch bản ({achievedGoalsSet.size}/{activeScenario.goals.length})
                    </h2>
                    <ul className="space-y-1 text-xs">
                      {activeScenario.goals.map((g) => {
                        const done = achievedGoalsSet.has(g.trim().toLowerCase());
                        return (
                          <li
                            key={g}
                            className="rounded px-2.5 py-1.5 flex items-center gap-2"
                            style={{
                              backgroundColor: done ? "var(--ok-bg)" : "var(--surface-muted)",
                              color: done ? "var(--ok-text)" : "var(--text)",
                            }}
                          >
                            <span className="font-bold">{done ? "✓" : "○"}</span>
                            <span lang="en">{g}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {activeScenario.vocabulary_items?.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
                    <h3 className="text-xs font-bold uppercase" style={{ color: "var(--text-muted)" }}>
                      Phao cứu sinh từ vựng ({usedVocabWords.length}/{activeScenario.vocabulary_items.length} đã dùng)
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {activeScenario.vocabulary_items.map((v) => {
                        const used = usedVocabWords.some(
                          (u) => u.toLowerCase() === v.word.toLowerCase()
                        );
                        return (
                          <span
                            key={v.id ?? v.word}
                            title={`${v.ipa || ""} — ${v.meaning_vi}`}
                            className="rounded-md px-2.5 py-1 text-xs font-medium"
                            style={{
                              backgroundColor: used ? "var(--ok-bg)" : "var(--surface-muted)",
                              color: used ? "var(--ok-text)" : "var(--text)",
                            }}
                          >
                            {used ? "✓ " : ""}
                            <span lang="en" className="font-semibold">
                              {v.word}
                            </span>{" "}
                            ({v.meaning_vi})
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            )}

            <section className="surface-card p-4 sm:p-5 space-y-5" aria-labelledby="input-heading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="input-heading" className="text-lg font-semibold">
                  2. Điều khiển Phiên &amp; Gửi lượt thoại
                </h2>
                {sessionIdInput.trim() && (
                  <button
                    type="button"
                    onClick={handleCompleteSession}
                    disabled={isCompleting || isSubmitting}
                    className="tap-target rounded-md px-3.5 py-2 text-xs sm:text-sm font-bold disabled:opacity-60"
                    style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
                  >
                    {isCompleting ? "Đang tổng kết..." : "Kết thúc phiên & Xem báo cáo"}
                  </button>
                )}
              </div>

              <div
                role="note"
                className="rounded-md border px-3 py-2 text-xs"
                style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
              >
                <strong>Lưu ý quyền riêng tư (NFR-04):</strong> Hệ thống chỉ lưu nội dung dạng văn bản (không lưu tệp ghi âm). Vui lòng không đọc hoặc nhập thông tin cá nhân nhạy cảm (SĐT, CCCD, mật khẩu).
              </div>

              <div className="surface-muted p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <label htmlFor="u009-fallback-toggle" className="flex items-center gap-2 cursor-pointer font-semibold">
                  <input
                    id="u009-fallback-toggle"
                    type="checkbox"
                    checked={manualFallbackMode}
                    onChange={(e) => setManualFallbackMode(e.target.checked)}
                  />
                  <span>Chế độ Hội thoại mẫu dự phòng (U009)</span>
                </label>
                <span style={{ color: "var(--text-muted)" }}>
                  {manualFallbackMode
                    ? "Đang bật mẫu dự phòng ngoại tuyến"
                    : "Đang gọi AI trực tuyến (Groq + Gemini)"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="session-id" className="text-sm font-medium">
                    Session ID
                  </label>
                  <div className="flex gap-2">
                    <input
                      ref={sessionInputRef}
                      id="session-id"
                      name="session_id"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={sessionIdInput}
                      onChange={(e) => {
                        setSessionIdInput(e.target.value);
                        if (sessionError) setSessionError(null);
                      }}
                      aria-invalid={sessionError ? "true" : undefined}
                      aria-describedby={sessionError ? "session-id-error" : "session-id-help"}
                      placeholder="Bấm Tạo Session"
                      className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
                    />
                    <button
                      type="button"
                      onClick={handleCreateSession}
                      disabled={isSubmitting || selectedScenarioId === null}
                      className="tap-target shrink-0 rounded-md border px-3 py-2 text-xs font-semibold disabled:opacity-60"
                      style={{ borderColor: "var(--border)" }}
                    >
                      Tạo Session
                    </button>
                  </div>
                  <span id="session-id-help" className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Tạo Session để lưu lịch sử và xuất Báo cáo Radar cuối buổi.
                  </span>
                  {sessionError && (
                    <span id="session-id-error" className="text-xs font-medium" style={{ color: "var(--danger-text)" }}>
                      {sessionError}
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="turn-index" className="text-sm font-medium">
                    Lượt nói hiện tại <span aria-hidden="true">*</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      ref={turnInputRef}
                      id="turn-index"
                      name="turn_index"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]+"
                      required
                      value={turnIndexInput}
                      onChange={(e) => {
                        setTurnIndexInput(e.target.value);
                        if (turnIndexError) setTurnIndexError(null);
                      }}
                      aria-invalid={turnIndexError ? "true" : undefined}
                      aria-describedby={turnIndexError ? "turn-index-error" : undefined}
                      className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
                    />
                    <button
                      type="button"
                      onClick={() => setTurnIndexInput("1")}
                      className="tap-target shrink-0 rounded-md border px-3 py-2 text-xs font-medium"
                      style={{ borderColor: "var(--border)" }}
                    >
                      Về 1
                    </button>
                  </div>
                  {turnIndexError && (
                    <span id="turn-index-error" className="text-xs font-medium" style={{ color: "var(--danger-text)" }}>
                      {turnIndexError}
                    </span>
                  )}
                </div>
              </div>

              <div className="surface-muted p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Cách A: Ghi âm trực tiếp từ Micro</h3>
                  <span className="font-mono text-xs" style={{ color: "var(--text-muted)" }}>
                    {formatTimer(recorder.elapsedMs)} / 00:{MAX_RECORDING_SECONDS}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {recorder.status === "preparing" ? (
                    <button
                      type="button"
                      disabled
                      className="tap-target rounded-md px-4 py-2 text-sm font-semibold opacity-75"
                      style={{
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-contrast)",
                      }}
                    >
                      Đang mở micro...
                    </button>
                  ) : recorder.status !== "recording" ? (
                    <button
                      type="button"
                      onClick={recorder.startRecording}
                      disabled={isSubmitting}
                      className="tap-target rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-60"
                      style={{
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-contrast)",
                      }}
                    >
                      Bắt đầu ghi âm
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={recorder.stopRecording}
                      className="tap-target rounded-md px-4 py-2 text-sm font-semibold animate-pulse"
                      style={{
                        backgroundColor: "var(--danger-bg)",
                        color: "var(--danger-text)",
                      }}
                    >
                      Dừng ghi âm (Đang thu...)
                    </button>
                  )}

                  {recorder.audioBlob && recorder.status !== "recording" && (
                    <>
                      <button
                        type="button"
                        onClick={handleSendRecordedAudio}
                        disabled={isSubmitting || selectedScenarioId === null}
                        className="tap-target rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-60"
                        style={{
                          backgroundColor: "var(--ok-bg)",
                          color: "var(--ok-text)",
                        }}
                      >
                        Gửi bản ghi lên AI
                      </button>
                      <button
                        type="button"
                        onClick={recorder.clearRecording}
                        disabled={isSubmitting}
                        className="tap-target rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-60"
                        style={{ borderColor: "var(--border)" }}
                      >
                        Xóa
                      </button>
                    </>
                  )}
                </div>

                {recorder.status === "recording" && (
                  <p className="text-xs font-medium" style={{ color: "var(--danger-text)" }}>
                    🔴 Micro đang thu — Hãy nói câu tiếng Anh của bạn rồi bấm &ldquo;Dừng ghi âm&rdquo;.
                  </p>
                )}

                {recorder.errorMessage && (
                  <p role="alert" className="text-xs font-medium" style={{ color: "var(--danger-text)" }}>
                    {recorder.errorMessage}
                  </p>
                )}

                {recorder.audioUrl && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs" style={{ color: "var(--text-muted)" }}>
                      <span>Nghe lại ({recorder.filename}):</span>
                      <span className="font-semibold" style={{ color: "var(--ok-text)" }}>
                        Thời lượng: {(recorder.elapsedMs / 1000).toFixed(1)}s
                      </span>
                    </div>
                    <audio key={recorder.audioUrl} controls src={recorder.audioUrl} className="w-full" />
                  </div>
                )}
              </div>

              <div className="surface-muted p-3.5 space-y-2.5">
                <h3 className="text-sm font-semibold">Cách B: Upload file audio sẵn (.mp3, .wav, .webm)</h3>
                <label htmlFor="audio-file-input" className="block text-xs" style={{ color: "var(--text-muted)" }}>
                  Chọn file âm thanh từ máy
                </label>
                <input
                  ref={fileInputRef}
                  id="audio-file-input"
                  type="file"
                  accept="audio/*"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-sm"
                />
                <button
                  type="button"
                  onClick={handleSendUploadedFile}
                  disabled={isSubmitting || selectedScenarioId === null}
                  className="tap-target rounded-md border px-4 py-2 text-sm font-semibold disabled:opacity-60"
                  style={{ borderColor: "var(--border)" }}
                >
                  Gửi file audio lên AI
                </button>
              </div>

              <form onSubmit={handleTextSubmit} noValidate className="surface-muted p-3.5 space-y-2.5">
                <h3 className="text-sm font-semibold">Cách C: Nhập câu hội thoại bằng Văn bản</h3>
                <div className="flex flex-col gap-1">
                  <label htmlFor="text-input" className="text-sm font-medium">
                    Câu muốn nói với AI <span aria-hidden="true">*</span>
                  </label>
                  <span id="text-input-hint" className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Hỗ trợ tiếng Anh hoặc hỏi bằng tiếng Việt. Nhấn Enter để gửi nhanh, Shift+Enter xuống dòng.
                  </span>
                  <textarea
                    ref={textAreaRef}
                    id="text-input"
                    name="user_text"
                    rows={3}
                    required
                    value={textInput}
                    onChange={(e) => {
                      setTextInput(e.target.value);
                      if (textError) setTextError(null);
                    }}
                    onKeyDown={handleTextareaKeyDown}
                    aria-invalid={textError ? "true" : undefined}
                    aria-describedby={textError ? "text-input-error text-input-hint" : "text-input-hint"}
                    placeholder="Ví dụ: Hello, I want order one iced latte less sweet, please."
                    className="w-full rounded-md border p-2.5 text-sm surface-card"
                  />
                  {textError && (
                    <span id="text-input-error" className="text-xs font-medium" style={{ color: "var(--danger-text)" }}>
                      {textError}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="tap-target rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-60"
                    style={{
                      backgroundColor: "var(--accent)",
                      color: "var(--accent-contrast)",
                    }}
                  >
                    Gửi câu thoại tới AI
                  </button>
                  {sessionIdInput.trim() && turns.length > 0 && (
                    <button
                      type="button"
                      onClick={handleCompleteSession}
                      disabled={isCompleting || isSubmitting}
                      className="tap-target rounded-md border px-4 py-2 text-sm font-semibold"
                      style={{ borderColor: "var(--border)" }}
                    >
                      Chốt phiên &amp; Xem điểm
                    </button>
                  )}
                </div>
              </form>

              {isSubmitting && (
                <div className="space-y-1">
                  <p className="text-sm font-medium">Đang xử lý giọng nói &amp; sinh phản hồi AI...</p>
                  <progress aria-label="Đang chờ phản hồi từ Backend" className="w-full" />
                </div>
              )}

              {submitError && (
                <div
                  role="alert"
                  className="rounded-md p-3 text-sm font-medium"
                  style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger-text)" }}
                >
                  {submitError}
                </div>
              )}

              <div role="status" aria-live="polite" className="visually-hidden">
                {statusMessage}
              </div>
            </section>
          </div>

          <div className="lg:col-span-7">
            <ResultPanel
              turns={turns}
              onUseHint={handleUseHint}
              manualFallbackMode={manualFallbackMode}
              onToggleFallbackMode={setManualFallbackMode}
              onClearHistory={() => {
                setTurns([]);
                setStatusMessage("Đã xóa danh sách lịch sử hiển thị.");
              }}
            />
          </div>
        </main>
      )}

      {/* VIEW 3: SESSION SUMMARY REPORT (MH05 - PB24) */}
      {activeView === "report" && latestSummary && (
        <SessionReportView
          summary={latestSummary}
          streakCount={currentUser?.streak_count}
          onRetryScenario={() => {
            const target =
              scenarios.find((s) => s.id === latestSummary.scenario_id) ?? activeScenario;
            if (target) {
              handleStartPracticeFromLibrary(target);
            } else {
              setActiveView("library");
            }
          }}
          onBackToLibrary={() => setActiveView("library")}
          onViewHistory={() => setActiveView("history")}
        />
      )}

      {/* VIEW 4: LEARNING HISTORY & PROFILE (MH06 - PB25) */}
      {activeView === "history" && (
        <HistoryAndProfileView
          currentUser={currentUser}
          onRequireLogin={() => {
            setAuthModalMode("login");
            setAuthModalOpen(true);
          }}
          onUserUpdated={setCurrentUser}
          onOpenReport={(summary) => {
            setLatestSummary(summary);
            setActiveView("report");
          }}
        />
      )}

      {/* VIEW 5: ADMIN CONTENT MANAGEMENT PORTAL (MH07 & MH08 - PB26 & PB27) */}
      {activeView === "admin" && (
        <AdminPortalView
          currentUser={currentUser}
          onRequireAdminLogin={() => {
            setAuthModalMode("login");
            setAuthModalOpen(true);
          }}
          onCatalogMutated={() => loadBackendData()}
        />
      )}

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => {
          setCurrentUser(user);
        }}
      />
    </div>
  );
}
