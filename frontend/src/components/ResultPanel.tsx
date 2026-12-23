"use client";

import { useCallback, useEffect, useState } from "react";
import type { TurnLogItem } from "@/types/chat";

interface ResultPanelProps {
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

export function parseBetterPhrasing(raw?: string | null): {
  originalPart: string | null;
  suggestedPart: string;
  explanationPart: string | null;
} | null {
  if (!raw || !raw.trim()) return null;
  let working = raw.trim();
  let explanationPart: string | null = null;

  const expMatch = working.match(/\((?:Giải thích|Ý nghĩa|Explanation)\s*:\s*([^)]+)\)\s*$/i);
  if (expMatch) {
    explanationPart = expMatch[1].trim();
    working = working.slice(0, expMatch.index).trim();
  }

  if (working.includes("->")) {
    const [left, ...rest] = working.split("->");
    const right = rest.join("->").trim();
    const cleanedLeft = left.replace(/^Input:\s*/i, "").replace(/^['"]|['"]$/g, "").trim();
    const cleanedRight = right.replace(/^Gợi ý:\s*/i, "").replace(/^['"]|['"]$/g, "").trim();
    if (cleanedRight) {
      return {
        originalPart: cleanedLeft || null,
        suggestedPart: cleanedRight,
        explanationPart,
      };
    }
  }

  return {
    originalPart: null,
    suggestedPart: working,
    explanationPart,
  };
}

export function ResultPanel({
  turns,
  onUseHint,
  onClearHistory,
  manualFallbackMode = false,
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
    stopSpeech();
  }, [latestTurn?.id, stopSpeech]);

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
    const speechText = text.replace(/\([^)]*\)/g, "").trim() || text;
    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.lang = "en-US";
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const parsedPhrasing = parseBetterPhrasing(latestTurn?.response.better_phrasing);

  return (
    <section className="surface-card p-4 sm:p-5 space-y-4" aria-labelledby="result-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="result-heading" className="text-lg font-semibold">
          3. Hội thoại AI, Better Phrasing &amp; Gợi ý phản xạ
        </h2>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="tap-target rounded-md border px-3 py-2 text-sm font-medium"
            style={{ borderColor: "var(--border)" }}
          >
            Xóa lịch sử hiển thị
          </button>
        )}
      </div>

      {!latestTurn ? (
        <div className="surface-muted p-5 text-sm space-y-2" style={{ color: "var(--text-muted)" }}>
          <p className="font-semibold" style={{ color: "var(--text)" }}>
            Sẵn sàng bắt đầu lượt nói đầu tiên!
          </p>
          <p>
            Hãy bấm <strong>Bắt đầu ghi âm</strong> (hoặc nhập câu tiếng Anh/tiếng Việt) ở cột bên trái. Trợ lý AI sẽ đối đáp đúng vai diễn, chấm mục tiêu đạt được, sửa câu tự nhiên hơn (<em>Better Phrasing</em>) và gợi ý 3 câu trả lời tiếp theo.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="surface-muted px-2.5 py-1">
              Lượt #{latestTurn.turnIndex} · {SOURCE_LABELS[latestTurn.source]}
            </span>
            <span className="surface-muted px-2.5 py-1">
              Kịch bản: {latestTurn.scenarioTitle}
            </span>
            <span
              className="rounded-md px-2.5 py-1"
              style={{
                backgroundColor: latestTurn.response.is_mock ? "var(--danger-bg)" : "var(--ok-bg)",
                color: latestTurn.response.is_mock ? "var(--danger-text)" : "var(--ok-text)",
              }}
            >
              {latestTurn.response.is_fallback
                ? `Hội thoại mẫu dự phòng (${latestTurn.response.error_type || "fallback"})`
                : latestTurn.response.is_mock
                ? "Chế độ Mock"
                : `AI trực tuyến (${latestTurn.response.model_used || "Gemini"})`}
            </span>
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
                <strong>Trạng thái dự phòng (U009):</strong>{" "}
                {latestTurn.response.user_message ||
                  "Dịch vụ AI đang tạm gián đoạn, hệ thống đã chuyển sang hội thoại mẫu."}
              </div>
              {onToggleFallbackMode && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onToggleFallbackMode(false)}
                    className="rounded-md border px-3 py-1.5 text-xs font-semibold"
                    style={{ backgroundColor: "var(--surface)", color: "var(--text)", borderColor: "var(--border)" }}
                  >
                    Thử kết nối lại AI trực tuyến ở lượt sau
                  </button>
                  {!manualFallbackMode && (
                    <button
                      type="button"
                      onClick={() => onToggleFallbackMode(true)}
                      className="rounded-md border px-3 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: "var(--surface)", color: "var(--text)", borderColor: "var(--border)" }}
                    >
                      Giữ chế độ Hội thoại mẫu dự phòng
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="surface-muted p-3.5 space-y-1">
            <h3 className="text-sm font-semibold">Bạn đã nói / gửi (Transcript)</h3>
            <p lang="en" className="text-base whitespace-pre-wrap break-words">
              {latestTurn.response.user_text}
            </p>
          </div>

          <div className="surface-muted p-3.5 space-y-2" style={{ borderColor: "var(--accent)", borderWidth: "2px" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Phản hồi của Trợ lý AI</h3>
              <button
                type="button"
                onClick={() => speakEnglishText(latestTurn.response.ai_reply)}
                className="rounded-md border px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: "var(--border)" }}
              >
                {isSpeaking ? "Dừng đọc" : "Nghe AI đọc (TTS)"}
              </button>
            </div>
            <p lang="en" className="text-base whitespace-pre-wrap break-words">
              {latestTurn.response.ai_reply}
            </p>
          </div>

          <div className="surface-muted p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                Góp ý cách nói tự nhiên hơn (Better Phrasing — PB22)
              </h3>
              {parsedPhrasing && (
                <button
                  type="button"
                  onClick={() => speakEnglishText(parsedPhrasing.suggestedPart)}
                  className="rounded-md border px-2.5 py-1 text-xs font-medium"
                  style={{ borderColor: "var(--border)" }}
                >
                  Nghe câu mẫu chuẩn
                </button>
              )}
            </div>

            {parsedPhrasing ? (
              <div className="space-y-2 text-sm">
                {parsedPhrasing.originalPart && (
                  <div className="rounded-md border px-3 py-2" style={{ borderColor: "var(--border)" }}>
                    <span className="text-xs font-semibold block" style={{ color: "var(--text-muted)" }}>
                      Câu gốc cần cải thiện:
                    </span>
                    <span lang="en">{parsedPhrasing.originalPart}</span>
                  </div>
                )}
                <div
                  className="rounded-md px-3 py-2 font-semibold"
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
              <p className="text-sm" style={{ color: "var(--ok-text)" }}>
                ✓ Câu diễn đạt của bạn đã tự nhiên, không phát hiện lỗi ngữ pháp cần sửa!
              </p>
            )}
          </div>

          {(latestTurn.response.goals_achieved?.length ?? 0) > 0 && (
            <div className="surface-muted p-3.5 space-y-1.5">
              <h3 className="text-sm font-semibold">Mục tiêu kịch bản đạt được</h3>
              <div className="flex flex-wrap gap-1.5">
                {latestTurn.response.goals_achieved?.map((goal) => (
                  <span
                    key={goal}
                    className="rounded-md px-2.5 py-1 text-xs font-medium"
                    style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
                  >
                    ✓ {goal}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="surface-muted p-3.5 space-y-2.5">
            <h3 className="text-sm font-semibold">
              Gợi ý câu trả lời cho lượt tiếp theo (Quick Hints — PB23)
            </h3>
            {latestTurn.response.suggested_hints.length > 0 ? (
              <div className="grid gap-2">
                {latestTurn.response.suggested_hints.map((hint) => (
                  <div
                    key={hint}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2.5 text-sm"
                    style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
                  >
                    <span lang="en" className="font-medium flex-1">
                      &ldquo;{hint}&rdquo;
                    </span>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => speakEnglishText(hint)}
                        className="rounded-md border px-2.5 py-1 text-xs font-medium"
                        style={{ borderColor: "var(--border)" }}
                      >
                        Nghe mẫu
                      </button>
                      <button
                        type="button"
                        onClick={() => onUseHint(hint)}
                        className="rounded-md px-2.5 py-1 text-xs font-semibold"
                        style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
                      >
                        Chọn câu này
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                Không có gợi ý thêm.
              </p>
            )}
          </div>

          <details className="surface-muted p-3">
            <summary className="cursor-pointer text-xs sm:text-sm font-semibold">
              Thông số kỹ thuật &amp; Độ trễ xử lý ({formatMs(latestTurn.response.total_ms)})
            </summary>
            <div className="mt-3 space-y-3">
              <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="turn-metrics-caption">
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
                      <th scope="row" className="p-2.5 text-left font-normal border-t" style={{ borderColor: "var(--border)" }}>
                        Model LLM (<code>model_used</code>)
                      </th>
                      <td className="p-2.5 font-mono border-t" style={{ borderColor: "var(--border)" }}>
                        {latestTurn.response.model_used || "—"}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row" className="p-2.5 text-left font-normal border-t" style={{ borderColor: "var(--border)" }}>
                        Độ trễ STT Groq (<code>stt_ms</code>)
                      </th>
                      <td className="p-2.5 font-mono border-t" style={{ borderColor: "var(--border)" }}>
                        {formatMs(latestTurn.response.stt_ms)}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row" className="p-2.5 text-left font-normal border-t" style={{ borderColor: "var(--border)" }}>
                        Độ trễ LLM Gemini (<code>llm_ms</code>)
                      </th>
                      <td className="p-2.5 font-mono border-t" style={{ borderColor: "var(--border)" }}>
                        {formatMs(latestTurn.response.llm_ms)}
                      </td>
                    </tr>
                    <tr>
                      <th scope="row" className="p-2.5 text-left font-normal border-t" style={{ borderColor: "var(--border)" }}>
                        Tổng thời gian API (<code>total_ms</code>)
                      </th>
                      <td className="p-2.5 font-mono border-t" style={{ borderColor: "var(--border)" }}>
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
            <div className="pt-2 space-y-2">
              <h3 className="text-sm font-semibold">
                Nhật ký hội thoại trong phiên hiện tại ({turns.length} lượt)
              </h3>
              <ol className="space-y-2 list-decimal ps-5 text-sm">
                {[...turns].reverse().map((item) => (
                  <li key={item.id} className="surface-muted p-3 space-y-1">
                    <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
                      Lượt #{item.turnIndex} · {SOURCE_LABELS[item.source]} ·{" "}
                      {formatMs(item.response.total_ms)}
                    </div>
                    <p>
                      <strong>Bạn:</strong>{" "}
                      <span lang="en">{item.response.user_text}</span>
                    </p>
                    <p>
                      <strong>AI:</strong>{" "}
                      <span lang="en">{item.response.ai_reply}</span>
                    </p>
                    {item.response.better_phrasing && (
                      <p className="text-xs" style={{ color: "var(--ok-text)" }}>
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
