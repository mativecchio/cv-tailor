import { backsLanguageClaims, languageBacking, parseLanguage } from './languages';
import type { MasterProfile, RequirementMatch } from './model';
import type { TechNormalizer } from './tech/normalizer';
import { mentionsTerm } from './text';

/** `unsupported-requirement`: something the posting asks for, other than a catalogued technology, that the evidence does not back. */
export type InventionReason = 'invented-tech' | 'unsupported-requirement';

export interface Invention {
  reason: InventionReason;
  detail: string;
}

/**
 * The anti-invention rule shared by the CV guard and the drafted answers: generated text may only
 * mention catalogued technologies (`tech/aliases.ts`) and posting requirements that `evidence`, the
 * profile's extraSkills or its languages back. What backs what is the matcher's rule
 * (`TechNormalizer.backedBy`, `languageBacking`). Generic terms ("testing") are only checked when
 * the posting asks for them. It does not detect other inventions, such as inflated figures.
 *
 * Returns a function that gives the first thing `text` mentions without backing.
 */
export function inventionFinder(
  profile: MasterProfile,
  matches: RequirementMatch[],
  normalizer: TechNormalizer,
): (text: string, evidence: string[]) => Invention | undefined {
  const asked = new Set(matches.flatMap((m) => normalizer.resolve(m.postingForm)));
  // "Back - end" is read as a term, not in running text: there it is looked for literally
  const literal = matches.filter((m) => !m.known || /\s-\s/.test(m.postingForm)).map((m) => ({ ...m, language: parseLanguage(m.postingForm) }));

  return (text, evidence) => {
    const allowed = [...evidence, ...profile.extraSkills];
    const backed = new Set(allowed.flatMap((t) => [...normalizer.backedBy(t)]));
    const mentions = normalizer.findMentions(text);
    const tech = mentions.find((m) => !normalizer.isCategory(m.canonical) && !backed.has(m.canonical));
    if (tech) return { reason: 'invented-tech', detail: tech.form };

    // "Worked with the backend team" claims no backend: it only needs the source to say so too
    const named = new Set(allowed.flatMap((t) => normalizer.findMentions(t).map((m) => m.canonical)));
    const claimed = new Set(normalizer.findClaims(text).map((m) => m.canonical));
    const generic = mentions.find(
      ({ canonical }) =>
        normalizer.isCategory(canonical) &&
        normalizer.backing(canonical).some((c) => asked.has(c)) &&
        !backed.has(canonical) &&
        (claimed.has(canonical) || !named.has(canonical)),
    );
    if (generic) return { reason: 'unsupported-requirement', detail: generic.form };

    const term = literal.find(({ postingForm, language }) => {
      if (language && !backsLanguageClaims(text, language.id, allowed, profile.languages)) return true;
      const parts = normalizer.resolve(postingForm);
      if (parts.length > 0 && parts.every((c) => backed.has(c))) return false;
      const declared = language !== null && languageBacking(language, profile.languages).length > 0;
      return !declared && mentionsTerm(text, postingForm) && !allowed.some((a) => mentionsTerm(a, postingForm));
    });
    return term && { reason: 'unsupported-requirement', detail: term.postingForm };
  };
}

/** Everything the profile says about the candidate in free text: headline, summary and every bullet. */
export const profileEvidence = (profile: MasterProfile): string[] => [
  profile.headline,
  profile.summary,
  ...profile.experiences.flatMap((e) => e.bullets.map((b) => b.text)),
];
