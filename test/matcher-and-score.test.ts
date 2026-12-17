import { scoreAgainstPosting } from '../src/domain/ats-scorer';
import { guardTailoredCV } from '../src/domain/cv/tailored-cv-guard';
import type { TailoredCV } from '../src/domain/model';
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
