"use client";

import { useEffect, useRef, useState } from "react";
import { checkGrammar, type Transcription } from "@/lib/api";
import { englishSuggestions } from "@/lib/englishSuggestions";

export interface VoiceDraft {
  source: "mic" | "file";
  audio: Blob;
  scenarioId: number;
  sessionId: number | null;
  turnIndex: number;
  transcription: Promise<Transcription> | null;
}

interface Props {
  draft: VoiceDraft;
  onCancel: () => void;
  onRetry: () => void;
  onConfirm: (text: string, sttMs?: number) => Promise<void>;
}

export function TranscriptReview({ draft, onCancel, onRetry, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [original, setOriginal] = useState("");
  const [undo, setUndo] = useState<string[]>([]);
  const [grammar, setGrammar] = useState<{input: string; status: string; items: {label: string; text: string}[]}>();
  const suggestions = englishSuggestions(text);
  if (grammar?.input === text) {
    for (const item of grammar.items) {
      if (!suggestions.some(s => s.text === item.text)) suggestions.push(item);
    }
  }
  useEffect(() => {
    if (!text.trim() || text.length > 2000) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const matches = await checkGrammar(text, controller.signal);
        if (controller.signal.aborted) return;
        const items = matches.map(({ offset, length, replacement, message }) => ({
          label: "LanguageTool · " + message,
          text: text.slice(0, offset) + replacement + text.slice(offset + length),
        })).filter(item => item.text !== text);
        setGrammar({ input: text, items, status: "LanguageTool đã kiểm tra trên máy chủ nội bộ." });
      } catch {
        if (!controller.signal.aborted) setGrammar({ input: text, items: [], status: "LanguageTool chưa sẵn sàng. Vẫn có thể dùng sửa nhanh." });
      }
    }, 550);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text]);
  const [sttMs, setSttMs] = useState<number>();
  const [loading, setLoading] = useState(!!draft.transcription);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const modal = dialog.current!;
    const audioUrl = URL.createObjectURL(draft.audio);
    setUrl(audioUrl);
    modal.showModal();
    let active = true;
    draft.transcription?.then((result) => {
      if (!active) return;
      if (result.is_fallback || !result.user_text.trim()) {
        setError("Chưa nhận dạng được. Hãy nghe lại và nhập lời của bạn hoặc thử bản ghi khác.");
      } else {
        setText(result.user_text);
        setOriginal(result.user_text);
        setSttMs(result.stt_ms);
      }
    }).catch(() => {
      if (active) setError("Nhận dạng thất bại. Bạn có thể tự nhập lời nói bên dưới.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      modal.close();
      URL.revokeObjectURL(audioUrl);
    };
  }, [draft]);

  useEffect(() => {
    if (!loading) editor.current?.focus();
  }, [loading]);

  async function confirm() {
    if (sending || loading || !text.trim()) return;
    setSending(true);
    setError("");
    try {
      await onConfirm(text.trim(), sttMs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gửi chưa thành công. Vui lòng thử lại.");
      setSending(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="review-title" onCancel={(event) => {
      event.preventDefault();
      if (!sending) onCancel();
    }}>
      <div className="p-5 sm:p-6 space-y-4">
        <h2 id="review-title" className="text-xl font-bold">Xác nhận lời nói</h2>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          {draft.transcription
            ? "Nghe lại và sửa những từ hệ thống nghe nhầm. Chỉ câu bạn xác nhận mới được gửi để nhận góp ý."
            : "Chế độ câu mẫu không gọi AI. Hãy nghe và nhập lại lời của bạn. Âm thanh chỉ phát trên thiết bị này."}
        </p>
        {url && <audio aria-label="Nghe lại bản ghi" controls src={url} className="w-full" />}
        <div role="status">{loading && "Đang nhận dạng tiếng Anh…"}</div>
        {error && <p role="alert" style={{ color: "var(--danger-text)" }}>{error}</p>}
        {!loading && (
          <div className="space-y-2">
            <label htmlFor="review-text" className="font-semibold">Nội dung bạn đã nói</label>
            <textarea id="review-text" ref={editor} lang="en" spellCheck rows={3} value={text}
              disabled={sending} onChange={(e) => { setText(e.target.value); setUndo([]); }}
              className="surface-muted w-full rounded-lg p-3 text-base" />
            {undo.length > 0 && (
              <button type="button" disabled={sending} className="mr-4 text-sm underline"
                onClick={() => {
                  setText(undo[undo.length - 1]);
                  setUndo(undo.slice(0, -1));
                }}>Hoàn tác sửa nhanh</button>
            )}
            {original && original !== text && (
              <button type="button" disabled={sending} className="text-sm underline"
                onClick={() => { setText(original); setUndo([]); }}>Khôi phục bản nhận dạng</button>
            )}
            {text.trim() && <p className="text-xs" style={{color:"var(--text-muted)"}}>
              {text.length > 2000 ? "LanguageTool hỗ trợ tối đa 2.000 ký tự." :
                grammar?.input === text ? grammar.status : "Đang kiểm tra ngữ pháp trên máy chủ nội bộ…"}
            </p>}
            {suggestions.map((item) => (
              <div key={item.text} className="surface-muted rounded-lg p-3 space-y-2">
                <p className="text-sm font-semibold">{item.label}</p>
                <p lang="en" className="break-words">{item.text}</p>
                <button type="button" disabled={sending} className="tap-target text-sm font-semibold underline"
                  style={{ color: "var(--accent)" }}
                  onClick={() => {
                    setUndo([...undo, text]);
                    setText(item.text);
                  }}>Dùng câu này</button>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={sending} onClick={onCancel} className="tap-target px-2">Hủy</button>
          <button type="button" disabled={sending} onClick={onRetry}
            className="tap-target rounded-lg border px-3 py-2">
            {draft.source === "mic" ? "Thu lại" : "Chọn tệp khác"}
          </button>
          <button type="button" disabled={loading || sending || !text.trim()} onClick={confirm}
            className="tap-target ml-auto rounded-lg px-4 py-2 font-semibold disabled:opacity-50"
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-contrast)" }}>
            {sending ? "Đang gửi…" : "Xác nhận và gửi"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
