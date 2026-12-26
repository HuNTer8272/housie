import {
  DataSet,
  RegExpMatcher,
  TextCensor,
  englishDataset,
  englishRecommendedTransformers,
  grawlixCensorStrategy,
  pattern,
} from "obscenity";

// Common Hindi/Hinglish abuse on top of the English list. `|` marks a word boundary,
// so "bc" won't match inside "abc", and "gand" won't match "Gandhi".
const HINGLISH = [
  pattern`|madarchod`,
  pattern`|maderchod`,
  pattern`|mader chod`,
  pattern`|madar chod`,
  pattern`|behenchod`,
  pattern`|bhenchod`,
  pattern`|benchod`,
  pattern`|behen chod`,
  pattern`|chutiya`,
  pattern`|chutia`,
  pattern`|chootiya`,
  pattern`|chut|`,
  pattern`|gandu`,
  pattern`|gaand`,
  pattern`|gand|`,
  pattern`|bhosdi`,
  pattern`|bhosda`,
  pattern`|bhosad`,
  pattern`|bsdk|`,
  pattern`|bkl|`,
  pattern`|mkc|`,
  pattern`|tmkc|`,
  pattern`|bc|`,
  pattern`|mc|`,
  pattern`|lund|`,
  pattern`|lauda|`,
  pattern`|lavda|`,
  pattern`|loda|`,
  pattern`|lodu|`,
  pattern`|randi`,
  pattern`|raand`,
  pattern`|harami`,
  pattern`|chod|`,
  pattern`|chodu`,
  pattern`|jhaatu`,
  pattern`|jhant`,
  pattern`|bhadwa`,
  pattern`|bhadwe`,
  pattern`|chinal`,
];

const dataset = new DataSet<{ originalWord: string }>().addAll(englishDataset);
HINGLISH.forEach((p, i) => dataset.addPhrase((phrase) => phrase.setMetadata({ originalWord: `hinglish-${i}` }).addPattern(p)));

const matcher = new RegExpMatcher({ ...dataset.build(), ...englishRecommendedTransformers });
const censor = new TextCensor().setStrategy(grawlixCensorStrategy());

/** "f u c k" or "f.u.c.k" → "fuck", so spaced-out letters can't slip past. */
function joinSpacedLetters(text: string) {
  return text.replace(/\b(?:[a-z0-9][\s._*-]+){2,}[a-z0-9]\b/gi, (run) => run.replace(/[\s._*-]+/g, ""));
}

export function isProfane(text: string): boolean {
  return matcher.hasMatch(text) || matcher.hasMatch(joinSpacedLetters(text));
}

/** Swaps swear words for grawlix (#$@&!) and keeps the rest of the message. */
export function clean(text: string): string {
  const direct = matcher.getAllMatches(text);
  if (direct.length) return censor.applyTo(text, direct);
  // Only rewrite spaced letters ("5 4 3 2 1 go" stays as typed) when doing so reveals a swear.
  const joined = joinSpacedLetters(text);
  const hidden = matcher.getAllMatches(joined);
  return hidden.length ? censor.applyTo(joined, hidden) : text;
}
