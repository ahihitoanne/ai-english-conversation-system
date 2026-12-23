import test from "node:test";
import assert from "node:assert/strict";
import { englishSuggestions } from "../src/lib/englishSuggestions.ts";

for (const [input, expected] of [
  ["Hello, I ride like to order a coffee.", "Hello, I'd like to order a coffee."],
  ["i dont want a cofee.", "I don't want a coffee."],
  ["A reciept, plese.", "A receipt, please."],
  ["Can I has a iced latte?", "Can I have an iced latte?"],
  ["I wants a coffee.", "I want a coffee."],
  ["How much it is?", "How much is it?"],
  ["I'd like order a coffee.", "I'd like to order a coffee."],
  ["She doesn't want a coffee.", null],
  ["Does she have a receipt?", null],
  ["I ride my bike.", null],
  ["I ride like my brother.", null],
  ["I wonder how much it is.", null],
  ["Hello, I'd like to order a coffee.", null],
  ["", null],
]) {
  test(input || "empty transcript", () => {
    const choices = englishSuggestions(input);
    assert.deepEqual(choices.map((choice) => choice.text), expected ? [expected] : []);
    if (expected) assert.deepEqual(englishSuggestions(expected), []);
  });
}
