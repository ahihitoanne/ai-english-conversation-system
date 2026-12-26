"use client";


import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  completeSession,
  createSession,
  fetchCurrentUser,
  fetchHealth,
  fetchScenarios,
  fetchSessionSummary,
  fetchTopics,
  getApiBaseUrl,
  getStoredToken,
  logoutUser,
  sendTextTurn,
  transcribeAudio,
  setStoredToken,
} from "@/lib/api";
import { useAudioRecorder } from "@/hooks/useAudioRecorder";
import type {
  ChatTurnResponse,
  HealthResponse,
  Scenario,
  SessionSummary,
  TopicItem,
  TurnLogItem,
  UserProfile,
} from "@/types/chat";
import type { VoiceDraft } from "../practice/TranscriptReview";
import type { LiveSession } from "../practice/LiveConversation";
import type { ActiveView } from "./Navigation";

function parseOptionalPositiveInt(raw: string): { valid: boolean; value: number | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  if (!/^\d+$/.test(trimmed)) return { valid: false, value: null };
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return { valid: false, value: null };
  return { valid: true, value: parsed };
}

export function useWorkspace() {
  const [activeView, showView] = useState<ActiveView>("home");

  // Auth state (US01)
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"login" | "register">("login");

  // Backend & Catalog state (US02, US03)
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [libraryPage, setLibraryPage] = useState(1);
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
  const [draft, setDraft] = useState<VoiceDraft | null>(null);
  const [live, setLive] = useState<LiveSession | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [guided, setGuided] = useState(true);
  const [speakerFilter, setSpeakerFilterState] = useState(true);
  const speakerProfileRef = useRef<number[] | null>(null);
  const setSpeakerFilter = (enabled: boolean) => {
    setSpeakerFilterState(enabled);
    if (!enabled) speakerProfileRef.current = null;
  };
  const [manualFallbackMode, setOffline] = useState(false);
  useEffect(() => {
    try {
      setOffline(localStorage.getItem("vocabtalk-offline") === "true");
    } catch {
      setOffline(true);
    }
  }, []);
  const setManualFallbackMode = (enabled: boolean) => {
    setOffline(enabled);
    try {
      localStorage.setItem("vocabtalk-offline", String(enabled));
    } catch {
      /* Keep the setting in memory when storage is blocked. */
    }
  };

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
  const [lessonId, setLessonId] = useState<number | null>(null);
  const setActiveView = (view: ActiveView, id?: number) => {
    if (view === "lesson") setLessonId(id ?? null);
    const key = view === "report" ? (currentUser ? id ?? latestSummary?.session_id : undefined) : id;
    const url = "#/" + view + (key ? "/" + key : "");
    if (window.location.hash !== url) window.history.pushState(null, "", url);
    showView(view);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    let requested = 0;
    function restoreView() {
      const request = ++requested;
      const [, page, id] = window.location.hash.split("/");
      const allowed = ["home","library","dictionary","practice","history","profile","admin","lesson","report"];
      const target = allowed.includes(page) ? page as ActiveView : "home";
      if (target === "lesson") setLessonId(Number(id));
      if (target === "report" && getStoredToken() && Number.isSafeInteger(Number(id)) && Number(id)>0) {
        setLatestSummary(null);
        fetchSessionSummary(Number(id)).then(summary => {
          if (request === requested && window.location.hash === "#/report/"+id && summary.user_id && summary.status === "completed")
            setLatestSummary(summary);
        }).catch(() => {});
      }
      showView(target);
      window.scrollTo(0, 0);
    }
    restoreView();
    window.addEventListener("popstate", restoreView);
    return () => { requested++; window.removeEventListener("popstate", restoreView); };
  }, []);
  useEffect(() => {
    if (activeView === "practice") return;
    setLive(null);
    if (recorder.status === "recording") recorder.stopRecording();
  }, [activeView, live, recorder.status, recorder.stopRecording]);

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

  // Ignore responses from earlier searches when filters change quickly.
  const catalogRequest = useRef(0);
  const loadBackendData = useCallback(
    async () => {
      const request = ++catalogRequest.current;
      setScenariosLoading(true);
      setScenariosError(null);
      setHealthError(null);

      try {
        const [healthRes, catalog, topicList] = await Promise.all([
          fetchHealth(),
          fetchScenarios(),
          fetchTopics().catch(() => []),
        ]);
        if (request !== catalogRequest.current) return;
        const scenarioList = catalog;
        setHealth(healthRes);
        setScenarios(scenarioList);
        setTopics(topicList);
        setSelectedScenarioId((prev) =>
          prev !== null && scenarioList.some((s) => s.id === prev)
            ? prev
            : (scenarioList[0]?.id ?? null),
        );
      } catch (error) {
        if (request !== catalogRequest.current) return;
        const msg = error instanceof Error ? error.message : String(error);
        setHealth(null);
        setHealthError(msg);
        setScenariosError(
          `Không kết nối được tới Backend (${getApiBaseUrl()}). Hãy chắc chắn dịch vụ FastAPI và PostgreSQL đang chạy.`,
        );
      } finally {
        if (request === catalogRequest.current) setScenariosLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    restoreAuthSession();
  }, [restoreAuthSession]);

  useEffect(() => {
    loadBackendData();
  }, [loadBackendData]);

  const activeScenario = useMemo(
    () => scenarios.find((s) => s.id === selectedScenarioId) ?? null,
    [scenarios, selectedScenarioId],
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
    speakerProfileRef.current = null;
    setLive(null);
    setDraft(null);
    setCurrentUser(null);
    setLatestSummary(null);
    setSessionIdInput("");
    setSessionStartedAt(null);
    setTurns([]);
    if (activeView === "admin" || activeView === "report") {
      setActiveView("library");
    }
  };

  const handleStartPracticeFromLibrary = async (scenario: Scenario, handsFree = false) => {
    setSessionIdInput("");
    setSelectedScenarioId(scenario.id);
    setTurns([]);
    setTurnIndexInput("1");
    setSubmitError(null);
    setSessionError(null);
    window.scrollTo(0, 0);
    setActiveView("practice");

    setIsSubmitting(true);
    try {
      const created = await createSession(scenario.id);
      if (handsFree && !manualFallbackMode) {
        setLive({
          scenario,
          sessionId: created.session_id,
          guided,
          speakerFilter,
          cachedProfile: speakerProfileRef.current,
          onProfileSaved: (p) => {
            speakerProfileRef.current = p;
          },
          turnIndex: 1,
          opening: created.initial_ai_message || scenario.initial_ai_message,
          onTurn: (index, response) => recordTurnResult("mic", index, scenario.id, response),
        });
      }
      setSessionIdInput(String(created.session_id));
      setSessionStartedAt(Date.now());
      setStatusMessage(
        `Đã khởi tạo phiên #${created.session_id} cho kịch bản "${scenario.title}".`,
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
    response: ChatTurnResponse,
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
    setStatusMessage(`Đã nhận phản hồi cho lượt ${turnIndex}. AI trả lời: ${response.ai_reply}`);
  };

  const ensureSyncedSession = async (
    scenarioId: number,
    existingSessionId: number | null,
    resetOnNew = false,
  ): Promise<{ sessionId: number; turnIndex: number; isFresh: boolean }> => {
    if (existingSessionId !== null) {
      try {
        const summary = await fetchSessionSummary(existingSessionId);
        if (summary.status !== "completed" && summary.scenario_id === scenarioId) {
          const nextTurn = (summary.turn_count ?? 0) + 1;
          setTurnIndexInput(String(nextTurn));
          return { sessionId: existingSessionId, turnIndex: nextTurn, isFresh: false };
        }
      } catch {
        // Session missing, unauthorized, or out of sync: start a fresh session cleanly.
      }
    }
    const created = await createSession(scenarioId);
    setSessionIdInput(String(created.session_id));
    setSessionStartedAt(Date.now());
    setTurnIndexInput("1");
    if (resetOnNew) setTurns([]);
    return { sessionId: created.session_id, turnIndex: 1, isFresh: true };
  };

  const startLive = async () => {
    if (!activeScenario || manualFallbackMode || live || isSubmitting || isCompleting) return;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (recorder.status === "recording") {
      recorder.stopRecording();
    }
    if (draft) {
      setDraft(null);
    }
    const params = validateTurnParams();
    if (!params) return;
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const synced = await ensureSyncedSession(params.scenarioId, params.sessionId, true);
      const { sessionId, turnIndex, isFresh } = synced;
      const previous = !isFresh && turnIndex > 1 ? turns[0]?.response : undefined;
      setLive({
        scenario: activeScenario,
        sessionId,
        turnIndex,
        guided,
        speakerFilter,
        cachedProfile: speakerProfileRef.current,
        onProfileSaved: (p) => {
          speakerProfileRef.current = p;
        },
        previous,
        opening: turnIndex === 1 ? activeScenario.initial_ai_message || "" : "",
        onTurn: (index, response) => recordTurnResult("mic", index, params.scenarioId, response),
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Không tạo được phiên.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const reviewAudio = (source: "mic" | "file") => {
    setSubmitError(null);
    const audio = source === "mic" ? recorder.audioBlob : selectedFile;
    const params = validateTurnParams();
    if (!params || !audio || draft || isSubmitting || isCompleting) return;
    const filename = source === "mic" ? recorder.filename : (audio as File).name;
    // Start once per click, even when React replays effects in development.
    const transcription = manualFallbackMode
      ? null
      : transcribeAudio({
          audio,
          filename,
          guided,
          scenarioId: params.scenarioId,
          turnIndex: params.turnIndex,
        });
    setDraft({ ...params, source, audio, transcription });
  };

  const clearSource = (source: VoiceDraft["source"]) => {
    if (source === "mic") recorder.clearRecording();
    else {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const confirmTranscript = async (userText: string, sttMs?: number) => {
    if (!draft) return;
    const { source, scenarioId } = draft;
    const synced = await ensureSyncedSession(scenarioId, draft.sessionId, false);
    const response = await sendTextTurn({
      userText,
      scenarioId,
      sessionId: synced.sessionId,
      turnIndex: synced.turnIndex,
      guided,
      forceFallback: !draft.transcription,
    });
    recordTurnResult(source, synced.turnIndex, scenarioId, {
      ...response,
      stt_ms: sttMs,
      total_ms: response.total_ms == null ? null : response.total_ms + (sttMs ?? 0),
    });
    clearSource(source);
    setDraft(null);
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
      const synced = await ensureSyncedSession(params.scenarioId, params.sessionId, false);
      const response = await sendTextTurn({
        userText: trimmed,
        guided,
        scenarioId: params.scenarioId,
        turnIndex: synced.turnIndex,
        sessionId: synced.sessionId,
        forceFallback: manualFallbackMode,
      });
      recordTurnResult("text", synced.turnIndex, params.scenarioId, response);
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
        "Bạn cần bấm 'Tạo Session' trước khi kết thúc phiên để lưu điểm và báo cáo vào PostgreSQL.",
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
      setSessionIdInput("");
      if (currentUser) {
        const refreshedUser = await fetchCurrentUser().catch(() => currentUser);
        setCurrentUser(refreshedUser);
      }
      setTurns([]);
      setTurnIndexInput("1");
      setDraft(null);
      setTextInput("");
      setActiveView("report", summary.session_id);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsCompleting(false);
    }
  };

  const isAdmin = Boolean(currentUser && (currentUser.is_admin || currentUser.role === "admin"));

  const navigate = (view: ActiveView) => {
    if (view === "practice" && activeView === "lesson" && lessonId && !sessionIdInput) setSelectedScenarioId(lessonId);
    if (view === "home") setLibraryPage(1);
    if (view === "home") setLibraryFilters({ category: "", difficulty: "", search: "" });
    setActiveView(view);
    window.scrollTo(0, 0);
  };

  return {
    activeView,
    lessonId,
    setActiveView,
    currentUser,
    setCurrentUser,
    authModalOpen,
    setAuthModalOpen,
    authModalMode,
    setAuthModalMode,
    health,
    healthError,
    scenarios,
    topics,
    libraryFilters,
    libraryPage, setLibraryPage,
    setLibraryFilters,
    selectedScenarioId,
    setSelectedScenarioId,
    scenariosLoading,
    scenariosError,
    sessionIdInput,
    setSessionIdInput,
    setSessionStartedAt,
    turnIndexInput,
    setTurnIndexInput,
    sessionError,
    setSessionError,
    turnIndexError,
    setTurnIndexError,
    draft,
    setDraft,
    live,
    setLive,
    manualOpen,
    setManualOpen,
    guided,
    setGuided,
    speakerFilter,
    setSpeakerFilter,
    manualFallbackMode,
    setManualFallbackMode,
    selectedFile,
    setSelectedFile,
    textInput,
    setTextInput,
    textError,
    setTextError,
    isSubmitting,
    isCompleting,
    submitError,
    statusMessage,
    setStatusMessage,
    turns,
    setTurns,
    latestSummary,
    setLatestSummary,
    sessionInputRef,
    turnInputRef,
    textAreaRef,
    fileInputRef,
    recorder,
    loadBackendData,
    activeScenario,
    achievedGoalsSet,
    usedVocabWords,
    handleLogout,
    handleStartPracticeFromLibrary,
    startLive,
    reviewAudio,
    clearSource,
    confirmTranscript,
    handleTextSubmit,
    handleTextareaKeyDown,
    handleUseHint,
    handleCreateSession,
    handleCompleteSession,
    isAdmin,
    navigate,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;
