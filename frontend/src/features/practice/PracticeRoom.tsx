import { useRef } from "react";
import { BookOpen, Settings, Target } from "lucide-react";
import { vi } from "@/lib/scenarioGuide";
import { ConversationPreview } from "./ConversationPreview";
import { PracticeSettings } from "../workspace/PracticeSettings";
import { MAX_RECORDING_SECONDS } from "@/hooks/useAudioRecorder";
import type { Workspace } from "../workspace/useWorkspace";
import { TranscriptReview } from "@/features/practice/TranscriptReview";
import { LiveConversation } from "@/features/practice/LiveConversation";
import { ResultPanel } from "@/features/practice/ResultPanel";
import { PracticeProgress } from "../practice/PracticeProgress";
import { ScenarioSelector } from "@/features/practice/ScenarioSelector";

function formatTimer(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function PracticeRoom({ workspace }: { workspace: Workspace }) {
  const {
    scenarios,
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
    sessionInputRef,
    turnInputRef,
    textAreaRef,
    fileInputRef,
    recorder,
    loadBackendData,
    activeScenario,
    achievedGoalsSet,
    usedVocabWords,
    startLive,
    reviewAudio,
    clearSource,
    confirmTranscript,
    handleTextSubmit,
    handleTextareaKeyDown,
    handleUseHint,
    handleCreateSession,
    handleCompleteSession,
  } = workspace;
  const topAudioTools = (
    <div className="space-y-2.5">
      <div className="vt-audio-bar">
        <div className="vt-audio-pane">
          <div className="vt-audio-head">
            <h3>Ghi âm bằng micro</h3>
            <span className="vt-timer-pill">
              {formatTimer(recorder.elapsedMs)} / 00:{MAX_RECORDING_SECONDS}
            </span>
          </div>

          <div className="vt-audio-actions">
            {recorder.status === "preparing" ? (
              <button type="button" disabled className="vt-btn-teal tap-target">
                Đang mở micro...
              </button>
            ) : recorder.status !== "recording" ? (
              <button
                type="button"
                onClick={recorder.startRecording}
                disabled={isSubmitting || !!live}
                className="vt-btn-teal tap-target"
              >
                Bắt đầu ghi âm
              </button>
            ) : (
              <button
                type="button"
                onClick={recorder.stopRecording}
                className="vt-btn-red tap-target"
              >
                Dừng ghi âm (Đang thu...)
              </button>
            )}

            {recorder.audioBlob && recorder.status !== "recording" && (
              <>
                <button
                  type="button"
                  onClick={() => reviewAudio("mic")}
                  disabled={
                    isSubmitting ||
                    isCompleting ||
                    recorder.status === "preparing" ||
                    selectedScenarioId === null
                  }
                  className="vt-btn-soft tap-target"
                >
                  {manualFallbackMode ? "Nghe & nhập lời" : "Nhận dạng & xem lại"}
                </button>
                <button
                  type="button"
                  onClick={recorder.clearRecording}
                  disabled={isSubmitting}
                  className="vt-btn-soft tap-target"
                  style={{ color: "#475569", borderColor: "#cbd5e1" }}
                >
                  Xóa
                </button>
              </>
            )}
          </div>

          {recorder.status === "recording" && (
            <p className="text-xs" style={{ color: "#b91c1c", fontWeight: 600 }}>
              Micro đang thu — Nói xong bấm &ldquo;Dừng ghi âm&rdquo;.
            </p>
          )}

          {recorder.errorMessage && (
            <p role="alert" className="text-xs" style={{ color: "#b91c1c", fontWeight: 600 }}>
              {recorder.errorMessage}
            </p>
          )}

          {recorder.audioUrl && (
            <audio key={recorder.audioUrl} controls src={recorder.audioUrl} className="w-full" />
          )}
        </div>

        <div className="vt-audio-pane is-upload">
          <div className="vt-audio-head">
            <h3>Tải lên tệp âm thanh</h3>
          </div>
          <label htmlFor="audio-file-input" className="text-xs" style={{ color: "#3b5d8c" }}>
            Chọn file (mp3, wav, m4a, webm...)
          </label>
          <div className="vt-upload-row">
            <input
              ref={fileInputRef}
              id="audio-file-input"
              type="file"
              accept="audio/*"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="vt-file-input"
            />
            <button
              type="button"
              onClick={() => reviewAudio("file")}
              disabled={
                !selectedFile ||
                isSubmitting ||
                isCompleting ||
                recorder.status === "recording" ||
                recorder.status === "preparing" ||
                selectedScenarioId === null
              }
              className="vt-btn-blue tap-target"
            >
              {manualFallbackMode ? "Nghe & nhập" : "Nhận dạng tệp"}
            </button>
          </div>
        </div>
      </div>

      {isSubmitting && (
        <div
          style={{
            border: "1.5px solid #bfdbfe",
            background: "#eff6ff",
            borderRadius: "8px",
            padding: "8px 12px",
          }}
        >
          <p className="text-xs" style={{ color: "#1d4ed8", fontWeight: 600 }}>
            Đang xử lý giọng nói &amp; sinh phản hồi AI...
          </p>
          <progress aria-label="Đang chờ phản hồi từ Backend" className="w-full" />
        </div>
      )}

      {draft && (
        <TranscriptReview
          draft={draft}
          onConfirm={confirmTranscript}
          onCancel={() => setDraft(null)}
          onRetry={() => {
            setDraft(null);
            clearSource(draft.source);
            if (draft.source === "mic") void recorder.startRecording();
            else fileInputRef.current?.click();
          }}
        />
      )}

      {submitError && (
        <div
          role="alert"
          style={{
            borderRadius: "8px",
            border: "1.5px solid #fecaca",
            padding: "10px 12px",
            fontSize: "13.5px",
            fontWeight: 500,
            backgroundColor: "var(--danger-bg)",
            color: "var(--danger-text)",
          }}
        >
          {submitError}
        </div>
      )}
    </div>
  );

  const inlineChatComposer = (
    <form onSubmit={handleTextSubmit} noValidate id="input-heading" className="vt-chat-composer">
      <label htmlFor="text-input" className="sr-only">
        Câu muốn nói với AI
      </label>
      <div className="vt-chat-row">
        <textarea
          ref={textAreaRef}
          id="text-input"
          name="user_text"
          rows={1}
          required
          value={textInput}
          onChange={(e) => {
            setTextInput(e.target.value);
            if (textError) setTextError(null);
          }}
          onKeyDown={handleTextareaKeyDown}
          aria-invalid={textError ? "true" : undefined}
          aria-describedby={textError ? "text-input-error text-input-hint" : "text-input-hint"}
          placeholder="Nhập câu tiếng Anh hoặc hỏi bằng tiếng Việt... (Enter để gửi)"
          className="vt-chat-input"
        />
        <button type="submit" disabled={isSubmitting} className="vt-btn-teal tap-target">
          Gửi
        </button>
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: "6px",
          fontSize: "12px",
          color: "#53616e",
        }}
      >
        <span id="text-input-hint">Enter gửi nhanh · Shift+Enter xuống dòng</span>
        {textError && (
          <span id="text-input-error" style={{ color: "#b91c1c", fontWeight: 600 }}>
            {textError}
          </span>
        )}
      </div>
    </form>
  );

  const sessionFooter = (
    <div className="vt-session-footer">
      <div role="note" className="vt-privacy-bar">
        <strong>Lưu ý riêng tư:</strong> Chỉ lưu văn bản (không lưu file ghi âm). Không đọc/nhập
        SĐT, CCCD, mật khẩu.
      </div>
      <details open={!!sessionError || !!turnIndexError || undefined} className="vt-session-meta">
        <summary className="cursor-pointer font-semibold text-[#475569] hover:text-[#0f172a]">
          Thông số phiên {sessionIdInput ? `(#${sessionIdInput} · Lượt ${turnIndexInput})` : "(tự động tạo khi gửi)"}
        </summary>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="session-id" className="text-xs font-semibold">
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
                placeholder="Tự động tạo khi gửi"
                className="tap-target w-full rounded-md border px-3 py-1.5 text-xs surface-muted"
              />
              <button
                type="button"
                onClick={handleCreateSession}
                disabled={isSubmitting || selectedScenarioId === null}
                className="tap-target shrink-0 rounded-md border bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
                style={{ borderColor: "var(--border)" }}
              >
                Tạo mới
              </button>
            </div>
            <span id="session-id-help" className="text-[11px] text-[#64748b]">
              Dùng chung giữa Luyện từng lượt và Bật mic luyện nói.
            </span>
            {sessionError && (
              <span id="session-id-error" className="text-xs font-medium text-[#b91c1c]">
                {sessionError}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="turn-index" className="text-xs font-semibold">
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
                className="tap-target w-full rounded-md border px-3 py-1.5 text-xs surface-muted"
              />
              <button
                type="button"
                onClick={() => setTurnIndexInput("1")}
                className="tap-target shrink-0 rounded-md border bg-white px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: "var(--border)" }}
              >
                Về 1
              </button>
            </div>
            {turnIndexError && (
              <span id="turn-index-error" className="text-xs font-medium text-[#b91c1c]">
                {turnIndexError}
              </span>
            )}
          </div>
        </div>
      </details>
      <div role="status" aria-live="polite" className="visually-hidden">
        {statusMessage}
      </div>
    </div>
  );

  const settingsDialogRef = useRef<HTMLDialogElement | null>(null);
  const scenarioDialogRef = useRef<HTMLDialogElement | null>(null);
  const progressDialogRef = useRef<HTMLDialogElement | null>(null);

  const openModal = (ref: React.RefObject<HTMLDialogElement | null>) => {
    const dlg = ref.current;
    if (dlg && !dlg.open) dlg.showModal();
  };
  const closeModal = (ref: React.RefObject<HTMLDialogElement | null>) => {
    ref.current?.close();
  };

  return (
    <main className="vt-practice-shell">
      {live && <LiveConversation session={live} onClose={() => setLive(null)} />}

      <div className="vt-practice-toolbar" role="toolbar" aria-label="Tiện ích phòng luyện">
        <button
          type="button"
          className="vt-tool-pill is-settings"
          onClick={() => openModal(settingsDialogRef)}
        >
          <Settings size={17} />
          <span>Cài đặt</span>
        </button>

        <button
          type="button"
          className="vt-tool-pill is-scenario"
          onClick={() => openModal(scenarioDialogRef)}
        >
          <BookOpen size={17} />
          <span>Đổi bài</span>
          {activeScenario && (
            <span className="vt-tool-badge">{vi(activeScenario.title)}</span>
          )}
        </button>

        {activeScenario && (
          <button
            type="button"
            className="vt-tool-pill is-progress"
            onClick={() => openModal(progressDialogRef)}
          >
            <Target size={17} />
            <span>Nhiệm vụ &amp; Từ vựng</span>
            <span className="vt-tool-badge">
              {achievedGoalsSet.size}/{activeScenario.goals?.length ?? 0}
            </span>
          </button>
        )}

        {manualFallbackMode && (
          <span
            style={{
              fontSize: "12.5px",
              fontWeight: 600,
              color: "#b91c1c",
              background: "#fee2e2",
              border: "1px solid #fecaca",
              borderRadius: "999px",
              padding: "4px 10px",
            }}
          >
            Chế độ câu mẫu (tắt trong Cài đặt để bật mic)
          </span>
        )}
      </div>

      {/* Modal: Cài đặt */}
      <dialog
        ref={settingsDialogRef}
        className="vt-tool-dialog"
        onClick={(e) => {
          if (e.target === settingsDialogRef.current) closeModal(settingsDialogRef);
        }}
      >
        <div className="vt-tool-dialog-head">
          <h2>
            <Settings size={18} /> Cài đặt phòng luyện
          </h2>
          <button type="button" className="vt-tool-close" onClick={() => closeModal(settingsDialogRef)}>
            Đóng
          </button>
        </div>
        <div className="vt-tool-dialog-body">
          <div className="vt-settings">
            <fieldset>
              <label>
                <input
                  type="checkbox"
                  checked={workspace.guided}
                  onChange={(e) => workspace.setGuided(e.target.checked)}
                  disabled={isSubmitting || manualFallbackMode}
                />
                <span>Song ngữ Anh – Việt</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={workspace.speakerFilter}
                  onChange={(e) => workspace.setSpeakerFilter(e.target.checked)}
                  disabled={isSubmitting || manualFallbackMode}
                />
                <span>Chỉ nhận giọng của tôi</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={manualFallbackMode}
                  onChange={(e) => workspace.setManualFallbackMode(e.target.checked)}
                  disabled={isSubmitting || !!live}
                />
                <span>Luyện với câu mẫu (không dùng AI)</span>
              </label>
              <p>
                Mic gửi âm thanh đến Gemini Live hoặc Groq Whisper. Khi bật lọc giọng, đọc mẫu
                4–6 giây một lần cho phiên hiện tại.
              </p>
            </fieldset>
          </div>
        </div>
      </dialog>

      {/* Modal: Đổi bài */}
      <dialog
        ref={scenarioDialogRef}
        className="vt-tool-dialog"
        onClick={(e) => {
          if (e.target === scenarioDialogRef.current) closeModal(scenarioDialogRef);
        }}
      >
        <div className="vt-tool-dialog-head">
          <h2>
            <BookOpen size={18} /> Chọn / Đổi bài luyện
          </h2>
          <button type="button" className="vt-tool-close" onClick={() => closeModal(scenarioDialogRef)}>
            Đóng
          </button>
        </div>
        <div className="vt-tool-dialog-body">
          <ScenarioSelector
            scenarios={scenarios}
            selectedId={selectedScenarioId}
            isLoading={scenariosLoading}
            loadError={scenariosError}
            onSelect={(id) => {
              closeModal(scenarioDialogRef);
              if (id === selectedScenarioId) return;
              setSessionIdInput("");
              setSessionStartedAt(null);
              setSelectedScenarioId(id);
              setTurns([]);
              setTurnIndexInput("1");
            }}
            onRetry={() => loadBackendData()}
          />
        </div>
      </dialog>

      {/* Modal: Nhiệm vụ & Từ vựng */}
      <dialog
        ref={progressDialogRef}
        className="vt-tool-dialog"
        onClick={(e) => {
          if (e.target === progressDialogRef.current) closeModal(progressDialogRef);
        }}
      >
        <div className="vt-tool-dialog-head">
          <h2>
            <Target size={18} /> Nhiệm vụ &amp; Phao cứu sinh từ vựng
          </h2>
          <button type="button" className="vt-tool-close" onClick={() => closeModal(progressDialogRef)}>
            Đóng
          </button>
        </div>
        <div className="vt-tool-dialog-body">
          {activeScenario && (
            <PracticeProgress
              activeScenario={activeScenario}
              achievedGoalsSet={achievedGoalsSet}
              usedVocabWords={usedVocabWords}
            />
          )}
        </div>
      </dialog>

      <div className="min-w-0 vt-result-column">
        <ResultPanel
          onLibrary={() => workspace.navigate("library")}
          preview={activeScenario ? (
            <ConversationPreview
              key={activeScenario.id}
              scenario={activeScenario}
              response={turns[0]?.response}
              live={!manualFallbackMode}
              busy={isSubmitting || isCompleting || recorder.status === "recording" || recorder.status === "preparing"}
              topTools={topAudioTools}
              chatComposer={inlineChatComposer}
              extraActions={
                sessionIdInput.trim() ? (
                  <button
                    type="button"
                    onClick={handleCompleteSession}
                    disabled={isCompleting || isSubmitting}
                    className="vt-btn"
                    style={{
                      backgroundColor: "var(--ok-bg)",
                      color: "var(--ok-text)",
                      borderColor: "#106548",
                    }}
                  >
                    {isCompleting ? "Đang tổng kết..." : "Kết thúc & Xem báo cáo"}
                  </button>
                ) : undefined
              }
              footerNote={sessionFooter}
              onLive={startLive}
            />
          ) : (
            <p className="p-5">{scenariosLoading ? "Đang tải bài…" : "Chọn một bài trong thư viện để luyện nói."}</p>
          )}
          handsFree={!!live}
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
  );
}
