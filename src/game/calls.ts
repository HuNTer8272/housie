// Every number is read plainly in words. Some also get a meme punchline;
// the rest stay plain so the jokes land when they show up.
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const TEENS = ["Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

const QUIPS: Record<number, string> = {
  1: "Main character energy",
  2: "Duo queue",
  3: "Third wheel",
  4: "Boundary!",
  5: "High five",
  6: "That's a sixer",
  7: "Siuuu",
  9: "Cloud nine",
  10: "Ten out of ten",
  11: "Stranger Things",
  13: "Taylor's version",
  18: "Legally an adult",
  20: "Twenty-twenty vision",
  21: "Twenty-one Savage",
  23: "Jordan year",
  24: "Mamba mentality",
  30: "Thirty, flirty and thriving",
  37: "Everyone's 'random' number",
  42: "Meaning of life",
  45: "Halftime",
  47: "Agent Forty-seven",
  51: "Area Fifty-one",
  64: "Nintendo Sixty-four",
  66: "Execute order Sixty-six",
  67: "Six seven",
  69: "Nice",
  77: "Double lucky",
  89: "So close",
  90: "Endgame",
};

/** 47 -> "Forty-seven". */
export function numberWords(n: number): string {
  if (n < 10) return ONES[n];
  if (n < 20) return TEENS[n - 10];
  const o = n % 10;
  return o ? `${TENS[Math.floor(n / 10)]}-${ONES[o].toLowerCase()}` : TENS[Math.floor(n / 10)];
}

/** What the caller card shows: the punchline if there is one, otherwise the number in words. */
export function callFor(n: number): string {
  return QUIPS[n] ?? numberWords(n);
}

/** What the caller says: the number, then the punchline (unless the punchline already says it). */
export function spokenCall(n: number): string {
  const words = numberWords(n);
  const quip = QUIPS[n];
  if (!quip) return words;
  return quip.toLowerCase().includes(words.toLowerCase()) ? quip : `${words}. ${quip}.`;
}
