type Starter = [string, string, string];

const starters: Record<string, Starter> = {
  "Ordering at a Coffee Shop": [
    "Hi! Would you like tea or coffee?",
    "Chào bạn! Bạn muốn uống trà hay cà phê?",
    "Coffee, please.",
  ],
  "IT Internship Interview": [
    "Hello! Are you a student?",
    "Chào bạn! Bạn là sinh viên phải không?",
    "Yes, I'm a student.",
  ],
  "Airport Flight Check-in": [
    "Hi! Do you have your passport?",
    "Chào bạn! Bạn có mang hộ chiếu không?",
    "Yes, here it is.",
  ],
  "Software Daily Scrum Meeting": [
    "Hi! Did you finish your task?",
    "Chào bạn! Bạn làm xong việc chưa?",
    "Yes, I did.",
  ],
  "Shopping at a Clothing Store": [
    "Hello! Are you looking for a shirt?",
    "Chào bạn! Bạn đang tìm áo sơ mi à?",
    "Yes, please.",
  ],
};

export function hasStarter(title: string) {
  return Object.hasOwn(starters, title);
}

export function starter(title: string) {
  const [en, vi, hint] = hasStarter(title)
    ? starters[title]
    : ["Hello! Are you ready?", "Chào bạn! Bạn sẵn sàng chưa?", "Yes, I'm ready."];
  return { reply: en + " (" + vi + ")", hint };
}

export function guidedQuestion(reply: string) {
  const english = reply.replace(/\([^)]*\)/g, "").trim();
  if (english.includes("?")) {
    if (/\([^)]*\)/.test(reply)) return reply;
    return reply + " (Bạn có thể trả lời bằng tiếng Việt hoặc đọc câu mẫu bên dưới.)";
  }
  return reply + " Would you like to try a short answer? (Bạn thử trả lời bằng một câu ngắn nhé?)";
}

// Keep translations in the transcript, never queue them for speech.
export function englishSpeech(text: string) {
  return text
    .normalize("NFC")
    .replace(/\([^)]*(?:\)|$)|\[[^\]]*(?:\]|$)/g, " ")
    .replace(/([.!?]+)(?=\s|$)/g, "$1\n")
    .split(/[\r\n]+|\s+[–—|]\s+/)
    .map((line) => line.trim().replace(/^(?:English|EN)\s*:\s*/i, ""))
    .filter(
      (line) =>
        /[a-z]/i.test(line) &&
        !/[ăâđêôơưạ-ỹàáãèéìíòóõùúý]/i.test(line) &&
        !/^(?:vi|vietnamese|tieng viet|translation)\s*:/i.test(line),
    )
    .join(" ");
}

export function liveHints(reply: string) {
  const q = reply.split("?")[0].toLowerCase();
  const choice = q.match(
    /\b(tea|coffee|milk|sugar|hot|iced|cash|card|small|medium|large) or (tea|coffee|milk|sugar|hot|iced|cash|card|small|medium|large)\b/,
  );
  if (choice)
    return choice.slice(1).map((word) => word[0].toUpperCase() + word.slice(1) + ", please.");
  if (/\bwhat size\b/.test(q)) return ["Small, please.", "Medium, please.", "Large, please."];
  if (/\b(would you like|do you want|can i get you)\b/.test(q))
    return ["Yes, please.", "No, thank you."];
  return ["Could you give me an example?", "Could you say that more slowly?"];
}

export function nudge(seconds: number, hint: string) {
  if (seconds === 8)
    return "Are you still there? (Bạn còn đó không? Bạn có thể nói tiếng Việt nhé.)";
  if (seconds === 18) return "Try saying this. (Bạn thử nói theo nhé.) " + hint;
  return "";
}
