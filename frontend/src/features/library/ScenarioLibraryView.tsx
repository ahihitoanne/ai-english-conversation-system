"use client";

import { useSupport } from "./LessonSupport";
import { englishSpeech } from "@/lib/beginnerGuide";
import { BookOpen, Check, Volume2, Mic, RotateCcw, ArrowRight } from "lucide-react";
import { exampleFor, levelNames, vi } from "@/lib/scenarioGuide";
import "./library.css";
import "./course.css";
import extensionLabels from "@/lib/extensionLabels.json";
import { useEffect, useState } from "react";
import type { Scenario } from "@/types/chat";
import { matchesScenario } from "@/lib/scenarioGuide";
import { getApiBaseUrl, requestJson } from "@/lib/api/client";

import type { Workspace } from "../workspace/useWorkspace";

export function ScenarioLibraryView({workspace: w}: {workspace: Workspace}) {
  const { scenarios, libraryFilters: filters, setLibraryFilters, currentUser } = w;
  const [practiced, setPracticed] = useState<number[] | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const {libraryPage: page, setLibraryPage: setPage} = w;
  useEffect(() => {
    if (!currentUser) return;
    const controller = new AbortController();
    requestJson<number[]>(getApiBaseUrl() + "/chat/practiced", {signal: controller.signal})
      .then(setPracticed).catch(() => { if (!controller.signal.aborted) setHistoryError(true); });
    return () => controller.abort();
  }, [currentUser?.id]);
  const completed = new Set(practiced);
  const filtered = scenarios.filter(s =>
    (!filters.difficulty || s.difficulty_level === filters.difficulty) &&
    (!filters.category || s.category === filters.category) &&
    (!filters.search.trim() || matchesScenario(s,filters.search)));
  const size = 9;
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, pages);
  const update = (change: Partial<typeof filters>) => {
    setPage(1);
    setLibraryFilters({...filters,...change});
  };
  const choose = (id: number) => w.setActiveView("lesson", id);
  const next = filtered.find(s => !completed.has(s.id) && s.difficulty_level === (currentUser?.level || "A1"))
    ?? filtered.find(s => !completed.has(s.id));
  if (w.scenariosLoading) return <p role="status">Đang tải thư viện…</p>;
  if (w.scenariosError) return <p role="alert">{w.scenariosError} <button className="vt-btn" onClick={() => w.loadBackendData()}>Thử lại</button></p>;
  if (w.activeView === "lesson") {
    const lesson = scenarios.find(s => s.id === w.lessonId);
    return <main className="vt-library">
      <div className="vt-course-top">
        <button className="vt-btn" onClick={() => w.navigate("library")}>← Thư viện</button>
        <strong>Chuẩn bị trước khi nói</strong>
        <button className="vt-btn" onClick={() => w.navigate("dictionary")}><BookOpen size={17}/>Tra từ</button>
      </div>
      {lesson ? <Lesson key={lesson.id} scenario={lesson} live={!w.manualFallbackMode && !w.isSubmitting}
        start={w.handleStartPracticeFromLibrary}/> : <p role="alert">Bài này không còn hiển thị.</p>}
    </main>;
  }
  return <main className="vt-library">
    <header>
      <div className="vt-course-top"><h1>Thư viện tình huống</h1><span>{scenarios.length} bài · {new Set(scenarios.map(s => s.category)).size} chủ đề</span></div>
      <div className="vt-course-levels" aria-label="Lọc theo trình độ">
        {["","A1","A2","B1","B2","C1"].map(code => <button key={code} aria-pressed={filters.difficulty === code}
          onClick={() => update({difficulty:code})}><b>{code || "Tất cả"}</b><span>{levelNames[code] || "Trình độ"}</span></button>)}
      </div>
      <form role="search" onSubmit={e => e.preventDefault()}>
        <input type="search" aria-label="Tìm bài" placeholder="Tìm bài hoặc từ vựng…" value={filters.search} onChange={e => update({search:e.target.value})}/>
        <select aria-label="Chủ đề" value={filters.category} onChange={e => update({category:e.target.value})}>
          <option value="">Mọi chủ đề</option>
          {Array.from(new Set(scenarios.map(s => s.category))).sort((a,b) => vi(a).localeCompare(vi(b),"vi")).map(name =>
            <option key={name} value={name}>{vi(name)}</option>)}
        </select>
        <button type="button" className="vt-btn" onClick={() => update({search:"",category:"",difficulty:""})}><RotateCcw size={17}/>Đặt lại</button>
      </form>
    </header>
    <div className="vt-progress">
      <div aria-live="polite"><strong>{filtered.length} bài phù hợp</strong>
        {practiced && <> · Đã luyện {filtered.filter(s => completed.has(s.id)).length} bài</>}
        {historyError && " · Chưa tải được tiến độ"}
      </div>
      {next && <button onClick={() => choose(next.id)}>Gợi ý · {vi(next.title)} <ArrowRight size={16}/></button>}
    </div>
    {!filtered.length && <p>Thử từ khóa ngắn hơn hoặc đặt lại bộ lọc.</p>}
    <div className="vt-deck">
      {filtered.slice((current-1)*size,current*size).map(s => <button key={s.id} onClick={() => choose(s.id)}>
        <span><i aria-hidden="true">{symbols[s.title] || symbols[s.category] || "💬"}</i>
          <b>{s.difficulty_level} · {vi(s.category)}</b>{completed.has(s.id) && <Check aria-label="Đã luyện" size={18}/>}</span>
        <strong>{vi(s.title)}</strong><small lang="en">{s.title}</small>
        <span>{s.goals.length} nhiệm vụ · {s.vocabulary_items.length} từ <ArrowRight size={18}/></span>
      </button>)}
    </div>
    {pages>1 && <div className="vt-pager">
      <button className="vt-btn" disabled={current===1} onClick={() => {setPage(current-1);window.scrollTo(0,0)}}>← Trước</button>
      <span>Trang {current}/{pages}</span>
      <button className="vt-btn" disabled={current===pages} onClick={() => {setPage(current+1);window.scrollTo(0,0)}}>Sau →</button>
    </div>}
  </main>;
}

