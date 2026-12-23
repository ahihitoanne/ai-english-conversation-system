"use client";

import { englishSpeech } from "@/lib/beginnerGuide";
import { BookOpen, Check, Search, Volume2, Mic, RotateCcw, ArrowRight } from "lucide-react";
import { exampleFor, levelNames, vi } from "@/lib/scenarioGuide";
import "./library.css";
import { useEffect, useState } from "react";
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
  onStartPractice: (scenario: Scenario, handsFree?: boolean) => void;
  handsFreeAvailable: boolean;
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
  handsFreeAvailable,
}: ScenarioLibraryViewProps) {
  const [searchDraft, setSearchDraft] = useState(filters.search);
  const [categoryDraft, setCategoryDraft] = useState(filters.category);
  const [difficultyDraft, setDifficultyDraft] = useState(filters.difficulty);

  const selectedScenario =
    scenarios.find((s) => s.id === selectedScenarioId) ?? scenarios[0] ?? null;

  return (
    <main className="vt-library">
      <header>
        <h1>Bạn muốn luyện gì?</h1>
        <form
          role="search"
          aria-label="Lọc bài học"
          onSubmit={(e) => {
            e.preventDefault();
            onApplyFilters({
              search: searchDraft.trim(),
              category: categoryDraft,
              difficulty: difficultyDraft,
            });
          }}
        >
          <input
            type="search"
            aria-label="Tìm bài"
            placeholder="Cà phê, sân bay, mua áo…"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
          />
          <select
            aria-label="Chủ đề"
            value={categoryDraft}
            onChange={(e) => setCategoryDraft(e.target.value)}
          >
            <option value="">Mọi chủ đề</option>
            {(topics.length
              ? topics.map((t) => t.name)
              : Array.from(new Set(scenarios.map((s) => s.category)))
            ).map((name) => (
              <option key={name} value={name}>
                {vi(name)}
              </option>
            ))}
          </select>
          <select
            aria-label="Trình độ"
            value={difficultyDraft}
            onChange={(e) => setDifficultyDraft(e.target.value)}
          >
            <option value="">Mọi trình độ</option>
            {DIFFICULTIES.map((code) => (
              <option key={code} value={code}>
                {code} · {levelNames[code]}
              </option>
            ))}
          </select>
          <button className="vt-btn dark-btn" disabled={isLoading}>
            <Search size={18} /> Tìm
          </button>
          <button
            type="button"
            className="vt-btn"
            aria-label="Xóa bộ lọc"
            title="Xóa bộ lọc"
            onClick={() => {
              setSearchDraft("");
              setCategoryDraft("");
              setDifficultyDraft("");
              onApplyFilters({ search: "", category: "", difficulty: "" });
            }}
          >
            <RotateCcw size={18} />
          </button>
        </form>
      </header>
      {isLoading ? (
        <p role="status">Đang tìm bài…</p>
      ) : loadError ? (
        <p role="alert">
          Chưa tải được bài học.{" "}
          <button className="underline" onClick={() => onApplyFilters({ ...filters })}>
            Thử lại
          </button>
        </p>
      ) : !selectedScenario ? (
        <p role="status">
          Chưa có bài phù hợp.{" "}
          <button
            className="underline"
            onClick={() => onApplyFilters({ search: "", category: "", difficulty: "" })}
          >
            Xem tất cả bài
          </button>
        </p>
      ) : (
        <>
          {scenarios.length > 1 && (
            <nav aria-label="Chọn bài">
              {scenarios.map((s) => (
                <button
                  key={s.id}
                  aria-pressed={selectedScenario.id === s.id}
                  onClick={() => onSelectScenario(s.id)}
                >
                  {selectedScenario.id === s.id && <Check size={16} />}
                  {vi(s.title)} <small>{s.difficulty_level}</small>
                </button>
              ))}
            </nav>
          )}
          <Lesson
            key={selectedScenario.id}
            scenario={selectedScenario}
            live={handsFreeAvailable}
            start={onStartPractice}
          />
        </>
      )}
    </main>
  );
}

const symbols: Record<string, string> = {
  "Shopping at a Clothing Store": "🛍️",
  "Ordering at a Coffee Shop": "☕",
  "Airport Flight Check-in": "✈️",
  "IT Internship Interview": "💼",
  "Software Daily Scrum Meeting": "💻",
};

