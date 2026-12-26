import { scoreAgainstPosting } from '../src/domain/ats-scorer';
import { guardTailoredCV } from '../src/domain/cv/tailored-cv-guard';
import type { MasterProfile, TailoredCV } from '../src/domain/model';
import { matchRequirements } from '../src/domain/requirement-matcher';
import { posting, profile } from './fixtures';

describe('matchRequirements', () => {
  const matches = matchRequirements(posting, profile);
  const by = (form: string) => matches.find((m) => m.postingForm === form)!;

  it('encuentra evidencia aunque el perfil use otra forma', () => {
    expect(by('React.js').sourceIds).toEqual(['initech-1']); // perfil dice "ReactJS"
    expect(by('React-Native').sourceIds).toEqual(['globex-1']);
    expect(by('TS').sourceIds).toEqual(['initech-1']); // perfil dice "TypeScript"
    expect(by('Hexagonal Architecture').sourceIds).toEqual(['globex-2']); // "Ports and Adapters"
  });

  it('usa extraSkills como evidencia', () => {
    expect(by('Redux Toolkit').sourceIds).toEqual(['extra-skill']); // declarado como "RTK"
  });

  it('términos no técnicos por texto literal', () => {
    expect(by('Mentoring').inProfile).toBe(true);
  });

  it('no inventa: Kotlin no está en el perfil', () => {
    expect(by('Kotlin').inProfile).toBe(false);
  });

  it.each([
    ['Java', 'Built apps with JavaScript'],
    ['Go', 'Stored data in MongoDB'],
    ['C++', 'Wrote services in C#'],
  ])('%s no se da por cumplido con "%s"', (term, text) => {
    const own = { ...profile, extraSkills: [], experiences: [{ ...profile.experiences[0]!, bullets: [{ id: 'b', text }] }] };
    const [match] = matchRequirements({ ...posting, requirements: [{ term, priority: 'must' }] }, own);
    expect(match?.inProfile).toBe(false);
  });

  it('ordena must antes que nice', () => {
    expect(matches.slice(0, 4).every((m) => m.priority === 'must')).toBe(true);
  });
});

describe('scoreAgainstPosting', () => {
  const matches = matchRequirements(posting, profile);

  it('detecta variantes arreglables y faltantes', () => {
    const cvText = 'Skills: React Native, React.js, TypeScript, RTK. Built apps with Ports and Adapters.';
    const score = scoreAgainstPosting(cvText, matches);
    const status = (f: string) => score.items.find((i) => i.match.postingForm === f)!.status;

    expect(status('React.js')).toEqual({ kind: 'literal' });
    expect(status('React-Native')).toMatchObject({ kind: 'variant', foundAs: 'React Native' });
    expect(status('TS')).toMatchObject({ kind: 'variant', foundAs: 'TypeScript', suggestion: 'TS (TypeScript)' });
    expect(status('Redux Toolkit')).toMatchObject({ kind: 'variant', foundAs: 'RTK' });
    expect(status('Mentoring')).toEqual({ kind: 'missing-but-in-profile' });
    expect(status('Kotlin')).toEqual({ kind: 'missing' });
    expect(score.must).toEqual({ covered: 1, total: 4 });
  });

  it('con las formas de la oferta, cubre todos los must', () => {
    const cvText = 'React-Native (React Native) · React.js (React) · TS (TypeScript) · Redux Toolkit (RTK)';
    expect(scoreAgainstPosting(cvText, matches).must).toEqual({ covered: 4, total: 4 });
  });
});

