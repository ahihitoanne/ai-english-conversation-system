export function parseBetterPhrasing(raw?: string | null): {
  originalPart: string | null;
  suggestedPart: string;
  explanationPart: string | null;
} | null {
  if (!raw || !raw.trim()) return null;
  let working = raw.trim();
  let explanationPart: string | null = null;

  const expMatch = working.match(/\((?:Giải thích|Ý nghĩa|Explanation)\s*:\s*([^)]+)\)\s*$/i);
  if (expMatch) {
    explanationPart = expMatch[1].trim();
    working = working.slice(0, expMatch.index).trim();
  }

  if (working.includes("->")) {
    const [left, ...rest] = working.split("->");
    const right = rest.join("->").trim();
    const cleanedLeft = left.replace(/^Input:\s*/i, "").replace(/^['"]|['"]$/g, "").trim();
    const cleanedRight = right.replace(/^Gợi ý:\s*/i, "").replace(/^['"]|['"]$/g, "").trim();
    if (cleanedRight) {
      return {
        originalPart: cleanedLeft || null,
        suggestedPart: cleanedRight,
        explanationPart,
      };
    }
  }

  return {
    originalPart: null,
    suggestedPart: working,
    explanationPart,
  };
}
