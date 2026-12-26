"use client";

import { vi, exampleFor } from "@/lib/scenarioGuide";
import { useEffect, useRef, useState } from "react";
import { checkGrammar, checkSpeaker, sendTextTurn, transcribeAudio } from "@/lib/api";
import { hasStarter, guidedQuestion, liveHints, nudge, englishSpeech, starter } from "@/lib/beginnerGuide";
import { VoiceActivity } from "@/lib/voiceActivity";
import { LiveAudio } from "@/lib/liveAudio";
import type { ChatTurnResponse, Scenario } from "@/types/chat";

export interface LiveSession {
  scenario: Scenario;
  sessionId: number;
  turnIndex: number;
  opening: string;
  guided: boolean;
  speakerFilter: boolean;
  cachedProfile?: number[] | null;
  onProfileSaved?: (profile: number[]) => void;
  previous?: ChatTurnResponse;
  onTurn: (index: number, result: ChatTurnResponse) => void;
}

const labels = {
  enroll: "Đọc câu mẫu để nhận diện giọng", checking: "Đang kiểm tra giọng…",
  setup: "Đang mở micro…", listening: "Đến lượt bạn nói", talking: "Đang nghe bạn…",
  transcribing: "Đang nhận dạng…", thinking: "Đang chờ phản hồi…", speaking: "AI đang nói",
  stopped: "Đã tắt micro",
};

