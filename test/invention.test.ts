import { inventionFinder, profileEvidence } from '../src/domain/invention';
import type { RequirementMatch } from '../src/domain/model';
import { matchRequirements } from '../src/domain/requirement-matcher';
import { TechNormalizer } from '../src/domain/tech/normalizer';
import { posting, profile } from './fixtures';

const matches = matchRequirements(posting, profile);
const find = inventionFinder(profile, matches, new TechNormalizer());

describe('inventionFinder', () => {
  it('accepts a technology the evidence mentions, in another form', () => {
    expect(find('I build apps with React.js', profileEvidence(profile))).toBeUndefined();
  });

  it('rejects a catalogued technology that nothing in the evidence backs', () => {
    expect(find('I also ship GraphQL APIs', profileEvidence(profile))).toEqual({ reason: 'invented-tech', detail: 'GraphQL' });
  });

  it('counts extraSkills as evidence even when the evidence list is empty', () => {
    expect(find('I manage state with RTK', [])).toBeUndefined();
  });

  it('rejects an uncatalogued posting requirement the evidence does not back', () => {
    const own: RequirementMatch[] = [
      { canonical: 'figma-tokens', known: false, postingForm: 'Figma Tokens', priority: 'nice', sourceIds: [], inProfile: false },
    ];
    const withTerm = inventionFinder(profile, own, new TechNormalizer());
    expect(withTerm('I maintain our Figma Tokens', profileEvidence(profile))).toEqual({
      reason: 'unsupported-requirement',
      detail: 'Figma Tokens',
    });
    expect(withTerm('I maintain our Figma Tokens', ['Kept the Figma Tokens in sync'])).toBeUndefined();
  });

  it('matches whole words: a Java requirement is not backed by JavaScript', () => {
    const own = { ...profile, extraSkills: [] };
    const java: RequirementMatch[] = [
      { canonical: 'java', known: false, postingForm: 'Java', priority: 'must', sourceIds: [], inProfile: false },
    ];
    expect(inventionFinder(own, java, new TechNormalizer())('I write Java', ['I write JavaScript'])).toEqual({
      reason: 'unsupported-requirement',
      detail: 'Java',
    });
  });
});

describe('profileEvidence', () => {
  it('lists headline, summary and every bullet, in that order', () => {
    expect(profileEvidence({ ...profile, summary: 'S' })).toEqual([
      profile.headline,
      'S',
      ...profile.experiences.flatMap((e) => e.bullets.map((b) => b.text)),
    ]);
  });
});
