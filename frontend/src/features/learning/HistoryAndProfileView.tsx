"use client";

import { englishSpeech } from "@/lib/beginnerGuide";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  changeUserPassword,
  fetchMySessions,
  fetchSessionHistory,
  updateUserProfile,
} from "@/lib/api";
import { toast } from "../workspace/ToastProvider";
import { parseBetterPhrasing } from "@/lib/feedback";
import type { CefrLevel, SessionSummary, TurnHistoryItem, UserProfile } from "@/types/chat";

interface HistoryAndProfileViewProps {
  subTab: "history" | "profile";
  setSubTab: (page: "history" | "profile") => void;
  currentUser: UserProfile | null;
  onRequireLogin: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onOpenReport: (summary: SessionSummary) => void;
}

const PAGE_SIZE = 10;
const LEVELS: CefrLevel[] = ["A1", "A2", "B1", "B2", "C1"];

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function HistoryAndProfileView({
  subTab, setSubTab,
  currentUser,
  onRequireLogin,
  onUserUpdated,
  onOpenReport,
}: HistoryAndProfileViewProps) {


  // History state
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [scenarioFilter, setScenarioFilter] = useState("");
  const [page, setPage] = useState(1);

  // Transcript detail modal
  const transcriptDialogRef = useRef<HTMLDialogElement | null>(null);
  const [activeSession, setActiveSession] = useState<SessionSummary | null>(null);
  const [transcriptTurns, setTranscriptTurns] = useState<TurnHistoryItem[]>([]);
  const [loadingTranscript, setLoadingTranscript] = useState(false);
  const [transcriptError, setTranscriptError] = useState<string | null>(null);

  // Profile form state
  const [fullName, setFullName] = useState(currentUser?.full_name || "");
  const [level, setLevel] = useState<string>(currentUser?.level || "B1");
  const [profileStatus, setProfileStatus] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwdStatus, setPwdStatus] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  useEffect(() => {
    setFullName(currentUser?.full_name || "");
    setLevel(currentUser?.level || "B1");
  }, [currentUser]);

  const loadSessions = useCallback(async () => {
    if (!currentUser) return;
    setLoadingSessions(true);
    setSessionsError(null);
    try {
      const list = await fetchMySessions();
      setSessions(list);
      setPage(1);
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingSessions(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentUser) {
      loadSessions();
    } else {
      setSessions([]);
    }
  }, [currentUser, loadSessions]);

  const handleOpenTranscript = async (summary: SessionSummary) => {
    setActiveSession(summary);
    setTranscriptTurns([]);
    setTranscriptError(null);
    setLoadingTranscript(true);
    const dlg = transcriptDialogRef.current;
    if (dlg && !dlg.open) {
      dlg.showModal();
    }
    try {
      const list = await fetchSessionHistory(summary.session_id);
      setTranscriptTurns(list);
    } catch (err) {
      setTranscriptError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingTranscript(false);
    }
  };

  const handleCloseTranscript = () => {
    const dlg = transcriptDialogRef.current;
    if (dlg && dlg.open) {
      dlg.close();
    }
    setActiveSession(null);
  };

  const speakEnglish = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const cleaned = englishSpeech(text);
    if (!cleaned) return;
    const ut = new SpeechSynthesisUtterance(cleaned);
    ut.lang = "en-US";
    window.speechSynthesis.speak(ut);
  };

  const handleSaveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setProfileStatus(null);
    setProfileError(null);
    if (!fullName.trim()) {
      setProfileError("Họ và tên không được để trống.");
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await updateUserProfile({
        full_name: fullName.trim(),
        level,
      });
      onUserUpdated(updated);
      setProfileStatus("Đã cập nhật hồ sơ cá nhân thành công!");
      toast.success("Cập nhật hồ sơ thành công!", `${updated.full_name} · Trình độ ${updated.level}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setProfileError(msg);
      toast.error("Cập nhật hồ sơ thất bại", msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPwdStatus(null);
    setPwdError(null);
    if (!currentPassword) {
      setPwdError("Vui lòng nhập mật khẩu hiện tại.");
      return;
    }
    if (newPassword.length < 8) {
      setPwdError("Mật khẩu mới phải có tối thiểu 8 ký tự.");
      return;
    }
    setSavingPwd(true);
    try {
      await changeUserPassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setPwdStatus("Đổi mật khẩu thành công!");
      toast.success("Đổi mật khẩu thành công!", "Hãy sử dụng mật khẩu mới cho lần đăng nhập sau.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPwdError(msg);
      toast.error("Đổi mật khẩu thất bại", msg);
    } finally {
      setSavingPwd(false);
    }
  };

  if (!currentUser) {
    return (
      <section className="surface-card p-6 sm:p-8 text-center space-y-4">
        <h2 className="text-xl font-bold">{subTab === "history" ? "Lịch sử luyện nói" : "Hồ sơ cá nhân"}</h2>
        <p className="text-sm max-w-xl mx-auto" style={{ color: "var(--text-muted)" }}>
          Đăng nhập để xem lại hội thoại, theo dõi các buổi luyện và cập nhật hồ sơ.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="tap-target rounded-md px-5 py-2.5 text-sm font-semibold"
          style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
        >
          Đăng nhập / Tạo tài khoản ngay
        </button>
      </section>
    );
  }

  const distinctScenarios = Array.from(
    new Set(
      sessions
        .map((s) => s.scenario_title || `Kịch bản #${s.scenario_id ?? "?"}`)
        .filter(Boolean)
    )
  );

  const filteredSessions = scenarioFilter
    ? sessions.filter(
        (s) => (s.scenario_title || `Kịch bản #${s.scenario_id ?? "?"}`) === scenarioFilter
      )
    : sessions;

  const totalPages = Math.max(1, Math.ceil(filteredSessions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedSessions = filteredSessions.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  return (
    <div className="space-y-6">
      <section className="surface-card p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">{subTab === "history" ? "Lịch sử luyện nói" : "Hồ sơ cá nhân"}</h2>
            <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
              Tài khoản: <strong>{currentUser.email}</strong> · Trình độ{" "}
              <strong>{currentUser.level}</strong> · Đã luyện{" "}
              <strong>🔥 {currentUser.streak_count} phiên</strong>
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Chuyển tab lịch sử và hồ sơ"
            className="flex border-b"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              role="tab"
              id="mh06-tab-history"
              aria-selected={subTab === "history"}
              onClick={() => setSubTab("history")}
              className="tab-btn tap-target px-4 py-2 text-sm font-semibold"
            >
              Lịch sử luyện tập ({sessions.length})
            </button>
            <button
              type="button"
              role="tab"
              id="mh06-tab-profile"
              aria-selected={subTab === "profile"}
              onClick={() => setSubTab("profile")}
              className="tab-btn tap-target px-4 py-2 text-sm font-semibold"
            >
              Hồ sơ &amp; Đổi mật khẩu
            </button>
          </div>
        </div>

        <div role="tabpanel" aria-labelledby="mh06-tab-history" hidden={subTab !== "history"}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1 min-w-[240px]">
                <label htmlFor="history-scenario-filter" className="block text-sm font-medium">
                  Lọc theo kịch bản đã luyện
                </label>
                <select
                  id="history-scenario-filter"
                  value={scenarioFilter}
                  onChange={(e) => {
                    setScenarioFilter(e.target.value);
                    setPage(1);
                  }}
                  className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
                >
                  <option value="">Tất cả kịch bản ({sessions.length})</option>
                  {distinctScenarios.map((title) => (
                    <option key={title} value={title}>
                      {title}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={loadSessions}
                disabled={loadingSessions}
                className="tap-target rounded-md border px-4 py-2 text-sm font-medium"
                style={{ borderColor: "var(--border)" }}
              >
                {loadingSessions ? "Đang tải..." : "Làm mới danh sách"}
              </button>
            </div>

            {sessionsError && (
              <div
                role="alert"
                className="rounded-md p-3 text-sm"
                style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger-text)" }}
              >
                {sessionsError}
              </div>
            )}

            {!loadingSessions && filteredSessions.length === 0 ? (
              <div className="surface-muted p-6 text-center text-sm" style={{ color: "var(--text-muted)" }}>
                Chưa có phiên luyện tập nào được lưu cho tài khoản này. Hãy chọn kịch bản trong Thư viện và bấm &ldquo;Kết thúc phiên&rdquo; sau khi luyện nói!
              </div>
            ) : (
              <>
                <div
                  className="table-wrapper"
                  tabIndex={0}
                  role="region"
                  aria-labelledby="history-table-caption"
                >
                  <table className="text-sm">
                    <caption id="history-table-caption" className="text-left font-semibold p-3">
                      Danh sách phiên luyện tập (hiển thị tối đa 10 phiên/trang)
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" className="p-3 text-left">
                          Phiên &amp; Thời gian
                        </th>
                        <th scope="col" className="p-3 text-left">
                          Kịch bản
                        </th>
                        <th scope="col" className="p-3 text-left">
                          Thời lượng / Lượt
                        </th>
                        <th scope="col" className="p-3 text-left">
                          Điểm năng lực
                        </th>
                        <th scope="col" className="p-3 text-left">
                          Thao tác
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedSessions.map((s) => (
                        <tr key={s.session_id}>
                          <th
                            scope="row"
                            className="p-3 text-left font-semibold border-t align-top"
                            style={{ borderColor: "var(--border)" }}
                          >
                            <div>#{s.session_id}</div>
                            <div className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>
                              {formatDateTime(s.completed_at || s.created_at)}
                            </div>
                          </th>
                          <td className="p-3 border-t align-top" style={{ borderColor: "var(--border)" }}>
                            <div className="font-semibold">
                              {s.scenario_title || `Kịch bản #${s.scenario_id ?? "—"}`}
                            </div>
                            <span
                              className="inline-block mt-1 rounded px-2 py-0.5 text-xs font-medium"
                              style={{
                                backgroundColor:
                                  s.status === "completed" ? "var(--ok-bg)" : "var(--surface-muted)",
                                color: s.status === "completed" ? "var(--ok-text)" : "var(--text-muted)",
                              }}
                            >
                              {s.status === "completed" ? "Đã hoàn thành" : "Đang dở dang"}
                            </span>
                          </td>
                          <td className="p-3 border-t align-top" style={{ borderColor: "var(--border)" }}>
                            <div>{formatDuration(s.duration_seconds)}</div>
                            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                              {s.turn_count} lượt nói
                            </div>
                          </td>
                          <td className="p-3 border-t align-top text-xs space-y-0.5" style={{ borderColor: "var(--border)" }}>
                            <div>Mục tiêu: <strong>{s.completion_rate}%</strong></div>
                            <div>
                              Từ vựng: <strong>{s.vocabulary_score}</strong> · Ngữ pháp:{" "}
                              <strong>{s.grammar_score}</strong> · Phản xạ:{" "}
                              <strong>{s.fluency_score}</strong>
                            </div>
                          </td>
                          <td className="p-3 border-t align-top" style={{ borderColor: "var(--border)" }}>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenTranscript(s)}
                                className="rounded-md border px-2.5 py-1.5 text-xs font-semibold"
                                style={{ borderColor: "var(--border)" }}
                              >
                                Xem hội thoại
                              </button>
                              <button
                                type="button"
                                disabled={s.status !== "completed"} title={s.status === "completed" ? "Xem báo cáo" : "Phiên chưa kết thúc"} onClick={() => onOpenReport(s)}
                                className="rounded-md px-2.5 py-1.5 text-xs font-semibold"
                                style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
                              >
                                Báo cáo Radar
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {totalPages > 1 && (
                  <div className="flex items-center justify-between gap-2 text-sm pt-1">
                    <span style={{ color: "var(--text-muted)" }}>
                      Trang {safePage} / {totalPages} ({filteredSessions.length} phiên)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="rounded-md border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                        style={{ borderColor: "var(--border)" }}
                      >
                        Trang trước
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="rounded-md border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                        style={{ borderColor: "var(--border)" }}
                      >
                        Trang sau
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div role="tabpanel" aria-labelledby="mh06-tab-profile" hidden={subTab !== "profile"}>
          <div className="grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleSaveProfile}
              aria-labelledby="profile-form-heading"
              className="surface-muted p-4 sm:p-5 space-y-4"
            >
              <h3 id="profile-form-heading" className="text-base font-bold">
                Thông tin cá nhân
              </h3>

              <div className="space-y-1">
                <label htmlFor="profile-email" className="block text-sm font-medium">
                  Email đăng nhập (chỉ đọc)
                </label>
                <input
                  id="profile-email"
                  name="email"
                  type="email"
                  readOnly
                  value={currentUser.email}
                  className="tap-target w-full rounded-md border px-3 py-2 text-sm opacity-75 surface-card"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="profile-fullname" className="block text-sm font-medium">
                  Họ và tên hiển thị <span aria-hidden="true">*</span>
                </label>
                <input
                  id="profile-fullname"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-card"
                />
              </div>

              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">Trình độ mục tiêu CEFR</legend>
                <div className="flex flex-wrap gap-2">
                  {LEVELS.map((lvl) => (
                    <label
                      key={lvl}
                      htmlFor={`profile-lvl-${lvl}`}
                      className="surface-card flex items-center gap-1.5 px-3 py-2 text-sm cursor-pointer"
                    >
                      <input
                        id={`profile-lvl-${lvl}`}
                        type="radio"
                        name="profile_level"
                        value={lvl}
                        checked={level === lvl}
                        onChange={() => setLevel(lvl)}
                      />
                      <span className="font-semibold">{lvl}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {profileError && (
                <p role="alert" className="text-xs font-semibold" style={{ color: "var(--danger-text)" }}>
                  {profileError}
                </p>
              )}
              {profileStatus && (
                <p role="status" className="text-xs font-semibold" style={{ color: "var(--ok-text)" }}>
                  {profileStatus}
                </p>
              )}

              <button
                type="submit"
                disabled={savingProfile}
                className="tap-target rounded-md px-5 py-2 text-sm font-semibold disabled:opacity-60"
                style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
              >
                {savingProfile ? "Đang lưu..." : "Lưu thay đổi hồ sơ"}
              </button>
            </form>

            <form
              onSubmit={handleChangePassword}
              aria-labelledby="password-form-heading"
              className="surface-muted p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 id="password-form-heading" className="text-base font-bold">
                  Đổi mật khẩu bảo mật
                </h3>
                <button
                  type="button"
                  aria-pressed={showPasswords}
                  onClick={() => setShowPasswords((v) => !v)}
                  className="text-xs font-medium underline"
                  style={{ color: "var(--accent)" }}
                >
                  {showPasswords ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                </button>
              </div>

              <div className="space-y-1">
                <label htmlFor="pwd-current" className="block text-sm font-medium">
                  Mật khẩu hiện tại <span aria-hidden="true">*</span>
                </label>
                <input
                  id="pwd-current"
                  name="current_password"
                  type={showPasswords ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-card"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="pwd-new" className="block text-sm font-medium">
                  Mật khẩu mới (tối thiểu 8 ký tự) <span aria-hidden="true">*</span>
                </label>
                <input
                  id="pwd-new"
                  name="new_password"
                  type={showPasswords ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-card"
                />
              </div>

              {pwdError && (
                <p role="alert" className="text-xs font-semibold" style={{ color: "var(--danger-text)" }}>
                  {pwdError}
                </p>
              )}
              {pwdStatus && (
                <p role="status" className="text-xs font-semibold" style={{ color: "var(--ok-text)" }}>
                  {pwdStatus}
                </p>
              )}

              <button
                type="submit"
                disabled={savingPwd}
                className="tap-target rounded-md px-5 py-2 text-sm font-semibold disabled:opacity-60"
                style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
              >
                {savingPwd ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
              </button>
            </form>
          </div>
        </div>
      </section>

      <dialog
        ref={transcriptDialogRef}
        aria-labelledby="transcript-modal-title"
        onClose={() => setActiveSession(null)}
      >
        <div className="p-5 sm:p-6 space-y-4 max-h-[85vh] overflow-y-auto">
          <div className="flex items-start justify-between gap-3 border-b pb-3" style={{ borderColor: "var(--border)" }}>
            <div>
              <h1 id="transcript-modal-title" className="text-lg font-bold">
                Chi tiết Hội thoại — Phiên #{activeSession?.session_id}
              </h1>
              <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
                {activeSession?.scenario_title || "Kịch bản luyện nói"} ·{" "}
                {formatDateTime(activeSession?.completed_at || activeSession?.created_at)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloseTranscript}
              autoFocus
              className="tap-target rounded-md border px-3 py-1.5 text-sm font-medium"
              style={{ borderColor: "var(--border)" }}
            >
              Đóng
            </button>
          </div>

          {loadingTranscript && <p className="text-sm">Đang tải nội dung hội thoại...</p>}
          {transcriptError && (
            <p role="alert" className="text-sm" style={{ color: "var(--danger-text)" }}>
              {transcriptError}
            </p>
          )}

          {!loadingTranscript && !transcriptError && transcriptTurns.length === 0 && (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Phiên này chưa có lượt hội thoại nào được lưu.
            </p>
          )}

          <ol className="space-y-3">
            {transcriptTurns.map((t) => {
              const parsed = parseBetterPhrasing(t.better_phrasing);
              return (
                <li key={t.id} className="surface-muted p-3.5 space-y-2 text-sm">
                  <div className="flex items-center justify-between text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                    <span>Lượt #{t.turn_index}</span>
                    {typeof t.latency_ms === "number" && <span>{t.latency_ms.toFixed(0)} ms</span>}
                  </div>
                  <p>
                    <strong>Bạn:</strong> <span lang="en">{t.user_text}</span>
                  </p>
                  <div className="flex items-start justify-between gap-2">
                    <p>
                      <strong>AI:</strong> <span lang="en">{t.ai_reply}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => speakEnglish(t.ai_reply)}
                      className="rounded border px-2 py-1 text-xs shrink-0"
                      style={{ borderColor: "var(--border)" }}
                    >
                      Nghe
                    </button>
                  </div>
                  {parsed && (
                    <div
                      className="rounded-md p-2.5 text-xs space-y-1"
                      style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
                    >
                      <p className="font-semibold" lang="en">
                        Better Phrasing: {parsed.suggestedPart}
                      </p>
                      {parsed.explanationPart && <p>Giải thích: {parsed.explanationPart}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </dialog>
    </div>
  );
}
