import { ChevronDown, Settings } from "lucide-react";
import type { Workspace } from "./useWorkspace";

export function PracticeSettings({ workspace }: { workspace: Workspace }) {
  const { guided, setGuided, speakerFilter, setSpeakerFilter, manualFallbackMode,
    setManualFallbackMode, isSubmitting, isCompleting, recorder } = workspace;
  const busy = isSubmitting || isCompleting || recorder.status === "recording" || recorder.status === "preparing";

  return (
    <details className="vt-settings">
      <summary><Settings size={20} /> Cài đặt <ChevronDown size={17} /></summary>
      <fieldset disabled={busy}>
        <label>
          <input type="checkbox" role="switch" checked={guided} disabled={manualFallbackMode}
            onChange={(e) => setGuided(e.target.checked)} />
          Song ngữ Anh – Việt
        </label>
        <label>
          <input type="checkbox" role="switch" checked={speakerFilter} disabled={manualFallbackMode}
            onChange={(e) => setSpeakerFilter(e.target.checked)} />
          Chỉ nhận giọng của tôi
        </label>
        <label>
          <input type="checkbox" role="switch" checked={manualFallbackMode}
            onChange={(e) => setManualFallbackMode(e.target.checked)} />
          Luyện với câu mẫu
        </label>
        <p>{manualFallbackMode
          ? "Không gửi âm thanh đến AI. Tắt câu mẫu để bật mic rảnh tay."
          : "Mic gửi âm thanh đến Gemini Live hoặc Groq. Khi bật lọc giọng, hãy đọc mẫu 4–6 giây."}</p>
      </fieldset>
    </details>
  );
}
