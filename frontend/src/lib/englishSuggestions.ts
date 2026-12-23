// Offer alternatives only. Never replace the learner's transcript on submission.
export function englishSuggestions(input: string) {
  const suggestions: { label: string; text: string }[] = [];
  const offer = (label: string, text: string) => {
    if (text !== input) suggestions.push({ label, text });
  };

  offer("Có thể nghe nhầm · Hãy nghe lại", input.replace(
    /\bi\s+ride\s+like\s+to\s+(?=order|have|get|buy|book|pay|ask|try|make|request|know|change|return|check)\b/gi,
    "I'd like to "
  ));

  offer("Chính tả", input
    .replace(/\bi\b/g, "I")
    .replace(/\bid(?=\s+(?:like|prefer|love|rather)\b)/gi, "I'd")
    .replace(/\bIm(?=\s+(?:a|an|going|looking|ready|sorry|here|interested)\b)/gi, "I'm")
    .replace(/\b(don|doesn|didn|isn|aren|wasn|weren|wouldn|couldn|shouldn)t\b/gi, "$1't")
    .replace(/\b([Cc])of(?:fe|ee)\b/g, "$1offee")
    .replace(/\b([Rr])eciept\b/g, "$1eceipt")
    .replace(/\b([Pp])leasee\b/g, "$1lease")
    .replace(/\b([Pp])lese\b/g, "$1lease"));

  offer("Ngữ pháp · Dùng nếu bạn muốn gửi câu đã sửa", input
    .replace(/\bI\s+wants\b/gi, "I want")
    .replace(/\bI\s+(?:has|haves)\b/gi, "I have")
    .replace(/\bI\s+(?:is|are)\b/gi, "I am")
    .replace(/\b(you|we|they)\s+(?:is|am)\b/gi, "$1 are")
    .replace(/\b(you|we|they)\s+has\b/gi, "$1 have")
    .replace(/(^|[.!?]\s+)(he|she|it)\s+have\b/gi, "$1$2 has")
    .replace(/(^|[.!?]\s+)(he|she|it)\s+don['’]t\b/gi, "$1$2 doesn't")
    .replace(/\b(can|could|may|would|should|will)\s+(I|you|we|they|he|she|it)\s+has\b/gi, "$1 $2 have")
    .replace(/\b(would|['’]d)\s+likes?\s+(?=order|buy|get|book|try|pay|take|ask|know)\b/gi, "$1 like to ")
    .replace(/\b(would|['’]d)\s+likes\b/gi, "$1 like")
    .replace(/\b([Aa]) (?=iced|espresso|apple|orange|oat|interview|airport|internship)\b/gi, "$1n ")
    .replace(/(^|[.!?]\s+)([Hh])ow much it is(?=\s*[?.!]?\s*$)/g, "$1$2ow much is it"));
  return suggestions;
}
