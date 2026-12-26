import type { RequirementMatch } from './model';
import { TechNormalizer } from './tech/normalizer';

export type RequirementStatus =
  | { kind: 'literal'; } // aparece la forma exacta de la oferta
  | { kind: 'variant'; foundAs: string; suggestion: string } // aparece con otra forma → arreglable
  | { kind: 'missing-but-in-profile'; } // lo tienes pero no está en el CV
  | { kind: 'missing'; }; // no lo tienes

export interface ScoredRequirement {
  match: RequirementMatch;
  status: RequirementStatus;
}

export interface AtsScore {
  must: { covered: number; total: number };
  nice: { covered: number; total: number };
  items: ScoredRequirement[];
}

/**
 * Simula un ATS "tonto": solo cuenta la forma literal de la oferta
 * en el texto extraído del CV generado (PDF → texto).
 */
export function scoreAgainstPosting(
  cvText: string,
  matches: RequirementMatch[],
  normalizer = new TechNormalizer(),
): AtsScore {
  const mentions = normalizer.findMentions(cvText);

  const items = matches.map<ScoredRequirement>((match) => {
    if (normalizer.containsLiteral(cvText, match.postingForm)) return { match, status: { kind: 'literal' } };

    if (match.known) {
      const parts = normalizer.resolve(match.postingForm);
      const forms = parts.flatMap((part) => mentions.find((m) => m.canonical === part)?.form ?? []);
      if (parts.length > 0 && forms.length === parts.length) {
        return {
          match,
          status: {
            kind: 'variant',
            foundAs: forms.join(', '),
            suggestion: normalizer.formatForCv(match.canonical, match.postingForm),
          },
        };
      }
    }
    return { match, status: { kind: match.inProfile ? 'missing-but-in-profile' : 'missing' } };
  });

  const count = (p: 'must' | 'nice') => {
    const of = items.filter((i) => i.match.priority === p);
    return { covered: of.filter((i) => i.status.kind === 'literal').length, total: of.length };
  };

  return { must: count('must'), nice: count('nice'), items };
}