describe('guardTailoredCV', () => {
  const matches = matchRequirements(posting, profile);
  const base: TailoredCV = { postingUrl: posting.url, language: 'en', headline: '', summary: '', skills: [], experiences: [] };

  it('acepta reescrituras con la forma de la oferta', () => {
    const cv = { ...base, experiences: [{ experienceId: 'initech', bullets: [
      { sourceId: 'initech-1', text: 'Delivered booking flows with React.js and TS for a travel booking platform' },
    ] }] };
    expect(guardTailoredCV(cv, profile, matches).rejected).toEqual([]);
  });

  it('rechaza bullets sin fuente', () => {
    const cv = { ...base, experiences: [{ experienceId: 'initech', bullets: [
      { sourceId: 'nope', text: 'Led a team of 20' },
    ] }] };
    expect(guardTailoredCV(cv, profile, matches).rejected[0]?.reason).toBe('unknown-source');
  });

  it('rechaza tecnologías inventadas', () => {
    const cv = { ...base, experiences: [{ experienceId: 'initech', bullets: [
      { sourceId: 'initech-1', text: 'Built booking flows in React.js, TypeScript and GraphQL' },
    ] }] };
    const { rejected, cv: out } = guardTailoredCV(cv, profile, matches);
    expect(rejected[0]).toMatchObject({ reason: 'invented-tech', detail: 'GraphQL' });
    expect(out.experiences[0]?.bullets).toEqual([]);
  });

  it('permite skills declaradas en extraSkills', () => {
    const cv = { ...base, experiences: [{ experienceId: 'globex', bullets: [
      { sourceId: 'globex-1', text: 'Defined MVVM-per-feature architecture for React Native apps with Expo' },
    ] }] };
    expect(guardTailoredCV(cv, profile, matches).rejected).toEqual([]);
  });

  it('rechaza bullets colocados en otra experiencia', () => {
    const cv = { ...base, experiences: [{ experienceId: 'initech', bullets: [
      { sourceId: 'globex-1', text: 'Defined MVVM architecture for React Native apps' },
    ] }] };
    const { rejected, cv: out } = guardTailoredCV(cv, profile, matches);
    expect(rejected[0]).toMatchObject({ reason: 'wrong-experience', detail: 'globex' });
    expect(out.experiences[0]?.bullets).toEqual([]);
  });

  it('descarta experiencias que no existen en el perfil', () => {
    const cv = { ...base, experiences: [{ experienceId: 'google', bullets: [
      { sourceId: 'globex-1', text: 'Defined MVVM architecture' },
    ] }] };
    const { rejected, cv: out } = guardTailoredCV(cv, profile, matches);
    expect(rejected[0]?.reason).toBe('wrong-experience');
    expect(out.experiences).toEqual([]);
  });

  it('titular y summary con tecnología inventada: vuelve al texto del perfil', () => {
    const own = { ...profile, summary: 'Frontend developer' };
    const { rejected, cv } = guardTailoredCV({ ...base, headline: 'Kubernetes Lead', summary: 'Years of GraphQL' }, own, matches);
    expect(cv).toMatchObject({ headline: own.headline, summary: own.summary });
    expect(rejected).toEqual([
      { field: 'headline', text: 'Kubernetes Lead', reason: 'invented-tech', detail: 'Kubernetes' },
      { field: 'summary', text: 'Years of GraphQL', reason: 'invented-tech', detail: 'GraphQL' },
    ]);
  });

  it('titular y summary pueden usar cualquier tecnología del perfil, con la forma de la oferta', () => {
    const draft = { ...base, headline: 'React-Native Engineer', summary: 'I aim for tested TS code with RTK' };
    const { rejected, cv } = guardTailoredCV(draft, profile, matches);
    expect(rejected).toEqual([]);
    expect(cv).toEqual(draft);
  });

  it('rechaza requisitos de la oferta sin respaldo, aunque no estén en el catálogo', () => {
    const cv = { ...base, summary: 'Kotlin developer', experiences: [{ experienceId: 'initech', bullets: [
      { sourceId: 'initech-1', text: 'Built booking flows in React.js and Kotlin' },
      { sourceId: 'initech-2', text: 'Set up CI/CD and mentoring' }, // mentoring solo consta en globex-2
    ] }] };
    const { rejected, cv: out } = guardTailoredCV(cv, profile, matches);
    expect(rejected).toMatchObject([
      { field: 'summary', reason: 'unsupported-requirement', detail: 'Kotlin' },
      { bullet: { sourceId: 'initech-1' }, reason: 'unsupported-requirement', detail: 'Kotlin' },
      { bullet: { sourceId: 'initech-2' }, reason: 'unsupported-requirement', detail: 'Mentoring' },
    ]);
    expect(out.summary).toBe(profile.summary);
    expect(out.experiences[0]?.bullets).toEqual([]);
  });

  it('acepta requisitos fuera del catálogo si constan en la fuente o en extraSkills', () => {
    const own = { ...profile, extraSkills: ['Kotlin'] };
    const cv = { ...base, experiences: [{ experienceId: 'globex', bullets: [
      { sourceId: 'globex-2', text: 'Mentoring of 4 devs, some Kotlin' },
    ] }] };
    expect(guardTailoredCV(cv, own, matchRequirements(posting, own)).rejected).toEqual([]);
  });
});

