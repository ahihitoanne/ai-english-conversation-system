import { getApiBaseUrl, getStoredToken } from "./api";
import type { ChatTurnResponse } from "@/types/chat";

// One connection per practice dialog. A null result explicitly permits fallback.
export class LiveAudio {
  private ws?: WebSocket;
  private sources = new Set<AudioBufferSourceNode>();
  private end = 0;
  private muted = false;

  stopPlayback() {
    this.muted = true;
    this.sources.forEach(s => s.stop());
    this.sources.clear();
    this.end = 0;
  }

  close() {
    this.stopPlayback();
    this.ws?.close();
    this.ws = undefined;
  }

  async turn(context: AudioContext, wav: Blob, init: {
    session_id: number; scenario_id: number; turn_index: number; guided: boolean; stt_bilingual?: boolean; question: string;
  }, onAudio: () => void): Promise<ChatTurnResponse | null> {
    const pcm = await wav.slice(44).arrayBuffer();
    if (context.state === "closed") return null;
    const url = new URL(getApiBaseUrl() + "/chat/live", location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    this.muted = false;
    return new Promise((resolve, reject) => {
      const reuse = this.ws?.readyState === WebSocket.OPEN;
      const ws = reuse ? this.ws! : new WebSocket(url);
      this.ws = ws;
      ws.binaryType = "arraybuffer";
      let sent = false, played = false, finished = false;
      const pendingAudio: Int16Array[] = [];
      let timeout = window.setTimeout(() => fail(true), 8500);
      const fail = (safe: boolean) => {
        if (finished) return;
        finished = true;
        pendingAudio.length = 0;
        clearTimeout(timeout);
        this.close();
        if (safe && !played) resolve(null);
        else reject(new Error("Live bị ngắt. Kiểm tra lịch sử trước khi gửi lại để tránh trùng lượt."));
      };
      const flushAudio = () => {
        if (this.muted || !pendingAudio.length || context.state === "closed") return;
        try {
          // Merge buffered Int16 PCM chunks into one seamless AudioBuffer so voice and text start together.
          const total = pendingAudio.reduce((sum, chunk) => sum + chunk.length, 0);
          if (total <= 0) return;
          const buffer = context.createBuffer(1, total, 24000);
          const channel = buffer.getChannelData(0);
          let offset = 0;
          for (const chunk of pendingAudio) {
            for (let i = 0; i < chunk.length; i++) channel[offset++] = chunk[i] / 32768;
          }
          pendingAudio.length = 0;
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.connect(context.destination);
          this.sources.add(source);
          source.onended = () => this.sources.delete(source);
          const at = Math.max(this.end, context.currentTime + 0.02);
          source.start(at);
          this.end = at + buffer.duration;
          played = true;
          onAudio();
        } catch {
          pendingAudio.length = 0;
        }
      };
      const send = () => {
        if (finished || sent) return;
        clearTimeout(timeout);
        timeout = window.setTimeout(() => fail(false), 36000);
        sent = true;
        ws.send(pcm);
      };
      ws.onopen = () => ws.send(JSON.stringify({...init, token: getStoredToken()}));
      ws.onclose = event => fail(!sent && event.code !== 1008);
      ws.onmessage = event => {
        if (finished) return;
        try {
          if (event.data instanceof ArrayBuffer) {
            if (!this.muted) pendingAudio.push(new Int16Array(event.data));
            return;
          }
          const data = JSON.parse(event.data);
          if (data.type === "ready") return send();
          if (data.type !== "done") return fail(data.type === "fallback");
          finished = true;
          clearTimeout(timeout);
          // Start audio and resolve text in the same tick so captions and voice appear together.
          flushAudio();
          resolve(data);
        } catch { fail(false); }
      };
      if (reuse) send();
    });
  }

  get playing() { return this.sources.size > 0; }
}