const challenges: Record<string,string> = {
  Food:"Hỏi xem có thể thay đổi một yêu cầu vào phút cuối không.",
  Social:"Bạn và người đối diện hiểu khác nhau. Hãy hỏi lại để xác nhận.",
  Professional:"Bạn chỉ còn một phút. Hãy tóm tắt đề nghị quan trọng nhất.",
  Technology:"Người nghe không quen với thuật ngữ kỹ thuật. Giải thích bằng một ví dụ.",
  Environment:"Có người phản đối vì chi phí. Hãy đề xuất một cách ít tốn kém hơn.",
  Banking:"Một khoản phí chưa rõ ràng. Hỏi lại trước khi đồng ý.",
  Travel:"Lịch trình thay đổi. Đề nghị một phương án khác.",
  Shopping:"Phương án đầu tiên không khả dụng. Hỏi xem còn lựa chọn nào khác.",
  Academic:"Người đối diện chưa hiểu ý bạn. Hãy nói lại bằng cách khác.",
  Hobbies:"Bạn của bạn chưa từng thử hoạt động này. Hãy giải thích cách bắt đầu.",
  Housing:"Bạn phát hiện một điểm bất tiện. Nêu vấn đề và gợi ý cách xử lý.",
  Healthcare:"Bạn chưa hiểu một thuật ngữ. Hãy nhờ giải thích bằng từ đơn giản.",
  Transport:"Bạn sắp muộn. Hỏi về cách nhanh nhất để giải quyết.",
  "Daily Life":"Bạn cần đổi kế hoạch. Hãy giải thích lý do và đề xuất giờ khác."
};
const symbols: Record<string, string> = {
  Food:"🥐", Academic:"🎓", Shopping:"🛍️", Travel:"✈️", Social:"🤝", Housing:"🏡",
  Professional:"💼", Technology:"💻", Environment:"🌱", Banking:"🏦", Hobbies:"🎨",
  Healthcare:"🩺", Transport:"🚌", "Daily Life":"☀️",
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
  start: Workspace["handleStartPracticeFromLibrary"];
}) {
  const {data:support} = useSupport(s.id);
  const [index, setIndex] = useState(0);
  const [audioError, setAudioError] = useState(false);
  const example = exampleFor(s.goals[index]);
  const cue = Object.hasOwn(extensionLabels, s.goals[index]) ? s.vocabulary_items[index] : undefined;
  const phrase = example?.[1] || cue?.example_sentence || s.initial_ai_message;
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
        <span aria-hidden="true">{symbols[s.title] || symbols[s.category] || "💬"}</span>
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
          {vi(s.title) !== s.title && <p lang="en">{s.title}</p>}
          <p>
            Bạn là {vi(s.user_role).toLocaleLowerCase("vi")} · AI là{" "}
            {vi(s.ai_role).toLocaleLowerCase("vi")}
          </p>
        </div>
      </header>
      <div className="vt-brief"><b>Bối cảnh</b> · {vi(s.context_description)}
        <p><b>{support.challenge ? "Tình huống phát sinh" : "Thử thách tự luyện"}</b> · {support.challenge || challenges[s.category] || vi(s.goals[s.goals.length - 1] || s.initial_ai_message)}</p>
      </div>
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
          <h3>{example || cue?.example_sentence ? "Bạn thử nói nhé" : "Nghe AI mở đầu"}</h3>
          <div aria-live="polite">
            <button
              className="vt-sample"
              onClick={() => play(phrase)}
            >
              <Volume2 size={24} aria-label="Nghe mẫu" />
              <span lang="en">{phrase}</span>
            </button>
            {example ? <p>{example[2] || example[0]}</p> : cue?.example_sentence &&
              <p>{cue.word} · {cue.meaning_vi}</p>}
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
      {support.dialogue.length > 0 && <details>
        <summary>Đọc thử hội thoại dự phòng</summary>
        <p>Tự luyện theo từng lượt. Phần đọc thử không tính điểm.</p>
        {support.dialogue.map((line,i)=><div className="vt-glossary" key={i}>
          <button onClick={()=>play(line.reply)}><Volume2 size={16}/> <strong>AI</strong> · {line.reply}</button>
          <button onClick={()=>play(line.hint)}><Volume2 size={16}/> <strong>Bạn</strong> · {line.hint}</button>
        </div>)}
      </details>}
      {support.phrases.length > 0 && <details open><summary>Mẫu câu giao tiếp</summary>
        <div className="vt-glossary">{support.phrases.map((line,i)=>
          <button key={i} onClick={()=>play(line.reply)}><Volume2 size={16}/> {line.reply}<p>{line.hint}</p></button>
        )}</div></details>}
      <details open>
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
