import { useEffect, useState } from "react";
import { BookOpen, Mic, Volume2 } from "lucide-react";
import type { Scenario, TurnLogItem } from "@/types/chat";
import { exampleFor, vi } from "@/lib/scenarioGuide";
import { englishSpeech, hasStarter, starter } from "@/lib/beginnerGuide";

interface Props {
  scenario: Scenario;
  response?: TurnLogItem["response"];
  live: boolean;
  busy?: boolean;
  topTools?: React.ReactNode;
  chatComposer?: React.ReactNode;
  extraActions?: React.ReactNode;
  footerNote?: React.ReactNode;
  onLive: () => void;
  onManual?: () => void;
}

export function ConversationPreview({
  scenario: selected,
  response,
  live,
  busy,
  topTools,
  chatComposer,
  extraActions,
  footerNote,
  onLive,
  onManual,
}: Props) {
  const [vocab, setVocab] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const intro = starter(selected.title);
  const customOpening = !hasStarter(selected.title) && selected.initial_ai_message;
  const question = response?.ai_reply || customOpening || englishSpeech(intro.reply);
  const answer = response ? response.user_text : customOpening ? exampleFor(selected.goals[0])?.[1] || selected.vocabulary_items[0]?.example_sentence : intro.hint;

  useEffect(() => {
    setVocab(false);
    setAudioError(false);
  }, [response]);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  function play(text: string) {
    const words = englishSpeech(text);
    if (!words || !window.speechSynthesis) return setAudioError(true);
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(words);
    speech.lang = "en-US";
    speech.rate = 0.85;
    speech.onerror = (e) => {
      if (!["canceled", "interrupted"].includes(e.error)) setAudioError(true);
    };
    setAudioError(false);
    window.speechSynthesis.speak(speech);
  }

  return (
    <div className="vt-preview">
      <header className="vt-preview-head">
        <div>
          <span className="vt-meta-badge">
            {vi(selected.category)} · <b>{selected.difficulty_level}</b>
          </span>
          <h2>{vi(selected.title)}</h2>
        </div>
        <button type="button" className="vt-vocab-toggle" onClick={() => setVocab(!vocab)}>
          <BookOpen size={16} />
          {vocab ? "Hội thoại" : "Từ vựng"}
        </button>
      </header>
      {topTools}
      {vocab ? (
        <div className="vt-words">
          {selected.vocabulary_items?.length
            ? selected.vocabulary_items.map((v) => (
                <button type="button" key={v.word} onClick={() => play(v.word)}>
                  <Volume2 size={16} />
                  <b>{v.word}</b> <span>{v.meaning_vi}</span>
                </button>
              ))
            : <p className="p-4 text-sm">Chưa có từ vựng cho bài này.</p>}
        </div>
      ) : (
        <div className={chatComposer ? "vt-chat-shell" : undefined}>
          <div
            className={response ? "vt-dialogue vt-actual" : "vt-dialogue"}
            style={chatComposer ? { border: 0, borderRadius: 0, background: "transparent" } : undefined}
            aria-live="polite"
          >
            <div className="vt-ai-line">
              <p>AI · {vi(selected.ai_role)}</p>
              <button
                type="button"
                className="vt-sample"
                onClick={() => play(question)}
                disabled={!englishSpeech(question)}
              >
                <Volume2 size={20} aria-label="Nghe AI đọc" />
                <span>{question}</span>
              </button>
            </div>
            {answer && (
              <div className="vt-user-line">
                <p>Bạn · {vi(selected.user_role)}</p>
                {response ? (
                  <div className="vt-sample">{answer}</div>
                ) : (
                  <button type="button" className="vt-sample" onClick={() => play(answer)}>
                    <Volume2 size={20} aria-label="Nghe câu trả lời mẫu" />
                    <span lang="en">{answer}</span>
                  </button>
                )}
              </div>
            )}
          </div>
          {chatComposer}
        </div>
      )}
      {audioError && <p role="alert">Không thể phát giọng đọc trên thiết bị này.</p>}
      <div className="vt-preview-foot">
        <div className="vt-actions">
          {live && (
            <button type="button" className="vt-btn dark-btn" disabled={busy} onClick={onLive}>
              <Mic size={20} /> Bật mic luyện nói
            </button>
          )}
          {onManual && (
            <button type="button" className="vt-btn" onClick={onManual}>
              Luyện từng lượt
            </button>
          )}
          {extraActions}
        </div>
        {live && <small>Âm thanh được xử lý qua Groq Whisper &amp; Gemini.</small>}
        {footerNote}
      </div>
    </div>
  );
}
