"use client";

import { useState } from "react";
import type { CefrLevel, Scenario, TopicItem } from "@/types/chat";

interface ScenarioLibraryViewProps {
  scenarios: Scenario[];
  topics: TopicItem[];
  selectedScenarioId: number | null;
  isLoading: boolean;
  loadError: string | null;
  filters: {
    category: string;
    difficulty: string;
    search: string;
  };
  onApplyFilters: (next: { category: string; difficulty: string; search: string }) => void;
  onSelectScenario: (scenarioId: number) => void;
  onStartPractice: (scenario: Scenario) => void;
}

const DIFFICULTIES: CefrLevel[] = ["A1", "A2", "B1", "B2", "C1"];

export function ScenarioLibraryView({
  scenarios,
  topics,
  selectedScenarioId,
  isLoading,
  loadError,
  filters,
  onApplyFilters,
  onSelectScenario,
  onStartPractice,
}: ScenarioLibraryViewProps) {
  const [searchDraft, setSearchDraft] = useState(filters.search);
  const [categoryDraft, setCategoryDraft] = useState(filters.category);
  const [difficultyDraft, setDifficultyDraft] = useState(filters.difficulty);

  const selectedScenario =
    scenarios.find((s) => s.id === selectedScenarioId) ?? scenarios[0] ?? null;

  const speakEnglish = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    window.speechSynthesis.speak(utterance);
  };

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onApplyFilters({
      search: searchDraft.trim(),
      category: categoryDraft,
      difficulty: difficultyDraft,
    });
  };

  const handleResetFilters = () => {
    setSearchDraft("");
    setCategoryDraft("");
    setDifficultyDraft("");
    onApplyFilters({ search: "", category: "", difficulty: "" });
  };

  const topicOptions =
    topics.length > 0
      ? topics.map((t) => t.name)
      : Array.from(new Set(scenarios.map((s) => s.category)));

  return (
    <div className="space-y-6">
      <section className="surface-card p-4 sm:p-5 space-y-4" aria-labelledby="library-filter-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="library-filter-heading" className="text-lg font-bold">
              Thư viện Kịch bản Giao tiếp &amp; Chuẩn bị Từ vựng
            </h2>
            <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
              Tìm kiếm tình huống đời sống hoặc nghề nghiệp, ôn nhanh từ vựng IPA trước khi bắt đầu hội thoại với AI.
            </p>
          </div>
          <span className="surface-muted px-3 py-1.5 text-xs font-semibold">
            {scenarios.length} kịch bản phù hợp
          </span>
        </div>

        <form
          role="search"
          aria-label="Tìm kiếm và lọc kịch bản"
          onSubmit={handleSearchSubmit}
          className="grid gap-3 sm:grid-cols-12 items-end"
        >
          <div className="sm:col-span-5 space-y-1">
            <label htmlFor="lib-search" className="block text-sm font-medium">
              Từ khóa tình huống
            </label>
            <input
              id="lib-search"
              name="search"
              type="search"
              spellCheck={false}
              enterKeyHint="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Ví dụ: Coffee, Interview, Airport, Scrum..."
              className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
            />
          </div>

          <div className="sm:col-span-3 space-y-1">
            <label htmlFor="lib-topic" className="block text-sm font-medium">
              Chủ đề
            </label>
            <select
              id="lib-topic"
              name="category"
              value={categoryDraft}
              onChange={(e) => setCategoryDraft(e.target.value)}
              className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
            >
              <option value="">Tất cả chủ đề</option>
              {topicOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label htmlFor="lib-difficulty" className="block text-sm font-medium">
              Trình độ CEFR
            </label>
            <select
              id="lib-difficulty"
              name="difficulty"
              value={difficultyDraft}
              onChange={(e) => setDifficultyDraft(e.target.value)}
              className="tap-target w-full rounded-md border px-3 py-2 text-sm surface-muted"
            >
              <option value="">Tất cả</option>
              {DIFFICULTIES.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 flex gap-2">
            <button
              type="submit"
              disabled={isLoading}
              className="tap-target flex-1 rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-60"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
            >
              Lọc
            </button>
            {(filters.search || filters.category || filters.difficulty) && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="tap-target rounded-md border px-3 py-2 text-sm font-medium"
                style={{ borderColor: "var(--border)" }}
              >
                Xóa
              </button>
            )}
          </div>
        </form>
      </section>

      {isLoading && (
        <div className="surface-card p-5 space-y-2">
          <p className="text-sm font-medium">Đang tải thư viện kịch bản từ PostgreSQL...</p>
          <progress aria-label="Đang tải thư viện kịch bản" className="w-full" />
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-md p-4 text-sm font-medium"
          style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger-text)" }}
        >
          {loadError}
        </div>
      )}

      {!isLoading && !loadError && scenarios.length === 0 && (
        <div className="surface-card p-6 text-center space-y-3">
          <p className="text-base font-semibold">Không tìm thấy kịch bản phù hợp với bộ lọc hiện tại.</p>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            Hãy thử từ khóa khác hoặc bấm nút bên dưới để xem toàn bộ kịch bản đang mở.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="tap-target rounded-md border px-4 py-2 text-sm font-semibold"
            style={{ borderColor: "var(--border)" }}
          >
            Xem tất cả kịch bản
          </button>
        </div>
      )}

      {!isLoading && scenarios.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <section className="lg:col-span-5 space-y-3" aria-label="Danh sách kịch bản">
            {scenarios.map((sc) => {
              const isSelected = selectedScenario?.id === sc.id;
              return (
                <article
                  key={sc.id}
                  className="surface-card p-4 space-y-2.5 transition"
                  style={
                    isSelected
                      ? { borderColor: "var(--accent)", borderWidth: "2px" }
                      : undefined
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                    <span className="surface-muted px-2.5 py-1">{sc.category}</span>
                    <span
                      className="rounded-md px-2.5 py-1"
                      style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
                    >
                      CEFR {sc.difficulty_level || "B1"}
                    </span>
                  </div>

                  <h3 className="text-base font-bold">
                    #{sc.id} — {sc.title}
                  </h3>

                  <p className="text-xs sm:text-sm line-clamp-2" style={{ color: "var(--text-muted)" }}>
                    {sc.context_description}
                  </p>

                  <div className="text-xs flex flex-wrap gap-x-3 gap-y-1" style={{ color: "var(--text-muted)" }}>
                    <span>
                      <strong>Vai bạn:</strong> {sc.user_role}
                    </span>
                    <span>
                      <strong>Vai AI:</strong> {sc.ai_role}
                    </span>
                    <span>
                      <strong>Từ vựng:</strong> {sc.vocabulary_items?.length ?? 0} từ
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSelectScenario(sc.id)}
                      className="tap-target flex-1 rounded-md border px-3 py-2 text-xs sm:text-sm font-semibold"
                      style={{ borderColor: "var(--border)" }}
                    >
                      {isSelected ? "Đang xem chi tiết" : "Xem chi tiết & Từ vựng"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartPractice(sc)}
                      className="tap-target rounded-md px-3.5 py-2 text-xs sm:text-sm font-semibold"
                      style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
                    >
                      Luyện ngay
                    </button>
                  </div>
                </article>
              );
            })}
          </section>

          {selectedScenario && (
            <section
              className="lg:col-span-7 surface-card p-5 sm:p-6 space-y-5"
              aria-labelledby="scenario-detail-title"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4" style={{ borderColor: "var(--border)" }}>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="surface-muted px-2.5 py-1">{selectedScenario.category}</span>
                    <span
                      className="rounded-md px-2.5 py-1"
                      style={{ backgroundColor: "var(--ok-bg)", color: "var(--ok-text)" }}
                    >
                      Trình độ {selectedScenario.difficulty_level || "B1"}
                    </span>
                  </div>
                  <h2 id="scenario-detail-title" className="text-xl font-bold">
                    {selectedScenario.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => onStartPractice(selectedScenario)}
                  className="tap-target rounded-md px-5 py-2.5 text-sm font-bold"
                  style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}
                >
                  Bắt đầu luyện hội thoại
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 text-sm">
                <div className="surface-muted p-3.5 space-y-1">
                  <span className="text-xs font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                    Vai của bạn (Learner)
                  </span>
                  <p className="font-semibold" lang="en">
                    {selectedScenario.user_role}
                  </p>
                </div>
                <div className="surface-muted p-3.5 space-y-1">
                  <span className="text-xs font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                    Vai của Trợ lý AI
                  </span>
                  <p className="font-semibold" lang="en">
                    {selectedScenario.ai_role}
                  </p>
                </div>
              </div>

              <div className="surface-muted p-4 space-y-2 text-sm">
                <h3 className="font-semibold">Bối cảnh tình huống</h3>
                <p lang="en">{selectedScenario.context_description}</p>
                <div className="pt-2 border-t" style={{ borderColor: "var(--border)" }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                      Lời chào mở đầu của AI:
                    </span>
                    <button
                      type="button"
                      onClick={() => speakEnglish(selectedScenario.initial_ai_message)}
                      className="rounded-md border px-2.5 py-1 text-xs font-medium"
                      style={{ borderColor: "var(--border)" }}
                    >
                      Nghe thử TTS
                    </button>
                  </div>
                  <p className="mt-1 italic font-medium" lang="en">
                    &ldquo;{selectedScenario.initial_ai_message}&rdquo;
                  </p>
                </div>
              </div>

              {selectedScenario.goals?.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-base font-bold">
                    Mục tiêu giao tiếp cần đạt ({selectedScenario.goals.length})
                  </h3>
                  <ul className="grid gap-2">
                    {selectedScenario.goals.map((goal, idx) => (
                      <li key={goal} className="surface-muted px-3.5 py-2.5 text-sm flex items-start gap-2.5">
                        <span className="font-bold" style={{ color: "var(--accent)" }}>
                          {idx + 1}.
                        </span>
                        <span lang="en">{goal}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold">
                    Từ vựng trọng tâm theo tình huống ({selectedScenario.vocabulary_items?.length ?? 0})
                  </h3>
                  <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Bấm &ldquo;Phát âm&rdquo; để nghe mẫu trước khi vào phòng thoại
                  </span>
                </div>

                {!selectedScenario.vocabulary_items?.length ? (
                  <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                    Chưa có từ vựng mẫu cho kịch bản này.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {selectedScenario.vocabulary_items.map((item) => (
                      <div key={`${item.id ?? item.word}`} className="surface-muted p-3.5 space-y-1.5 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-bold text-base" lang="en">
                              {item.word}
                            </span>
                            {item.ipa && (
                              <span className="ms-2 font-mono text-xs" style={{ color: "var(--text-muted)" }}>
                                {item.ipa}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              speakEnglish(
                                item.example_sentence
                                  ? `${item.word}. ${item.example_sentence}`
                                  : item.word
                              )
                            }
                            className="rounded-md border px-2 py-1 text-xs font-medium shrink-0"
                            style={{ borderColor: "var(--border)" }}
                          >
                            Phát âm
                          </button>
                        </div>
                        <p className="font-medium" style={{ color: "var(--accent)" }}>
                          Nghĩa: {item.meaning_vi}
                        </p>
                        {item.example_sentence && (
                          <p className="text-xs italic" lang="en" style={{ color: "var(--text-muted)" }}>
                            VD: &ldquo;{item.example_sentence}&rdquo;
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
