import { fitToLength, guardDraftedAnswers, isDraftable, toOpenQuestion } from '../src/domain/form/draft-answers';
import type { FieldProposal, FormField, OpenQuestion } from '../src/domain/form/model';
import { matchRequirements } from '../src/domain/requirement-matcher';
import { posting, profile } from './fixtures';

const field = (label: string, extra: Partial<FormField> = {}): FormField => ({
  key: `id:${label}`, label, kind: 'textarea', required: false, currentValue: '', ...extra,
});
const open = (label: string, extra: Partial<FormField> = {}): FieldProposal => ({ field: field(label, extra), value: '', source: null });

describe('isDraftable', () => {
  it('accepts an empty textarea with no proposal', () => {
    expect(isDraftable(open('Why do you want to work at Acme?'))).toBe(true);
  });

  it.each([
    ['a text input', open('Website', { kind: 'text' })],
    ['a select', open('Years of experience', { kind: 'select', options: ['1', '2'] })],
    ['a signature textarea', open('Signature')],
    ['a legal textarea', open('Type "I agree" to accept the privacy policy')],
    ['a textarea with text on the page', open('Cover letter', { currentValue: 'Dear team' })],
  ])('rejects %s', (_, proposal) => {
    expect(isDraftable(proposal)).toBe(false);
  });

  it('rejects a textarea that already has a saved answer or a draft', () => {
    expect(isDraftable({ ...open('Why us?'), value: 'Because', source: 'saved' })).toBe(false);
    expect(isDraftable({ ...open('Why us?'), value: 'Because', source: 'generated' })).toBe(false);
  });
});

describe('toOpenQuestion', () => {
  it('keeps the key, the label and the maxlength', () => {
    expect(toOpenQuestion(field('Why us?', { maxLength: 300 }))).toEqual({ key: 'id:Why us?', question: 'Why us?', maxLength: 300 });
    expect(toOpenQuestion(field('Why us?'))).toEqual({ key: 'id:Why us?', question: 'Why us?' });
  });
});

describe('fitToLength', () => {
  it('keeps a text that fits, or any text without a limit', () => {
    expect(fitToLength('One. Two.', 9)).toBe('One. Two.');
    expect(fitToLength('x'.repeat(5000))).toBe('x'.repeat(5000));
  });

  it('cuts after the last whole sentence that fits', () => {
    expect(fitToLength('First one. Second one! Third one?', 25)).toBe('First one. Second one!');
  });

  it('does not cut inside "Node.js" or a decimal', () => {
    expect(fitToLength('I built APIs in Node.js and React for years. Then more.', 30)).toBeNull();
    expect(fitToLength('I have 3.5 years in React. And more text here.', 30)).toBe('I have 3.5 years in React.');
  });

  it('gives null when no whole sentence fits', () => {
    expect(fitToLength('A text with no terminator that is too long', 10)).toBeNull();
  });
});

describe('guardDraftedAnswers', () => {
  const matches = matchRequirements(posting, profile);
  const q = (key: string, extra: Partial<OpenQuestion> = {}): OpenQuestion => ({ key, question: key, ...extra });
  const guard = (drafted: Parameters<typeof guardDraftedAnswers>[0], questions: OpenQuestion[]) =>
    guardDraftedAnswers(drafted, questions, profile, matches);

  it('keeps a draft the profile backs', () => {
    expect(guard([{ key: 'a', answer: 'I built booking flows in ReactJS.' }], [q('a')])).toEqual([
      { key: 'a', status: 'drafted', answer: 'I built booking flows in ReactJS.' },
    ]);
  });

  it('turns a null or blank answer into "nothing"', () => {
    expect(guard([{ key: 'a', answer: null }, { key: 'b', answer: '  ' }], [q('a'), q('b')])).toEqual([
      { key: 'a', status: 'nothing' },
      { key: 'b', status: 'nothing' },
    ]);
  });

  it('marks a question the reply left out as omitted, one outcome per question in order', () => {
    expect(guard([{ key: 'b', answer: 'I use Expo.' }], [q('a'), q('b')])).toEqual([
      { key: 'a', status: 'omitted' },
      { key: 'b', status: 'drafted', answer: 'I use Expo.' },
    ]);
  });

  it('rejects a draft with an invented technology and keeps the others', () => {
    expect(guard([{ key: 'a', answer: 'I ship GraphQL APIs.' }, { key: 'b', answer: 'I mentor developers.' }], [q('a'), q('b')])).toEqual([
      { key: 'a', status: 'rejected', reason: 'invented-tech', detail: 'GraphQL' },
      { key: 'b', status: 'drafted', answer: 'I mentor developers.' },
    ]);
  });

  it('rejects an uncatalogued posting requirement the profile does not back', () => {
    expect(guard([{ key: 'a', answer: 'I write Kotlin daily.' }], [q('a')])).toEqual([
      { key: 'a', status: 'rejected', reason: 'unsupported-requirement', detail: 'Kotlin' },
    ]);
  });

  it('accepts what only the summary or the extraSkills back', () => {
    const own = { ...profile, summary: 'Mentor and speaker on accessibility' };
    expect(guardDraftedAnswers([{ key: 'a', answer: 'I talk about accessibility and use RTK.' }], [q('a')], own, matches)).toEqual([
      { key: 'a', status: 'drafted', answer: 'I talk about accessibility and use RTK.' },
    ]);
  });

  it('checks languages the posting asks for against the level in the profile', () => {
    const asked = (term: string) => matchRequirements({ ...posting, requirements: [{ term, priority: 'must' }] }, profile);
    const answer = (level: string) => [{ key: 'a', answer: `I work daily in English ${level}.` }];
    expect(guardDraftedAnswers(answer('B2'), [q('a')], profile, asked('Inglés B2'))[0]?.status).toBe('drafted');
    expect(guardDraftedAnswers(answer('C1'), [q('a')], profile, asked('Inglés C1'))[0]).toMatchObject({ status: 'rejected', detail: 'Inglés C1' });
  });

  it('cuts a draft over the maxlength, and guards only the kept text', () => {
    const answer = 'I built booking flows in ReactJS. I also ship GraphQL APIs.';
    expect(guard([{ key: 'a', answer }], [q('a', { maxLength: 40 })])).toEqual([
      { key: 'a', status: 'drafted', answer: 'I built booking flows in ReactJS.' },
    ]);
  });

  it('rejects a draft as too long when no whole sentence fits', () => {
    expect(guard([{ key: 'a', answer: 'A long answer without any sentence end' }], [q('a', { maxLength: 10 })])).toEqual([
      { key: 'a', status: 'rejected', reason: 'too-long', detail: '10' },
    ]);
  });
});
