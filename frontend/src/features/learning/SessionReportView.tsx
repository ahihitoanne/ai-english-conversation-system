"use client";

import { parseBetterPhrasing } from "@/lib/feedback";
import { vi } from "@/lib/scenarioGuide";
import type { Scenario, SessionSummary } from "@/types/chat";

interface SessionReportViewProps {
  summary: SessionSummary;
  lesson?: Scenario;
  streakCount?: number;
  onRetryScenario: () => void;
  onBackToLibrary: () => void;
  onViewHistory: () => void;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function RadarDiamondSvg({
  completion,
  vocabulary,
  grammar,
  fluency,
}: {
  completion: number;
  vocabulary: number;
  grammar: number;
  fluency: number;
}) {
  const cx = 140;
  const cy = 140;
  const r = 90;
  const clamp = (v: number) => Math.max(10, Math.min(100, v)) / 100;

  const topY = cy - r * clamp(completion);
  const rightX = cx + r * clamp(vocabulary);
  const bottomY = cy + r * clamp(grammar);
  const leftX = cx - r * clamp(fluency);

  const polygonPoints = `${cx},${topY} ${rightX},${cy} ${cx},${bottomY} ${leftX},${cy}`;

  return (
    <svg
      viewBox="0 0 280 280"
      className="w-full max-w-[270px] mx-auto"
      role="img"
      aria-label={`Biểu đồ năng lực 4 trục: Hoàn thành ${completion}%, Từ vựng ${vocabulary}, Ngữ pháp ${grammar}, Trôi chảy ${fluency}`}
    >
      {[0.33, 0.66, 1].map((scale) => (
        <polygon
          key={scale}
          points={`${cx},${cy - r * scale} ${cx + r * scale},${cy} ${cx},${cy + r * scale} ${cx - r * scale},${cy}`}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.2}
          strokeWidth={1}
        />
      ))}
      <line x1={cx} y1={cy - r} x2={cx} y2={cy + r} stroke="currentColor" strokeOpacity={0.2} />
      <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} stroke="currentColor" strokeOpacity={0.2} />

      <polygon
        points={polygonPoints}
        fill="var(--accent)"
        fillOpacity={0.24}
        stroke="var(--accent)"
        strokeWidth={2.5}
      />

      <circle cx={cx} cy={topY} r={4} fill="var(--accent)" />
      <circle cx={rightX} cy={cy} r={4} fill="var(--accent)" />
      <circle cx={cx} cy={bottomY} r={4} fill="var(--accent)" />
      <circle cx={leftX} cy={cy} r={4} fill="var(--accent)" />

      <text x={cx} y={24} textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor">
        Mục tiêu ({completion}%)
      </text>
      <text x={272} y={cy + 4} textAnchor="end" fontSize="12" fontWeight="700" fill="currentColor">
        Từ vựng ({vocabulary})
      </text>
      <text x={cx} y={264} textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor">
        Ngữ pháp ({grammar})
      </text>
      <text x={8} y={cy + 4} textAnchor="start" fontSize="12" fontWeight="700" fill="currentColor">
        Phản xạ ({fluency})
      </text>
    </svg>
  );
}

