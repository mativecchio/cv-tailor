import { languageBacking, languageSourceId, parseLanguage } from './languages';
import type { JobPosting, MasterProfile, RequirementMatch } from './model';
import { TechNormalizer } from './tech/normalizer';
import { mentionsTerm, slug } from './text';

/**
 * Crosses the posting's requirements with the master profile.
 * Marks `inProfile` only with evidence: a bullet, a declared skill or a declared language.
 */
export function matchRequirements(
  posting: JobPosting,
  profile: MasterProfile,
  normalizer = new TechNormalizer(),
): RequirementMatch[] {
  const sources = [
    ...profile.experiences.flatMap((e) => e.bullets),
    ...profile.extraSkills.map((text) => ({ id: 'extra-skill', text })),
  ].map(({ id, text }) => ({ id, text, backs: normalizer.backedBy(text) }));

  const read = (term: string): Pick<RequirementMatch, 'canonical' | 'known' | 'sourceIds'> => {
    const language = parseLanguage(term);
    if (language) {
      return {
        canonical: `language:${language.id}:${language.level ?? 'any'}`,
        known: false,
        sourceIds: languageBacking(language, profile.languages).map((l) => languageSourceId(l.name)),
      };
    }
    const parts = normalizer.resolve(term);
    if (parts.length > 0) {
      // Half a term is no evidence: neither the panel nor the LLM may take it as met
      const met = parts.every((part) => sources.some((s) => s.backs.has(part)));
      return {
        canonical: parts.join('+'),
        known: true,
        sourceIds: met ? sources.filter((s) => parts.some((part) => s.backs.has(part))).map((s) => s.id) : [],
      };
    }
    return { canonical: slug(term), known: false, sourceIds: sources.filter((s) => mentionsTerm(s.text, term)).map((s) => s.id) };
  };

  const seen = new Set<string>();
  const result: RequirementMatch[] = [];
  for (const { term, priority } of posting.requirements) {
    const { canonical, known, sourceIds } = read(term);
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    result.push({
      canonical,
      known,
      postingForm: term,
      priority,
      sourceIds: [...new Set(sourceIds)],
      inProfile: sourceIds.length > 0,
    });
  }

  // must first, keeping the posting's order
  return result.sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'must' ? -1 : 1));
}