/** Matches of the terms against a profile with only these bullets, skills and languages. */
const matchTerms = (terms: string[], { bullets = [], extraSkills = [], languages = [] }: { bullets?: string[] } & Partial<Pick<MasterProfile, 'extraSkills' | 'languages'>>) => {
  const experiences = [{ ...profile.experiences[0]!, bullets: bullets.map((text, i) => ({ id: `b${i}`, text })) }];
  const own = { ...profile, extraSkills, languages, experiences };
  return matchRequirements({ ...posting, requirements: terms.map((term) => ({ term, priority: 'must' as const })) }, own);
};
const isMet = (term: string, own: Parameters<typeof matchTerms>[1]) => matchTerms([term], own)[0]!.inProfile;

describe('matchRequirements: what the profile already says', () => {
  it.each([
    ['JavaScript', 'JavaScript (ES6+)'],
    ['React Native', 'React Native (CLI / Expo)'],
    ['Expo', 'React Native (CLI / Expo)'],
    ['MVVM', 'MVVM (per feature)'],
    ['Crashlytics', 'Firebase (Analytics/Crashlytics)'],
    ['APIs REST', 'REST APIs'],
    ['C++', 'C++'],
  ])('%s is met by the skill "%s"', (term, skill) => {
    expect(matchTerms([term], { extraSkills: [skill] })[0]).toMatchObject({ inProfile: true, sourceIds: ['extra-skill'] });
  });

  it.each([
    ['Java with Docker', 'Built services with Docker'],
    ['C', 'Wrote drivers in C++'],
    ['C', 'Wrote services in C#'],
    ['JavaScript frameworks', 'Wrote JavaScript'],
    ['backend', 'Built Node.js services'],
    ['buenas prácticas', 'Clean Code'],
    ['integration tests', 'Set up Jest and Cypress'],
    ['front automated tests', 'Set up pytest'],
    ['Jest', 'Did unit testing'],
    ['PostgreSQL', 'Used relational databases'],
    ['backend', 'Worked with the backend team'],
    ['Back - end', 'No back-end experience'],
    ['backend', 'Rolled the release back - end users kept working'],
  ])('%s is not met by "%s"', (term, text) => {
    expect(isMet(term, { bullets: [text] })).toBe(false);
    expect(isMet(term, { extraSkills: [text] })).toBe(false);
  });

  it.each([
    ['C++', 'Wrote C++11 modules'],
    ['DB relacionales', 'Modelled data in PostgreSQL'],
    ['pruebas automatizadas de front', 'Set up Cypress'],
    ['Revisiones de código', 'Led code reviews'],
    ['Revisión de código', 'revision de codigo'],
    ['full stack', 'Fullstack development'],
    ['Full-stack', 'Full - stack work'],
    ['C#', 'Services in C Sharp'],
    ['C++', 'Drivers in C plus plus'],
    ['Full-stack', 'Full\u2011stack development'],
    ['unit/integration tests', 'Wrote unit and integration tests'],
  ])('%s is met by "%s"', (term, text) => {
    expect(isMet(term, { bullets: [text] })).toBe(true);
  });

  it('a term with two technologies needs both, and half of it is no evidence', () => {
    expect(matchTerms(['React / Redux'], { bullets: ['Used React', 'Used Redux'] })[0]).toMatchObject({
      canonical: 'react+redux', known: true, sourceIds: ['b0', 'b1'], inProfile: true,
    });
    expect(matchTerms(['React / Redux'], { bullets: ['Used React'] })[0]).toMatchObject({ sourceIds: [], inProfile: false });
    expect(matchTerms(['React / Redux', 'Redux and React'], {})).toHaveLength(1);
  });

  it('languages: compares the level and keeps one row per level', () => {
    const languages = [{ name: 'English', level: 'B2 (listening C1)' }];
    expect(matchTerms(['Inglés B2', 'English C1', 'English'], { languages })).toMatchObject([
      { postingForm: 'Inglés B2', inProfile: true, sourceIds: ['language:English'] },
      { postingForm: 'English C1', inProfile: false, sourceIds: [] },
      { postingForm: 'English', inProfile: true },
    ]);
    expect(isMet('Inglés B2', {})).toBe(false);
  });
});

describe('scoreAgainstPosting with compound terms', () => {
  const matches = matchTerms(['React / Redux'], { bullets: ['Used React and Redux'] });
  const status = (text: string) => scoreAgainstPosting(text, matches).items[0]!.status;

  it('suggests the posting form only when every part is in the CV', () => {
    expect(status('Built with React and Redux')).toEqual({ kind: 'variant', foundAs: 'React, Redux', suggestion: 'React / Redux' });
    expect(status('Built with React')).toEqual({ kind: 'missing-but-in-profile' });
  });
});