export function LiveConversation({ session, onClose, onFinish, progress: statusLine }: {session: LiveSession; onClose: () => void; onFinish: () => void; progress: React.ReactNode}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const meter = useRef<HTMLMeterElement>(null);
  const skip = useRef<() => void>(() => {});
  const stop = useRef<() => void>(() => {});
  const [phase, setPhase] = useState<keyof typeof labels>("setup");
  const [error, setError] = useState("");
  const [heard, setHeard] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const first = hasStarter(session.scenario.title) ? starter(session.scenario.title) : {
    reply:session.opening, hint:exampleFor(session.scenario.goals[0])?.[1] || session.scenario.vocabulary_items[0]?.example_sentence || ""
  };
  const [reply, setReply] = useState(session.guided
    ? (session.previous ? guidedQuestion(session.previous.ai_reply) : first.reply) : session.opening);
  const [hint, setHint] = useState(session.previous?.suggested_hints?.[0] || first.hint);
  const [choices, setChoices] = useState(session.previous?.suggested_hints || []);
  const [model, setModel] = useState<string | null | undefined>(undefined);
  const [liveMode, setLiveMode] = useState(true);
  const useLive = useRef(true);
  const disconnectLive = useRef<() => void>(() => {});
  const [fallbackNote, setFallbackNote] = useState("");
  const [preferFlash, setPreferFlash] = useState(false);
  const flashRef = useRef(false);
  const progress = useRef({ next: session.turnIndex, question: reply, answer: hint });
  const repeat = useRef<() => void>(() => {});
  const [reminder, setReminder] = useState("");
  const [enrolling, setEnrolling] = useState(session.speakerFilter && !session.cachedProfile);
  const help = useRef<() => void>(() => {});
  const profileRef = useRef<number[] | null>(session.speakerFilter ? (session.cachedProfile ?? null) : null);
  const [bilingualStt, setBilingualStt] = useState(false);
  const bilingualSttRef = useRef(false);
  bilingualSttRef.current = bilingualStt;
  const [retryKey, setRetryKey] = useState(0);
  const [pending, setPending] = useState(false);

  // Sync cached speaker profile and STT mode when session or speaker filter changes.
  useEffect(() => {
    const saved = session.speakerFilter ? (session.cachedProfile ?? null) : null;
    profileRef.current = saved;
    setEnrolling(session.speakerFilter && !saved);
    setBilingualStt(false);
  }, [session.sessionId, session.speakerFilter, session.cachedProfile]);

  // Show a local suggestion in parallel, without rewriting or delaying the conversation.
  useEffect(() => {
    setSuggestion("");
    if (!heard || heard.length > 2000 || /[ăâđêôơưẠ-ỹàáãèéìíòóõùúý]/i.test(heard)) return;
    const controller = new AbortController();
    checkGrammar(heard, controller.signal).then(([match]) => {
      if (!match || controller.signal.aborted) return;
      const { offset, length, replacement } = match;
      setSuggestion(heard.slice(0, offset) + replacement + heard.slice(offset + length));
    }).catch(() => { /* Local proofreading is optional. */ });
    return () => controller.abort();
  }, [heard]);

  useEffect(() => {
    const modal = dialog.current!;
    if (!modal.open) modal.showModal();
    const controller = new AbortController();
    const { signal } = controller;
    const live = new LiveAudio();
    disconnectLive.current = () => live.close();
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let node: AudioWorkletNode | undefined;
    let gate: VoiceActivity | null = null;
    let profile: number[] | null = session.speakerFilter ? profileRef.current : null;
    let rejected = 0;
    const opening = progress.current.question;
    let index = progress.current.next;
    let idleFrames = 0;
    let answer = progress.current.answer;
    let timer: number | undefined;
    let disposed = false;
    const shutdown = (reason = "") => {
      if (signal.aborted) return;
      controller.abort();
      live.close();
      profile = null;
      gate = null;
      clearTimeout(timer);
      node?.port.close();
      node?.disconnect();
      stream?.getTracks().forEach(track => track.stop());
      void context?.close();
      window.speechSynthesis?.cancel();
      if (!disposed) {
        setPhase("stopped");
        setError(reason);
      }
    };
    stop.current = shutdown;
    const visibility = () => {
      if (document.hidden) shutdown("Đã dừng vì bạn chuyển sang thẻ khác.");
    };
    document.addEventListener("visibilitychange", visibility);

    function listen() {
      if (signal.aborted || !stream) return;
      stream.getAudioTracks()[0].enabled = true;
      const needsSample = session.speakerFilter && !profile;
      gate = new VoiceActivity(needsSample ? 65 : bilingualSttRef.current ? 90 : 60);
      setPhase(needsSample ? "enroll" : "listening");
    }

    function speak(text: string) {
      if (signal.aborted) return;
      const words = englishSpeech(text);
      if (!words) return listen();
      gate = null;
      if (stream) stream.getAudioTracks()[0].enabled = false;
      if (meter.current) meter.current.value = 0;
      setPhase("speaking");
      let finished = false;
      const finish = () => {
        if (finished || signal.aborted) return;
        finished = true;
        clearTimeout(timer);
        timer = window.setTimeout(listen, 350);
      };
      skip.current = () => {
        finish();
        window.speechSynthesis.cancel();
      };
      const utterance = new SpeechSynthesisUtterance(words);
      utterance.lang = "en-US";
      utterance.rate = session.guided ? 0.84 : 0.95;
      const voices = window.speechSynthesis.getVoices?.() || [];
      const voice = voices.find(v => v.lang === "en-US") || voices.find(v => /^en[-_]/i.test(v.lang));
      if (voice) utterance.voice = voice;
      utterance.onend = finish;
      utterance.onerror = () => {
        if (!finished && !signal.aborted) shutdown("Không phát được giọng tiếng Anh. Hãy kiểm tra giọng đọc trên thiết bị.");
      };
      window.speechSynthesis.speak(utterance);
    }

    function promptLearner(message: string) {
      if (!gate || gate.speaking || signal.aborted) return;
      setReminder(message);
      speak(message);
    }
    help.current = () => promptLearner(nudge(18, answer));
    repeat.current = () => {
      if (gate && !gate.speaking) speak(progress.current.question);
    };

    async function processTurn(audio: Blob) {
      const scenarioId = session.scenario.id;
      try {
        if (session.speakerFilter) {
          setPhase("checking");
          const verdict = await checkSpeaker(audio, profile, signal);
          if (signal.aborted) return;
          if (!verdict.accepted) {
            if (++rejected >= 5) {
              shutdown("Nhiều đoạn không rõ giọng. Hãy đến gần mic và bật lại để lấy mẫu mới.");
              return;
            }
            setReminder(!profile ? "Chưa đủ lời nói rõ. Đọc cả câu mẫu một lần nữa nhé."
              : verdict.reason === "short" ? "Chưa nghe rõ. Bạn thử nói thành cụm từ nhé."
              : "Đã bỏ qua đoạn không khớp giọng. Mời bạn nói tiếp.");
            listen();
            return;
          }
          rejected = 0;
          if (!profile) {
            if (!verdict.profile?.length) return shutdown("Không lấy được mẫu giọng.");
            profile = verdict.profile;
            profileRef.current = verdict.profile;
            session.onProfileSaved?.(verdict.profile);
            setEnrolling(false);
            setReminder("");
            speak(opening);
            return;
          }
        }
        if (useLive.current && context) {
          setPhase("thinking");
          setPending(true);
          const result = await live.turn(context, audio, {
            scenario_id: scenarioId, session_id: session.sessionId, guided: session.guided,
            stt_bilingual: bilingualSttRef.current,
            question: progress.current.question.slice(0, 600), turn_index: index,
          }, () => {
            setPhase("speaking");
            skip.current = () => live.stopPlayback();
          });
          if (disposed) return;
          if (result) {
            session.onTurn(index++, result);
            const options = liveHints(result.ai_reply);
            answer = options[0];
            progress.current = {next:index, question:result.ai_reply, answer};
            setHeard(result.user_text);
            setReply(result.ai_reply);
            setModel(result.model_used);
            setChoices(options);
            setHint(answer);
            setError("");
            const resume = () => {
              if (!signal.aborted) timer = window.setTimeout(live.playing ? resume : listen, live.playing ? 80 : 350);
            };
            resume();
            return;
          }
          if (signal.aborted) return;
          setLiveMode(false);
          useLive.current = false;
          setFallbackNote("Live chưa sẵn sàng. Đang dùng Groq và Gemini Flash cho phiên này.");
          setPending(false);
        }
        setPhase("transcribing");
        const stt = await transcribeAudio({ audio, filename: "live.wav", scenarioId, turnIndex: index, guided: bilingualSttRef.current, signal });
        if (signal.aborted) return;
        if (stt.is_fallback || !stt.user_text.trim()) {
          const reason = stt.error_type === "timeout"
            ? "Nhận dạng giọng nói bị quá thời gian (timeout). Lượt này chưa được gửi — mời bạn nói lại."
            : stt.error_type === "rate_limit"
            ? "Dịch vụ nhận dạng đang giới hạn lượt gọi (429). Chờ vài giây rồi nói lại nhé."
            : stt.user_message
            ? `${stt.user_message} Lượt này chưa được gửi — mời bạn nói lại.`
            : "Chưa nhận dạng được lời nói. Lượt này chưa được gửi — mời bạn nói lại.";
          setError(reason);
          listen();
          return;
        }
        setError("");
        setHeard(stt.user_text);
        setReply("");
        setPhase("thinking");
        // Once submitted, keep the session index in sync even if the mic is stopped.
        setPending(true);
        const result = await sendTextTurn({
          liveQuestion: progress.current.question, preferFlash: flashRef.current,
          scenarioId, sessionId: session.sessionId, turnIndex: index, guided: session.guided, userText: stt.user_text,
        });
        if (disposed) return;
        session.onTurn(index++, {
          ...result, stt_ms: stt.stt_ms,
          total_ms: result.total_ms == null ? null : result.total_ms + stt.stt_ms,
        });
        const question = session.guided ? guidedQuestion(result.ai_reply) : result.ai_reply;
        answer = result.suggested_hints?.[0] || "Could you repeat that?";
        progress.current = { next: index, question, answer };
        setModel(result.model_used);
        setChoices(result.suggested_hints || []);
        setHint(answer);
        setReply(question);
        if (result.is_fallback || result.is_mock) {
          shutdown("Đã nhận phản hồi mẫu. Dừng tự động để tránh tiếp tục gọi AI.");
        } else speak(question);
      } catch (err) {
        shutdown(err instanceof Error ? err.message : "Không thể gửi lượt thoại.");
      } finally {
        if (!disposed) setPending(false);
      }
    }

    async function begin() {
      if (signal.aborted) return;
      if (document.hidden) return visibility();
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode || !window.speechSynthesis) {
        shutdown("Trình duyệt chưa hỗ trợ. Hãy thử Chrome trên localhost hoặc HTTPS.");
        return;
      }
      window.speechSynthesis.cancel();
      document.querySelectorAll("audio").forEach(audio => audio.pause());
      context = new AudioContext({ sampleRate: 16000 });
      await context.resume();
      if (signal.aborted) return;
      await context.audioWorklet.addModule("/voice-frames.js");
      if (signal.aborted) return;
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (signal.aborted) { mic.getTracks().forEach(t => t.stop()); return; }
      stream = mic;
      const track = mic.getAudioTracks()[0];
      track.enabled = false;
      track.onended = () => shutdown("Micro đã ngắt kết nối.");
      node = new AudioWorkletNode(context, "voice-frames");
      node.onprocessorerror = () => shutdown("Không xử lý được âm thanh.");
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (!gate || signal.aborted) return;
        const wasSpeaking = gate.speaking;
        const state = gate.push(data);
        if (meter.current) meter.current.value = gate.level;
        if (wasSpeaking && !gate.speaking) setPhase(session.speakerFilter && !profile ? "enroll" : "listening");
        if (!wasSpeaking && gate.speaking) {
          setPhase("talking");
          setReminder("");
          idleFrames = 0;
        }
        if (session.guided && (!session.speakerFilter || profile) && !gate.speaking && !gate.starting) {
          idleFrames++;
          if (idleFrames >= 1500) return shutdown("Đã tạm dừng sau 30 giây chờ. Bạn có thể bật lại mic để tiếp tục.");
          const cue = nudge(idleFrames / 50, answer);
          if (cue) return promptLearner(cue);
        }
        if (state === "idle") shutdown("Không nghe thấy giọng nói trong 30 giây.");
        if (state === "ready") {
          const audio = gate.wav(context!.sampleRate);
          gate = null;
          track.enabled = false;
          if (meter.current) meter.current.value = 0;
          void processTurn(audio);
        }
      };
      const highpass = context.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 95;
      context.createMediaStreamSource(mic).connect(highpass);
      highpass.connect(node).connect(context.destination);
      if (session.speakerFilter && !profile) listen();
      else speak(opening);
    }
    // Defer acquisition so the development StrictMode cleanup can cancel it.
    queueMicrotask(() => void begin().catch(() => shutdown("Không mở được micro. Hãy kiểm tra quyền micro và thiết bị âm thanh.")));
    return () => {
      disposed = true;
      shutdown();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [session, retryKey]);

  function restartMic() {
    setError("");
    setReminder("");
    setPhase("setup");
    setRetryKey(prev => prev + 1);
  }

  function leave() {
    stop.current();
    if (!pending) {
      dialog.current?.close();
      onClose();
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="live-title" onCancel={e => { e.preventDefault(); leave(); }}>
      <div className="space-y-5 p-5 sm:p-7">
        <div className="vt-session-strip">{statusLine}</div>
        <h2 id="live-title" className="text-lg font-bold">{vi(session.scenario.title)}</h2>
        <div className="flex flex-wrap gap-2 justify-between items-center text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={liveMode} disabled={pending || phase === "talking" || phase === "checking" || phase === "transcribing"}
              onChange={e => { disconnectLive.current(); useLive.current = e.target.checked; setLiveMode(e.target.checked); setFallbackNote(""); }} />
            Gemini Live · Giọng nói trực tiếp
          </label>
          {!liveMode && <label className="flex items-center gap-2">
            <input type="checkbox" checked={preferFlash} disabled={pending}
              onChange={e => { flashRef.current = e.target.checked; setPreferFlash(e.target.checked); }} />
            Ưu tiên Gemini 3.8 Flash
          </label>}
          {model && <span>Lượt vừa rồi · {model}</span>}
        </div>
        {fallbackNote && <p role="status" className="text-sm">{fallbackNote}</p>}
        <div className="surface-muted rounded-xl p-5 text-center space-y-3">
          <p role="status" className="text-xl font-semibold">{labels[phase]}</p>
          <meter ref={meter} aria-label="Âm lượng micro" className="w-full h-4" min="0" max="1" />
          {enrolling && phase !== "stopped" ? <>
            <p className="text-sm">Đọc một mình ở nơi yên tĩnh, sau đó ngừng một chút.</p>
            <p className="text-lg font-medium">“Hôm nay tôi luyện nói tiếng Anh. Tôi muốn gọi một ly cà phê sữa đá và một chiếc bánh.”</p>
          </> : <>
            <p className="text-sm">{bilingualStt ? "Nói tiếng Anh hoặc tiếng Việt rồi nghỉ 1,8 giây" : "Nói tiếng Anh rồi nghỉ 1,2 giây"} để gửi. Mỗi lượt tối đa 30 giây.</p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button type="button"
                disabled={pending || phase === "talking" || phase === "checking" || phase === "transcribing"}
                onClick={() => {
                  if (!bilingualStt) return;
                  disconnectLive.current();
                  setBilingualStt(false);
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold border transition disabled:opacity-50 ${!bilingualStt ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-700 border-slate-300"}`}>
                Chỉ tiếng Anh (chính xác hơn)
              </button>
              <button type="button"
                disabled={pending || phase === "talking" || phase === "checking" || phase === "transcribing"}
                onClick={() => {
                  if (bilingualStt) return;
                  disconnectLive.current();
                  setBilingualStt(true);
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold border transition disabled:opacity-50 ${bilingualStt ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-700 border-slate-300"}`}>
                Song ngữ Anh – Việt
              </button>
            </div>
          </>}
        </div>
        {heard && <p><strong lang="vi">Bạn · </strong>{heard}</p>}
        {suggestion && suggestion !== heard && (
          <p className="text-sm" style={{color:"var(--ok-text)"}}>Gợi ý LanguageTool · <span lang="en">{suggestion}</span></p>
        )}
        {!enrolling && reply && <p><strong>{session.scenario.ai_role} · </strong>{reply}</p>}
        {!enrolling && session.guided && reply && (
          <div className="space-y-2 rounded-xl p-4" style={{background:"var(--ok-bg)", color:"var(--ok-text)"}}>
            <p className="text-sm">Bạn có thể trả lời ngắn như sau</p>
            <div className="flex flex-wrap gap-2" lang="en">
              {Array.from(new Set([hint, ...choices])).slice(0,3).map(item => (
                <span key={item} className="rounded-lg border px-3 py-2 font-semibold">{item}</span>
              ))}
            </div>
            <button type="button" className="tap-target underline disabled:opacity-50"
              disabled={phase !== "listening"} onClick={() => help.current()}>Nghe câu mẫu</button>
          </div>
        )}
        {reminder && <p role="status">{reminder}</p>}
        {error && <p role="alert" style={{color:"var(--danger-text)"}}>{error}</p>}
        {pending && phase === "stopped" && <p>Đang chờ lưu lượt vừa gửi…</p>}
        <div className="flex flex-wrap justify-end gap-3">
          {phase === "listening" && reply && (
            <button type="button" className="tap-target border rounded-lg px-4" onClick={() => repeat.current()}>Nghe lại câu hỏi</button>
          )}
          {phase === "speaking" && <button type="button" className="tap-target border rounded-lg px-4" onClick={() => skip.current()}>Bỏ qua lời đọc</button>}
          {phase === "stopped" && !pending && (
            <button type="button" className="tap-target rounded-lg px-4 py-2 font-semibold bg-blue-600 text-white hover:bg-blue-700"
              onClick={restartMic}>
              Bật lại micro
            </button>
          )}
          <button type="button" className="vt-btn" disabled={pending} onClick={onFinish}>Kết thúc và xem báo cáo</button>
          <button type="button" className="tap-target rounded-lg px-4 py-2 font-semibold" disabled={pending && phase === "stopped"}
            style={{background:"var(--danger-bg)",color:"var(--danger-text)"}} onClick={leave}>
            {phase === "stopped" ? "Về phòng luyện" : "Dừng rảnh tay"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
