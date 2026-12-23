// Mono PCM in 20 ms frames. Preserve the start of each word without uploading idle time.
export class VoiceActivity {
  private readonly pauseFrames: number;
  constructor(pauseFrames = 60) {
    this.pauseFrames = pauseFrames;
  }

  get starting() { return this.voiced > 0 && !this.speaking; }
  private frames: Float32Array[] = [];
  private voiced = 0;
  private quiet = 0;
  private elapsed = 0;
  private floor = 0.004;
  private recentLevels: number[] = [];
  speaking = false;
  level = 0;

  push(frame: Float32Array) {
    this.elapsed++;
    this.frames.push(frame);
    let energy = 0;
    for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i];
    const rms = Math.sqrt(energy / frame.length);
    this.level = Math.min(1, rms * 10);
    // A fan or steady hiss can stay above the initial threshold indefinitely.
    // Adapt only to stable energy, never to the peaks of normal speech.
    this.recentLevels.push(rms);
    if (this.recentLevels.length > 30) this.recentLevels.shift();
    if (this.recentLevels.length === 30) {
      const low = Math.min(...this.recentLevels);
      if (low > 0.005 && Math.max(...this.recentLevels) < low * 1.45) {
        this.floor = Math.min(0.055, low);
        if (this.speaking && this.voiced <= 32 && this.frames.length <= 55) {
          this.speaking = false;
          this.voiced = 0;
        }
      }
    }
    const loud = rms > Math.max(0.009, this.floor * (this.speaking ? 2 : 3));
    if (loud) {
      this.voiced++;
      this.quiet = 0;
    } else {
      this.quiet++;
      if (!this.speaking) {
        this.floor = 0.96 * this.floor + 0.04 * rms;
        if (this.quiet > 4) this.voiced = 0;
      }
    }
    if (this.voiced >= 8) this.speaking = true;
    if (!this.speaking) {
      if (this.frames.length > 25) this.frames.shift();
      if (this.elapsed >= 1500) return "idle";
    } else if (this.quiet >= this.pauseFrames || this.frames.length >= 1500) {
      return "ready";
    }
    return "listening";
  }

  wav(rate: number) {
    const bytes = this.frames.length * this.frames[0].length * 2;
    const view = new DataView(new ArrayBuffer(44 + bytes));
    const tag = (at: number, name: string) => {
      for (let i = 0; i < name.length; i++) view.setUint8(at + i, name.charCodeAt(i));
    };
    tag(0, "RIFF");
    view.setUint32(4, bytes + 36, true);
    tag(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    tag(36, "data");
    view.setUint32(40, bytes, true);
    let offset = 44;
    let peak = 0;
    for (const frame of this.frames) for (let i = 0; i < frame.length; i++) {
      const abs = Math.abs(frame[i]);
      if (abs > peak) peak = abs;
    }
    // Gently boost quiet laptop microphones (capped at 8x) so Whisper hears consonants clearly.
    const gain = peak > 0.01 && peak < 0.7 ? Math.min(8, 0.85 / peak) : 1;
    for (const frame of this.frames) for (let i = 0; i < frame.length; i++) {
      const sample = frame[i] * gain;
      view.setInt16(offset, Math.max(-1, Math.min(1, sample)) * 32767, true);
      offset += 2;
    }
    return new Blob([view.buffer], { type: "audio/wav" });
  }
}
