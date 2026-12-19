import type { MasterProfile, RequirementMatch } from './model';
import { mentionsTerm } from './requirement-matcher';
import type { TechNormalizer } from './tech/normalizer';

/** `unsupported-requirement`: a posting requirement, outside the catalogue, that the evidence does not back. */
export type InventionReason = 'invented-tech' | 'unsupported-requirement';

export interface Invention {
  reason: InventionReason;
  detail: string;
}

/**
 * The anti-invention rule shared by the CV guard and the drafted answers: generated text may only
 * mention catalogued technologies (`tech/aliases.ts`) and uncatalogued posting requirements that
 * `evidence` or the profile's extraSkills back. It does not detect other inventions, such as
 * inflated figures.
 *
 * Returns a function that gives the first thing `text` mentions without backing.
 */
export function inventionFinder(
  profile: MasterProfile,
  matches: RequirementMatch[],
  normalizer: TechNormalizer,
): (text: string, evidence: string[]) => Invention | undefined {
  const uncataloguedTerms = matches.filter((m) => !m.known).map((m) => m.postingForm);

  return (text, evidence) => {
    const allowed = [...evidence, ...profile.extraSkills];
    const techs = new Set(allowed.flatMap((t) => normalizer.findMentions(t).map((m) => m.canonical)));
    const tech = normalizer.findMentions(text).find((m) => !techs.has(m.canonical));
    if (tech) return { reason: 'invented-tech', detail: tech.form };

    const term = uncataloguedTerms.find((t) => mentionsTerm(text, t) && !allowed.some((a) => mentionsTerm(a, t)));
    return term === undefined ? undefined : { reason: 'unsupported-requirement', detail: term };
  };
}

/** Everything the profile says about the candidate in free text: headline, summary and every bullet. */
export const profileEvidence = (profile: MasterProfile): string[] => [
  profile.headline,
  profile.summary,
  ...profile.experiences.flatMap((e) => e.bullets.map((b) => b.text)),
];
