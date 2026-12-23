import test from "node:test";
import assert from "node:assert/strict";
import { guidedQuestion, starter, nudge, englishSpeech } from "../src/lib/beginnerGuide.ts";
import { VoiceActivity } from "../src/lib/voiceActivity.ts";

test("coffee question keeps Vietnamese on screen but only speaks English", () => {
  const { reply, hint } = starter("Ordering at a Coffee Shop");
  assert.equal(hint, "Coffee, please.");
  assert.equal(guidedQuestion(reply), reply);
  assert.match(reply, /Chào bạn/);
  assert.equal(englishSpeech(reply), "Hi! Would you like tea or coffee?");
});

test("spoken replies exclude Vietnamese subtitles and keep English reminders", () => {
  assert.equal(englishSpeech("Coffee? Bạn muốn uống cà phê không?"), "Coffee?");
  assert.equal(englishSpeech("Tea, please.\nTrà nhé."), "Tea, please.");
  assert.equal(englishSpeech("Bạn còn đó không?"), "");
  assert.equal(englishSpeech("(Bạn còn đó không?)"), "");
  assert.equal(englishSpeech(nudge(18, "Tea, please.")), "Try saying this. Tea, please.");
});

test("a bare hello gets a follow-up question", () => {
  assert.match(guidedQuestion("Hello!"), /\?.*Bạn/);
});

test("two local reminders use the current hint", () => {
  const cues = Array.from({length: 1500}, (_, i) => nudge(i / 50, "Tea, please.")).filter(Boolean);
  assert.equal(cues.length, 2);
  assert.match(cues[0], /Bạn còn đó/);
  assert.match(cues[1], /Tea, please/);
});

test("guided speech lets a learner pause longer", () => {
  const gate = new VoiceActivity(90);
  for (let i = 0; i < 12; i++) gate.push(new Float32Array(320).fill(0.15));
  for (let i = 0; i < 89; i++) assert.equal(gate.push(new Float32Array(320)), "listening");
  assert.equal(gate.push(new Float32Array(320)), "ready");
});
