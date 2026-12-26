import { inventionFinder, profileEvidence } from '../src/domain/invention';
import type { MasterProfile, RequirementMatch } from '../src/domain/model';
import { matchRequirements } from '../src/domain/requirement-matcher';
import { TECH_CATALOG } from '../src/domain/tech/aliases';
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

describe('inventionFinder and matchRequirements follow the same rule', () => {
  const normalizer = new TechNormalizer();
  /** What the guard says of `text`, written from `source`, for a posting that asks for `offer`. */
  const check = (offer: string | null, source: string, text: string, languages: MasterProfile['languages'] = []) => {
    const own = { ...profile, extraSkills: [], languages, experiences: [{ ...profile.experiences[0]!, bullets: [{ id: 'b', text: source }] }] };
    const requirements = offer === null ? [] : [{ term: offer, priority: 'must' as const }];
    const found = matchRequirements({ ...posting, requirements }, own);
    return { met: found[0]?.inProfile, reason: inventionFinder(own, found, normalizer)(text, [source])?.reason ?? 'ok' };
  };
  const english = [{ name: 'English', level: 'B2 (listening C1)' }];

  it.each<[string | null, string, string, string]>([
    [null, 'Set up Jest', 'Wrote unit tests with Jest', 'ok'],
    ['unit tests', 'Set up Jest', 'Wrote unit tests with Jest', 'ok'],
    ['integration tests', 'Set up Jest', 'Wrote integration tests with Jest', 'unsupported-requirement'],
    [null, 'Built screens', 'Built screens and wrote tests', 'ok'],
    ['testing', 'Built screens', 'Built screens and wrote tests', 'unsupported-requirement'],
    ['testing', 'Wrote unit tests', 'Wrote tests', 'ok'],
    ['testing', 'Set up Cypress', 'Did integration testing with Cypress', 'unsupported-requirement'],
    ['testing', 'Set up Jest', 'Did e2e testing with Jest', 'unsupported-requirement'],
    ['relational databases', 'Used PostgreSQL', 'Used relational databases', 'ok'],
    [null, 'Used relational databases', 'Used PostgreSQL', 'invented-tech'],
    ['React / Redux', 'Built with React', 'Built with React and Redux', 'invented-tech'],
    ['backend', 'Built Node.js services', 'Built backend services', 'unsupported-requirement'],
    ['buenas prácticas', 'Built screens', 'Aplico buenas practicas', 'unsupported-requirement'],
    ['Full-stack', 'Built screens', 'Full\u2011stack work', 'unsupported-requirement'],
    ['backend tests', 'Set up Jest', 'Wrote backend tests', 'unsupported-requirement'],
    // Somebody else's backend may be kept, but neither turned into one's own nor made up
    ['backend', 'Worked with the backend team', 'Worked with the backend team', 'ok'],
    ['backend', 'Worked with the backend team', 'Did backend work', 'unsupported-requirement'],
    ['backend', 'Built screens', 'Worked with the backend team', 'unsupported-requirement'],
    ['backend', 'Worked with the backend team on APIs', 'Defined APIs with backend engineers', 'ok'],
    ['backend', 'Coordinado con el equipo de backend', 'Coordinado con el equipo backend', 'ok'],
    ['backend', 'Desarrollo de back-office en PHP', 'Backend development in PHP', 'unsupported-requirement'],
    ['integration testing', 'App without unit or integration tests', 'Did integration testing', 'unsupported-requirement'],
    ['Full-stack', 'Built screens', 'full - stack', 'unsupported-requirement'],
    ['Full-stack', 'Built screens', 'full_stack', 'unsupported-requirement'],
    ['Back - end', 'Built screens', 'Back - end development', 'unsupported-requirement'],
    ['Back - end', 'Built screens', 'Did backend work', 'unsupported-requirement'],
    ['Back - end', 'Worked with the back-end team', 'Did back-end work', 'unsupported-requirement'],
    ['Back - end', 'Built the backend', 'Back - end development', 'ok'],
    ['C#', 'Built screens', 'Built screens in C Sharp', 'unsupported-requirement'],
  ])('offer %s, source "%s", text "%s" → %s', (offer, source, text, expected) => {
    expect(check(offer, source, text).reason).toBe(expected);
  });

  it.each([
    ['English B2', 'Led calls', 'Led calls, English B2', 'ok'],
    ['English C1', 'Led calls', 'Led calls in C1 English', 'unsupported-requirement'],
    ['English C1', 'Led calls', 'English (C2)', 'unsupported-requirement'],
    ['English C1', 'Led calls', 'English: B2 (listening C1)', 'ok'],
    ['Francés', 'App for the French market', 'App for the French market', 'ok'],
    ['Francés', 'Built an app', 'Built an app in French', 'unsupported-requirement'],
    ['Francés B2', 'Built an app', 'Built an app in French', 'unsupported-requirement'],
    ['English', 'Led calls', 'Led calls in English', 'ok'],
    ['English', 'Led calls', 'Led calls in English C2', 'unsupported-requirement'],
    ['English B2', 'Led calls', 'English (C2)', 'unsupported-requirement'],
    ['English', 'Led calls', 'Native English speaker', 'unsupported-requirement'],
    ['English', 'Taught C1 English', 'Taught English C1', 'ok'],
    ['English', 'Led React Native calls', 'Led calls in English, B2 and React Native', 'ok'],
    ['English', 'Built apps in React Native', 'React Native, English', 'ok'],
    ['English', 'Led calls', 'Taught English classes at C1', 'ok'],
    ['Fluent English', 'Led calls', 'Fluent English', 'unsupported-requirement'],
    ['English', 'Native French, led calls', 'French (native), English (B2)', 'ok'],
    ['English', 'Led calls in C1 French', 'B2 English, C1 French', 'ok'],
    // No clear owner for C1: rejected, unless the source says exactly that
    ['English', 'Led calls in C1 French', 'B2 English C1 French', 'unsupported-requirement'],
    ['English', 'B2 English C1 French', 'B2 English C1 French', 'ok'],
    ['English', 'Led calls in C1 French', 'English B2 French C1', 'ok'],
    ['English', 'Led calls in C2 French', 'French C2 / English C2', 'unsupported-requirement'],
    ['English', 'French C2, English B2', 'English C2', 'unsupported-requirement'],
    ['English', 'Led calls', 'English, C2', 'unsupported-requirement'],
    ['English', 'Led calls', 'English, native', 'unsupported-requirement'],
    ['English', 'Led calls', 'Led calls in English, native Android development', 'ok'],
    ['English', 'Led calls', 'English native apps', 'ok'],
    ['English', 'Led calls in native Spanish', 'Native Spanish / English C2', 'unsupported-requirement'],
    ['English', 'Led calls in native Spanish', 'Native Spanish (English C2)', 'unsupported-requirement'],
    ['English', 'Led calls in native Spanish', 'Fluent Spanish - C2 English', 'unsupported-requirement'],
    ['English', 'Led calls in native Spanish', 'Native Spanish, English B1/B2', 'ok'],
    ['English', 'Led calls', 'C2, English', 'unsupported-requirement'],
    ['English', 'Led calls in native Spanish', 'English - C2, Spanish - Native', 'unsupported-requirement'],
    ['English', 'Led calls in native Spanish', 'English C2 Spanish native', 'unsupported-requirement'],
    ['English', 'Led calls in native Spanish', 'English - B2, Spanish - Native', 'ok'],
    ['English', 'Spanish - Native, English - B2', 'Native English speaker', 'unsupported-requirement'],
    ['English', 'Led calls', 'Led calls in English, native integrations', 'ok'],
    ['English', 'Led calls in native Spanish', 'Native Spanish, English C2 French B1', 'unsupported-requirement'],
    ['English', 'Led calls in C1 French', 'English (fluent, C2) - French (B1)', 'unsupported-requirement'],
    ['English', 'Led calls in native Spanish', 'English, C2 - Spanish, B1', 'unsupported-requirement'],
    ['English', 'Led calls', 'English - Native (UK)', 'unsupported-requirement'],
    ['English', 'Led calls', 'Speaking C2 English daily', 'unsupported-requirement'],
    ['English', 'B2 English C1 French', 'English C1 French B1', 'unsupported-requirement'],
    ['English', 'English (C1 English certificate)', 'English C1', 'ok'],
    ['Italian', 'Spoke B1 Italian', 'English: B2 (listening C1). Italian: B1', 'ok'],
    ['Italian', 'Spoke B1 Italian', 'English: B2. Italian: C1', 'unsupported-requirement'],
    ['English', 'Led calls', 'English, native since birth', 'unsupported-requirement'],
    ['English', 'Led calls', 'Level C2 | English', 'unsupported-requirement'],
    ['English', 'Led calls', 'English level, C2', 'unsupported-requirement'],
    ['English', 'Led calls', 'English (fluent, C2)', 'unsupported-requirement'],
    ['English', 'Led calls', 'English, C2 certificate', 'unsupported-requirement'],
    ['English', 'Led calls', 'English native from London', 'unsupported-requirement'],
  ])('languages: offer %s, source "%s", text "%s" → %s', (offer, source, text, expected) => {
    expect(check(offer, source, text, english).reason).toBe(expected);
  });

  const forms = TECH_CATALOG.map((e) => ({ canonical: e.canonical, category: e.category !== undefined, form: e.variants[0] ?? e.strictVariants![0]! }));

  it('accepts the posting form exactly when the matcher marks it met', () => {
    for (const offer of forms)
      for (const source of forms) {
        const { met, reason } = check(offer.form, source.form, offer.form);
        expect([offer.form, source.form, reason === 'ok']).toEqual([offer.form, source.form, met]);
      }
  });

  it('whatever the posting asks, text with a related generic term needs that same term backed', () => {
    const generic = forms.filter((f) => f.category);
    for (const offer of generic)
      for (const source of forms)
        for (const text of generic) {
          if (!normalizer.backing(text.canonical).includes(offer.canonical)) continue;
          const backed = normalizer.backedBy(source.form).has(text.canonical);
          expect([offer.form, source.form, text.form, check(offer.form, source.form, text.form).reason === 'ok']).toEqual([
            offer.form, source.form, text.form, backed,
          ]);
        }
  });

  it('a generic term never proves a technology', () => {
    for (const generic of forms.filter((f) => f.category))
      for (const tech of forms.filter((f) => !f.category)) expect(normalizer.backedBy(generic.form).has(tech.canonical)).toBe(false);
  });
});