function Lesson({
  scenario: s,
  live,
  start,
}: {
  scenario: Scenario;
  live: boolean;
  start: ScenarioLibraryViewProps["onStartPractice"];
}) {
  const [index, setIndex] = useState(0);
  const [audioError, setAudioError] = useState(false);
  const example = exampleFor(s.goals[index]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  function play(text: string) {
    if (!window.speechSynthesis) return setAudioError(true);
    window.speechSynthesis.cancel();
    const words = englishSpeech(text);
    if (!words) return;
    const voice = new SpeechSynthesisUtterance(words);
    voice.lang = "en-US";
    voice.rate = 0.85;
    voice.onerror = (e) => {
      if (!["interrupted", "canceled"].includes(e.error)) setAudioError(true);
    };
    setAudioError(false);
    window.speechSynthesis.speak(voice);
  }

  return (
    <article className="vt-lesson">
      <header>
        <span aria-hidden="true">{symbols[s.title] || "💬"}</span>
        <div>
          <small>
            {vi(s.category)}{" "}
            {s.difficulty_level && (
              <>
                {" "}
                · {s.difficulty_level} {levelNames[s.difficulty_level]}
              </>
            )}
          </small>
          <h2>{vi(s.title)}</h2>
          <p>
            Bạn là {vi(s.user_role).toLocaleLowerCase("vi")} · AI là{" "}
            {vi(s.ai_role).toLocaleLowerCase("vi")}
          </p>
        </div>
      </header>
      <div className="vt-lesson-body">
        {s.goals.length > 0 && (
          <section>
            <h3>Nhiệm vụ của bạn</h3>
            {s.goals.map((goal, i) => (
              <button
                className="vt-task"
                key={goal}
                aria-pressed={i === index}
                onClick={() => {
                  window.speechSynthesis?.cancel();
                  setIndex(i);
                }}
              >
                <b>{i + 1}</b>
                {vi(goal)}
                <ArrowRight size={18} />
              </button>
            ))}
          </section>
        )}
        <section className="vt-try">
          <h3>{example ? "Bạn thử nói nhé" : "Nghe AI mở đầu"}</h3>
          <div aria-live="polite">
            <button
              className="vt-sample"
              onClick={() => play(example?.[1] || s.initial_ai_message)}
            >
              <Volume2 size={24} aria-label="Nghe mẫu" />
              <span lang="en">{example?.[1] || s.initial_ai_message}</span>
            </button>
            {example && <p>{example[2]}</p>}
          </div>
          <div className="vt-actions">
            {live && (
              <button className="vt-btn dark-btn" onClick={() => start(s, true)}>
                <Mic size={20} /> Bật mic luyện nói
              </button>
            )}
            <button className="vt-btn" onClick={() => start(s, false)}>
              Luyện từng lượt
            </button>
          </div>
          {live && <small>Âm thanh được gửi đến Gemini Live hoặc Groq.</small>}
        </section>
      </div>
      {audioError && <p role="alert">Không phát được giọng đọc trên thiết bị này.</p>}
      <details>
        <summary>
          <BookOpen size={18} /> Từ vựng ({s.vocabulary_items.length})
        </summary>
        <div className="vt-glossary">
          {s.vocabulary_items.map((item) => (
            <button
              key={item.id ?? item.word}
              onClick={() => play([item.word, item.example_sentence].filter(Boolean).join(". "))}
            >
              <Volume2 size={16} /> <strong lang="en">{item.word}</strong> {item.ipa}
              <p>{item.meaning_vi}</p>
              {item.example_sentence && <small lang="en">{item.example_sentence}</small>}
            </button>
          ))}
        </div>
      </details>
      <details>
        <summary> Bối cảnh và lời chào của AI</summary>
        <p>{vi(s.context_description)}</p>
        <button className="vt-sample" onClick={() => play(s.initial_ai_message)}>
          <Volume2 size={18} />
          <span lang="en">{s.initial_ai_message}</span>
        </button>
        <p lang="en">
          {s.title} · {s.context_description}
        </p>
        <ol className="list-decimal pl-5" lang="en">
          {s.goals.map((goal) => (
            <li key={goal}>{goal}</li>
          ))}
        </ol>
      </details>
    </article>
  );
}
