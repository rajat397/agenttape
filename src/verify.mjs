// agenttape verify: does the narration match what is actually on screen?
// The screen text comes from OCR of the recorded frame at the narration mark.
const STOPWORDS = new Set(
  'a an the and or but to of in on at is are was were now then this that it its with from by for as be been'.split(' '),
);

// OCR commonly misreads digits as letters; normalize both sides to digits.
const CONFUSIONS = [[/o/g, '0'], [/l/g, '1'], [/s/g, '5'], [/z/g, '2'], [/b/g, '8']];

export function normalize(text) {
  let value = text.toLowerCase().replace(/[^a-z0-9\s/]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [pattern, replacement] of CONFUSIONS) value = value.replace(pattern, replacement);
  return value;
}

const words = (text) => normalize(text).split(' ').filter(Boolean);
const hardTokens = (text) => text.match(/\d+(?:\s*\/\s*\d+)?|\d+/g) ?? [];
const softTokens = (text) => words(text).filter((word) => !STOPWORDS.has(word) && !/^\d+$/.test(word));

const contains = (haystack, token) => {
  const needle = normalize(token);
  if (!needle) return true;
  const pattern = new RegExp(`(^|\\s)${needle.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}($|\\s|/)`);
  return pattern.test(haystack);
};

// OCR mangles separators ("03 / 08" -> "03/08", "03 | 08", "03 08"), so each
// digit group must appear in the screen digits: "8" matches inside "08",
// while "09" still fails against "08 / 08".
const hasNumber = (haystack, token) => {
  const digits = haystack.replace(/\D+/g, '');
  return (token.match(/\d+/g) ?? []).every((group) => digits.includes(group));
};

export function scoreNarration(narration, ocr) {
  const screen = normalize(ocr);
  if (!screen) return { pass: false, unchecked: true, hard: [], missing: [], soft: { matched: 0, total: 0 } };
  // "08 / 08" must match as a whole, but OCR often drops the spaces around the slash.
  const hard = hardTokens(narration);
  const missing = hard.filter((token) => !hasNumber(screen, token));
  const soft = softTokens(narration);
  const matched = soft.filter((word) => contains(screen, word)).length;
  // A one-word narration has no room for a ratio; require that word.
  const softOk = soft.length === 0 || matched / soft.length >= (soft.length === 1 ? 1 : 0.6);
  return {
    pass: missing.length === 0 && softOk,
    unchecked: false,
    hard,
    missing,
    soft: { matched, total: soft.length },
  };
}