export function SessionReportView({
  summary,
  streakCount,
  onRetryScenario,
  onBackToLibrary,
  onViewHistory, lesson,
}: SessionReportViewProps) {
  const review = lesson?.vocabulary_items.filter(item => !summary.target_vocab_used.includes(item.word)) ?? [];
  const metrics = [
    {
      label: "Mức độ hoàn thành mục tiêu",
      value: summary.completion_rate,
      suffix: "%",
      sub:
        summary.goals_total > 0
          ? `Ước tính đạt ${summary.goals_achieved_count}/${summary.goals_total} mục tiêu kịch bản`
          : `${summary.turn_count} lượt đối đáp`,
    },
    {
      label: "Ứng dụng từ vựng mục tiêu",
      value: summary.vocabulary_score,
      suffix: "/100",
      sub: `Đã kích hoạt ${summary.target_vocab_used.length} từ vựng trọng tâm`,
    },
    {
      label: "Độ chuẩn ngữ pháp (Grammar)",
      value: summary.grammar_score,
      suffix: "/100",
      sub: `${summary.corrected_turns.length} lượt nhận gợi ý Better Phrasing`,
    },
    {
      label: "Độ trôi chảy & phản xạ (Fluency)",
      value: summary.fluency_score,
      suffix: "/100",
      sub: `Duy trì ${summary.turn_count} lượt trong ${formatDuration(summary.duration_seconds)}`,
    },
  ];

  return (
    <div className="space-y-6">
      <section className="surface-card p-5 sm:p-6 space-y-4" aria-labelledby="report-heading">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4" style={{ borderColor: "var(--border)" }}>
          <div>
            <span
              className="inline-block rounded-md px-2.5 py-1 text-xs font-bold mb-2"
              style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
            >
              HOÀN THÀNH PHIÊN LUYỆN TẬP #{summary.session_id}
            </span>
            <h2 id="report-heading" className="text-xl sm:text-2xl font-bold">
              {summary.scenario_title ? vi(summary.scenario_title) : `Kịch bản #${summary.scenario_id ?? "—"}`}
            </h2>
          </div>

          <div className="flex flex-wrap gap-2 text-xs sm:text-sm font-semibold">
            <span className="surface-muted px-3 py-2">
              Thời lượng: {formatDuration(summary.duration_seconds)}
            </span>
            <span className="surface-muted px-3 py-2">
              Số lượt: {summary.turn_count} lượt
            </span>
            {typeof streakCount === "number" && streakCount > 0 && (
              <span
                className="rounded-md px-3 py-2"
                style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
              >
                🔥 Đã luyện {streakCount} phiên
              </span>
            )}
          </div>
        </div>

        <p className="vt-brief">Điểm từ vựng dựa trên lời thoại đã ghi nhận. Các chỉ số hoàn thành, ngữ pháp và độ trôi chảy là ước tính theo số lượt và góp ý trong phiên.</p>
        <div className="grid gap-6 lg:grid-cols-12 items-center">
          <div className="lg:col-span-5 surface-muted p-4">
            <RadarDiamondSvg
              completion={summary.completion_rate}
              vocabulary={summary.vocabulary_score}
              grammar={summary.grammar_score}
              fluency={summary.fluency_score}
            />
          </div>

          <div className="lg:col-span-7 space-y-3">
            {metrics.map((m) => (
              <div key={m.label} className="surface-muted p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                  <span>{m.label}</span>
                  <span style={{ color: "var(--accent)" }}>
                    {m.value}
                    {m.suffix}
                  </span>
                </div>
                <div
                  className="h-2.5 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: "var(--border)" }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, Math.max(4, m.value))}%`,
                      backgroundColor: "var(--accent)",
                    }}
                  />
                </div>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  {m.sub}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="surface-muted p-4 space-y-2">
          <h3 className="text-sm font-bold">Tổng kết buổi luyện</h3>
          <p className="text-sm">
            {summary.feedback_summary ||
              "Bạn đã hoàn thành phiên luyện hội thoại. Hãy xem lại bảng đối chiếu Better Phrasing bên dưới để ghi nhớ các mẫu câu tự nhiên."}
          </p>
          {summary.target_vocab_used.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                Từ vựng đã áp dụng:
              </span>
              {summary.target_vocab_used.map((word) => (
                <span
                  key={word}
                  lang="en"
                  className="rounded-md px-2.5 py-1 text-xs font-semibold"
                  style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
                >
                  ✓ {word}
                </span>
              ))}
            </div>
          )}
        </div>

        {lesson && <section className="vt-brief">
          <h3 className="font-bold">{review.length ? "Từ nên thử ở lần luyện tiếp theo" : "Bạn đã dùng đủ từ mục tiêu"}</h3>
          {review.slice(0,3).map(v => <p key={v.id ?? v.word}><strong>{v.word}</strong> · {v.meaning_vi} {v.example_sentence && <em>— {v.example_sentence}</em>}</p>)}
          {!review.length && <p>Hãy luyện lại với cách diễn đạt khác hoặc chọn tình huống tiếp theo.</p>}
        </section>}
        <div className="space-y-2.5">
          <h3 id="report-corrections-caption" className="text-base font-bold">
            Các câu nói được góp ý Better Phrasing ({summary.corrected_turns.length})
          </h3>

          {summary.corrected_turns.length === 0 ? (
            <p className="surface-muted p-4 text-sm" style={{ color: "var(--text-muted)" }}>
              Trong phiên này không có lượt nào phát sinh lỗi cần chỉnh sửa Better Phrasing.
            </p>
          ) : (
            <div
              className="table-wrapper"
              tabIndex={0}
              role="region"
              aria-labelledby="report-corrections-caption"
            >
              <table className="text-sm">
                <caption className="visually-hidden">
                  Bảng đối chiếu câu gốc của học viên và gợi ý Better Phrasing của AI
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="p-3 text-left">
                      Lượt
                    </th>
                    <th scope="col" className="p-3 text-left">
                      Câu bạn đã nói
                    </th>
                    <th scope="col" className="p-3 text-left">
                      Gợi ý Better Phrasing &amp; Giải thích
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summary.corrected_turns.map((item) => {
                    const parsed = parseBetterPhrasing(item.better_phrasing);
                    return (
                      <tr key={`${item.turn_index}-${item.user_text}`}>
                        <th
                          scope="row"
                          className="p-3 text-left font-semibold border-t align-top"
                          style={{ borderColor: "var(--border)" }}
                        >
                          #{item.turn_index}
                        </th>
                        <td
                          className="p-3 border-t align-top"
                          style={{ borderColor: "var(--border)" }}
                          lang="en"
                        >
                          {item.user_text}
                        </td>
                        <td
                          className="p-3 border-t align-top space-y-1"
                          style={{ borderColor: "var(--border)" }}
                        >
                          <p className="font-semibold" style={{ color: "var(--ok-text)" }} lang="en">
                            {parsed ? parsed.suggestedPart : item.better_phrasing}
                          </p>
                          {parsed?.explanationPart && (
                            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                              Giải thích: {parsed.explanationPart}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={onRetryScenario}
            className="tap-target rounded-md px-5 py-2.5 text-sm font-semibold"
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
          >
            Luyện lại kịch bản này
          </button>
          <button
            type="button"
            onClick={onBackToLibrary}
            className="tap-target rounded-md border px-5 py-2.5 text-sm font-semibold"
            style={{ borderColor: "var(--border)" }}
          >
            Về thư viện kịch bản
          </button>
          <button
            type="button"
            onClick={onViewHistory}
            className="tap-target rounded-md border px-5 py-2.5 text-sm font-semibold"
            style={{ borderColor: "var(--border)" }}
          >
            Xem lịch sử học tập
          </button>
        </div>
      </section>
    </div>
  );
}
