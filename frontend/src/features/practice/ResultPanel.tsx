"use client";

import { englishSpeech } from "@/lib/beginnerGuide";
import { ArrowRight, AudioLines } from "lucide-react";
import { vi } from "@/lib/scenarioGuide";
import { useCallback, useEffect, useState } from "react";
import { parseBetterPhrasing } from "@/lib/feedback";
import type { TurnLogItem } from "@/types/chat";

interface ResultPanelProps {
  preview: React.ReactNode;
  manualComposer?: React.ReactNode;
  onLibrary: () => void;
  handsFree?: boolean;
  turns: TurnLogItem[];
  onUseHint: (hint: string) => void;
  onClearHistory: () => void;
  manualFallbackMode?: boolean;
  onToggleFallbackMode?: (enabled: boolean) => void;
}

const SOURCE_LABELS: Record<TurnLogItem["source"], string> = {
  mic: "Ghi âm Mic",
  file: "Upload Audio",
  text: "Nhập Text",
};

function formatMs(value?: number | null): string {
  if (value === null || value === undefined) return "Không áp dụng (—)";
  return `${value.toFixed(2)} ms`;
}

export function ResultPanel({
  preview,
  manualComposer,
  onLibrary,
  turns,
  onUseHint,
  onClearHistory,
  manualFallbackMode = false,
  handsFree = false,
  onToggleFallbackMode,
}: ResultPanelProps) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const latestTurn = turns[0] ?? null;

  const stopSpeech = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!handsFree) stopSpeech();
  }, [latestTurn?.id, stopSpeech, handsFree]);

  useEffect(() => {
    if (!handsFree && latestTurn) {
      document.querySelector(".vt-results .vt-dialogue")?.scrollIntoView({ block: "nearest" });
    }
  }, [latestTurn, handsFree]);

  const speakEnglishText = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    if (isSpeaking) {
      stopSpeech();
      return;
    }
    window.speechSynthesis.cancel();
    // Phát âm tiếng Anh tự nhiên, bỏ qua phần giải nghĩa tiếng Việt trong ngoặc
    const speechText = englishSpeech(text);
    if (!speechText) return;
    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.lang = "en-US";
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const parsedPhrasing = parseBetterPhrasing(latestTurn?.response.better_phrasing);

  return (
    <section className="vt-board vt-results" aria-labelledby="result-heading">
      <div className="vt-title">
        <AudioLines size={19} />
        <h2 id="result-heading">Hội thoại và góp ý</h2>
        <button onClick={onLibrary}>
          Thư viện <ArrowRight size={16} />
        </button>
      </div>
      {preview}
      {manualComposer}
      {latestTurn && (
        <div className="space-y-4 border-t-2 border-[#e2e8f0] bg-[#f8fafc] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-white border border-[#cbd5e1] px-2.5 py-1 text-[#334155]">
                Lượt #{latestTurn.turnIndex} · {SOURCE_LABELS[latestTurn.source]}
              </span>
              <span className="rounded-full bg-[#e0f2fe] border border-[#bae6fd] px-2.5 py-1 text-[#0369a1]">
                {vi(latestTurn.scenarioTitle)}
              </span>
              <span
                className="rounded-full px-2.5 py-1 border"
                style={{
                  backgroundColor: latestTurn.response.is_mock ? "var(--danger-bg)" : "var(--ok-bg)",
                  color: latestTurn.response.is_mock ? "var(--danger-text)" : "var(--ok-text)",
                  borderColor: latestTurn.response.is_mock ? "#fecaca" : "#a7f3d0",
                }}
              >
                {latestTurn.response.is_fallback
                  ? `Hội thoại mẫu (${latestTurn.response.error_type || "fallback"})`
                  : latestTurn.response.is_mock
                    ? "Chế độ Mock"
                    : `AI trực tuyến · ${latestTurn.response.model_used || "Gemini"}`}
              </span>
            </div>
            <button
              type="button"
              className="text-xs font-semibold text-[#64748b] hover:text-[#b91c1c] underline"
              onClick={onClearHistory}
            >
              Xóa lịch sử hiển thị
            </button>
          </div>

          {(latestTurn.response.is_fallback || latestTurn.response.user_message) && (
            <div
              role="status"
              className="rounded-md border p-3.5 text-xs sm:text-sm space-y-2"
              style={{
                backgroundColor: "var(--danger-bg)",
                color: "var(--danger-text)",
                borderColor: "var(--border)",
              }}
            >
              <div>
                <strong>Trạng thái dự phòng:</strong>{" "}
                {latestTurn.response.user_message ||
                  "Dịch vụ AI đang tạm gián đoạn, hệ thống đã chuyển sang hội thoại mẫu."}
              </div>
              {onToggleFallbackMode && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onToggleFallbackMode(false)}
                    className="rounded-md border px-3 py-1.5 text-xs font-semibold"
                    style={{
                      backgroundColor: "var(--surface)",
                      color: "var(--text)",
                      borderColor: "var(--border)",
                    }}
                  >
                    Thử kết nối lại AI trực tuyến ở lượt sau
                  </button>
                  {!manualFallbackMode && (
                    <button
                      type="button"
                      onClick={() => onToggleFallbackMode(true)}
                      className="rounded-md border px-3 py-1.5 text-xs font-semibold"
                      style={{
                        backgroundColor: "var(--surface)",
                        color: "var(--text)",
                        borderColor: "var(--border)",
                      }}
                    >
                      Giữ chế độ Hội thoại mẫu dự phòng
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-[#a7f3d0] bg-gradient-to-br from-[#f0fdf7] to-white p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#065f46]">Góp ý cách nói tự nhiên hơn</h3>
                {parsedPhrasing && (
                  <button
                    type="button"
                    onClick={() => speakEnglishText(parsedPhrasing.suggestedPart)}
                    className="rounded-md border border-[#6ee7b7] bg-white px-2.5 py-1 text-xs font-semibold text-[#065f46] hover:bg-[#dcfce7]"
                  >
                    Nghe câu mẫu
                  </button>
                )}
              </div>

              {parsedPhrasing ? (
                <div className="space-y-2 text-sm">
                  {parsedPhrasing.originalPart && (
                    <div
                      className="rounded-lg border bg-white px-3 py-2"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <span
                        className="text-xs font-semibold block"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Câu gốc cần cải thiện:
                      </span>
                      <span lang="en">{parsedPhrasing.originalPart}</span>
                    </div>
                  )}
                  <div
                    className="rounded-lg px-3 py-2 font-semibold"
                    style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
                  >
                    <span className="text-xs block opacity-90">Cách diễn đạt tự nhiên đề xuất:</span>
                    <span lang="en">{parsedPhrasing.suggestedPart}</span>
                  </div>
                  {parsedPhrasing.explanationPart && (
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                      <strong>Giải thích:</strong> {parsedPhrasing.explanationPart}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm font-medium" style={{ color: "var(--ok-text)" }}>
                  ✓ Câu diễn đạt của bạn đã tự nhiên, không phát hiện lỗi ngữ pháp cần sửa!
                </p>
              )}
            </div>

            <div className="rounded-xl border border-[#fde68a] bg-gradient-to-br from-[#fffbeb] to-white p-3.5 space-y-2.5">
              <h3 className="text-sm font-bold text-[#92400e]">Gợi ý câu trả lời tiếp theo</h3>
              {latestTurn.response.suggested_hints.length > 0 ? (
                <div className="grid gap-2">
                  {latestTurn.response.suggested_hints.map((hint) => (
                    <div
                      key={hint}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#fde68a] bg-white p-2.5 text-sm"
                    >
                      <span lang="en" className="font-medium flex-1">
                        &ldquo;{hint}&rdquo;
                      </span>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => speakEnglishText(hint)}
                          className="rounded-md border border-[#fcd34d] px-2.5 py-1 text-xs font-semibold text-[#92400e] hover:bg-[#fef3c7]"
                        >
                          Nghe
                        </button>
                        <button
                          type="button"
                          onClick={() => onUseHint(hint)}
                          className="rounded-md px-2.5 py-1 text-xs font-semibold bg-[#0f766e] text-white hover:bg-[#0d5f59]"
                        >
                          Dùng câu này
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#78716c]">
                  Không có gợi ý thêm ở lượt này.
                </p>
              )}
            </div>
          </div>

          {(latestTurn.response.goals_achieved?.length ?? 0) > 0 && (
            <div className="rounded-xl border border-[#bae6fd] bg-[#f0f9ff] p-3.5 space-y-1.5">
              <h3 className="text-sm font-bold text-[#0369a1]">Mục tiêu kịch bản đạt được</h3>
              <div className="flex flex-wrap gap-1.5">
                {latestTurn.response.goals_achieved?.map((goal) => (
                  <span
                    key={goal}
                    className="rounded-full px-3 py-1 text-xs font-semibold"
                    style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
                  >
                    ✓ {vi(goal)}
                  </span>
                ))}
              </div>
            </div>
          )}

          <details className="surface-muted p-3">
            <summary className="cursor-pointer text-xs sm:text-sm font-semibold">
              Thông số kỹ thuật &amp; Độ trễ xử lý ({formatMs(latestTurn.response.total_ms)})
            </summary>
            <div className="mt-3 space-y-3">
              <div
                className="table-wrapper"
                tabIndex={0}
                role="region"
                aria-labelledby="turn-metrics-caption"
              >
                <table className="text-xs sm:text-sm">
                  <caption id="turn-metrics-caption" className="text-left font-semibold p-2.5">
                    Thông số đo từ Backend
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" className="p-2.5 text-left">
                        Chỉ số
                      </th>
                      <th scope="col" className="p-2.5 text-left">
                        Giá trị
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th
                        scope="row"
                        className="p-2.5 text-left font-normal border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        Model LLM (<code>model_used</code>)
                      </th>
                      <td
                        className="p-2.5 font-mono border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        {latestTurn.response.model_used || "—"}
                      </td>
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="p-2.5 text-left font-normal border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        Độ trễ STT Groq (<code>stt_ms</code>)
                      </th>
                      <td
                        className="p-2.5 font-mono border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        {formatMs(latestTurn.response.stt_ms)}
                      </td>
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="p-2.5 text-left font-normal border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        Độ trễ LLM Gemini (<code>llm_ms</code>)
                      </th>
                      <td
                        className="p-2.5 font-mono border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        {formatMs(latestTurn.response.llm_ms)}
                      </td>
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="p-2.5 text-left font-normal border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        Tổng thời gian API (<code>total_ms</code>)
                      </th>
                      <td
                        className="p-2.5 font-mono border-t"
                        style={{ borderColor: "var(--border)" }}
                      >
                        {formatMs(latestTurn.response.total_ms)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <pre
                role="region"
                aria-label="JSON phản hồi mới nhất"
                tabIndex={0}
                className="code-viewer text-xs"
              >
                <code>{JSON.stringify(latestTurn.response, null, 2)}</code>
              </pre>
            </div>
          </details>

          {turns.length > 1 && (
            <div className="pt-1 space-y-2.5">
              <h3 className="text-sm font-bold text-[#1e293b]">
                Nhật ký hội thoại trong phiên hiện tại ({turns.length} lượt)
              </h3>
              <ol className="space-y-2 text-sm">
                {[...turns].reverse().map((item) => (
                  <li key={item.id} className="rounded-xl border border-[#cbd5e1] bg-white p-3 space-y-1.5 shadow-sm">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#64748b]">
                      <span>Lượt #{item.turnIndex} · {SOURCE_LABELS[item.source]}</span>
                      <span className="font-mono text-[11px] rounded bg-[#f1f5f9] px-1.5 py-0.5">
                        {formatMs(item.response.total_ms)}
                      </span>
                    </div>
                    <p className="text-sm">
                      <strong className="text-[#92400e]">Bạn:</strong>{" "}
                      <span lang="en">{item.response.user_text}</span>
                    </p>
                    <p className="text-sm">
                      <strong className="text-[#0369a1]">AI:</strong>{" "}
                      <span lang="en">{item.response.ai_reply}</span>
                    </p>
                    {item.response.better_phrasing && (
                      <p className="text-xs rounded-md bg-[#ecfdf5] px-2.5 py-1 text-[#065f46]">
                        <strong>Better Phrasing:</strong>{" "}
                        <span lang="en">{item.response.better_phrasing}</span>
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
