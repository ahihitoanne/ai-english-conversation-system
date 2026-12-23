import test from "node:test";
import assert from "node:assert/strict";
import { VoiceActivity } from "../src/lib/voiceActivity.ts";

const quiet = new Float32Array(320);
const voice = quiet.map((_, i) => 0.2 * Math.sin(i / 8));

test("silence and a short click do not submit a turn", () => {
  const gate = new VoiceActivity();
  for (let i = 0; i < 1499; i++) assert.equal(gate.push(i === 100 ? voice : quiet), "listening");
  assert.equal(gate.push(quiet), "idle");
  assert.equal(gate.speaking, false);
});

test("short pauses stay in one turn, then 1.2 seconds ends the WAV", async () => {
  const gate = new VoiceActivity();
  for (let i = 0; i < 500; i++) gate.push(quiet);
  for (let i = 0; i < 70; i++) assert.equal(gate.push(i < 15 || i > 55 ? voice : quiet), "listening");
  for (let i = 0; i < 59; i++) assert.equal(gate.push(quiet), "listening");
  assert.equal(gate.push(quiet), "ready");
  const blob = gate.wav(16000);
  const header = new DataView(await blob.arrayBuffer());
  assert.equal(header.getUint32(24, true), 16000);
  assert.equal(header.getUint32(40, true), blob.size - 44);
  assert.ok(blob.size < 16000 * 2 * 4);
});

test("steady background sound alone does not produce a turn", () => {
  const gate = new VoiceActivity();
  for (let i = 0; i < 180; i++) {
    assert.equal(gate.push(new Float32Array(320).fill(0.02 + (i % 4) * 0.001)), "listening");
  }
  assert.equal(gate.speaking, false);
  const softer = voice.map(v => v * 0.6);
  for (let i = 0; i < 30; i++) gate.push(i % 2 ? voice : softer);
  assert.equal(gate.speaking, true);
});

test("continuous speech capped at 30 seconds", () => {
  const gate = new VoiceActivity();
  const softer = voice.map(v => v * 0.5);
  for (let i = 0; i < 1499; i++) assert.equal(gate.push(i % 2 ? voice : softer), "listening");
  assert.equal(gate.push(voice), "ready");
});
