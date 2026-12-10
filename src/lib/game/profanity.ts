import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from "obscenity";

const matcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

/** Basic profanity check for display names and Code Words. */
export function isProfane(text: string): boolean {
  return matcher.hasMatch(text);
}
