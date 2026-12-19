import { inventionFinder, profileEvidence } from '../invention';
import type { MasterProfile, RequirementMatch } from '../model';
import { TechNormalizer } from '../tech/normalizer';
import { isConsent } from './consent';
import type { DraftedAnswer, DraftOutcome, FieldProposal, FormField, OpenQuestion } from './model';

/**
 * An open question the LLM may draft: an empty textarea on the page that is not a legal consent and
 * has no value yet (no profile fact, saved answer or earlier draft).
 */
export const isDraftable = (p: FieldProposal): boolean =>
  p.field.kind === 'textarea' &&
  !isConsent(p.field) &&
  p.source === null &&
  p.value === '' &&
  p.field.currentValue.trim() === '';

export const toOpenQuestion = (f: FormField): OpenQuestion => ({
  key: f.key,
  question: f.label,
  ...(f.maxLength !== undefined && { maxLength: f.maxLength }),
});

/** A sentence ends at `.`, `!`, `?` or `…` followed by whitespace or the end of the text, so "Node.js" and "3.5" are not ends. */
const SENTENCE_END = /[.!?…](?=\s|$)/g;

/**
 * The text if it fits in `max` characters; otherwise its longest run of whole sentences that fits.
 * Null when not even the first sentence fits: a cut mid-sentence could say something false.
 */
export function fitToLength(text: string, max?: number): string | null {
  if (max === undefined || text.length <= max) return text;
  let end = 0;
  for (const m of text.matchAll(SENTENCE_END)) {
    if (m.index + 1 > max) break;
    end = m.index + 1;
  }
  return end === 0 ? null : text.slice(0, end).trim();
}

/**
 * One outcome per question asked, in order. A draft is shown only if, once fitted to the field's
 * length, it mentions nothing the profile does not back (`src/domain/invention.ts`).
 */
export function guardDraftedAnswers(
  drafted: DraftedAnswer[],
  questions: OpenQuestion[],
  profile: MasterProfile,
  matches: RequirementMatch[],
  normalizer = new TechNormalizer(),
): DraftOutcome[] {
  const findInvented = inventionFinder(profile, matches, normalizer);
  const evidence = profileEvidence(profile);
  const byKey = new Map(drafted.map((d) => [d.key, d.answer]));

  return questions.map(({ key, maxLength }): DraftOutcome => {
    if (!byKey.has(key)) return { key, status: 'omitted' };
    const answer = byKey.get(key)?.trim() ?? '';
    if (answer === '') return { key, status: 'nothing' };
    const fitted = fitToLength(answer, maxLength);
    if (fitted === null) return { key, status: 'rejected', reason: 'too-long', detail: String(maxLength) };
    const invented = findInvented(fitted, evidence);
    return invented ? { key, status: 'rejected', ...invented } : { key, status: 'drafted', answer: fitted };
  });
}
