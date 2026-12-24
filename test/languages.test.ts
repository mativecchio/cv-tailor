import { languageBacking, parseLanguage, profileLevel } from '../src/domain/languages';

describe('parseLanguage', () => {
  it.each([
    ['Inglés B2', 'english', 'b2'],
    ['English (C1)', 'english', 'c1'],
    ['B2 English', 'english', 'b2'],
    ['English B2+', 'english', 'b2'],
    ['C1 or higher English', 'english', 'c1'],
    ['Inglés mínimo B2', 'english', 'b2'],
    ['Inglés B2 o superior', 'english', 'b2'],
    ['Inglés: nivel alto (B2/C1)', 'english', 'c1'],
    ['Fluent English', 'english', 'words'],
    ['nivel alto de inglés', 'english', 'words'],
    ['bilingual English', 'english', 'words'],
    ['Native Spanish', 'spanish', 'native'],
    ['Castellano', 'spanish', null],
    ['Inglés', 'english', null],
    ['Conocimientos de inglés', 'english', null],
    ['Dominio del inglés', 'english', null],
    ['Knowledge of English', 'english', null],
    ['Good command of English', 'english', 'words'],
    ['Checo B1', 'czech', 'b1'],
    ['Valenciano', 'valencian', null],
  ])('%s → %s %s', (term, id, level) => {
    expect(parseLanguage(term)).toEqual({ id, level });
  });

  it.each(['English documentation', 'near-native English', 'Go', 'Polish the UI', 'English and Spanish', 'B2'])('%s is not a language requirement', (term) => {
    expect(parseLanguage(term)).toBeNull();
  });
});

describe('profileLevel', () => {
  it.each([
    ['B2', 'b2'],
    ['B2 (listening C1)', 'b2'],
    ['B1/B2', 'b1'],
    ['Professional (C1)', 'c1'],
    ['Upper intermediate (B2)', 'b2'],
    ['C1 professional working proficiency', 'c1'],
    ['B2 - Cambridge certificate', 'b2'],
    ['Native', 'native'],
    ['Nativo', 'native'],
    ['Native (C2)', 'native'],
    ['C1/Native', 'c1'],
    ['B2, listening native', 'b2'],
    ['C1 Advanced (CAE)', 'c1'],
    ['C1 (IELTS 7.5)', 'c1'],
    ['B2 (listening comprehension C1)', 'b2'],
    ['Native or bilingual proficiency', 'native'],
  ])('%s → %s', (level, expected) => {
    expect(profileLevel(level)).toBe(expected);
  });

  it.each([
    'good',
    'near-native',
    'Good (listening C1)',
    'Conversational with native speaker',
    'Preparing C1',
    'Working on C1',
    'Estudiando el C1',
    'Pending: C1',
    'C1 (pending)',
    'C1, not yet',
    'C1 \u2013 preparing',
    'Aún no tengo C1',
    'B2, preparing C1',
  ])('%s is not a clear level', (level) => {
    expect(profileLevel(level)).toBeNull();
  });
});

describe('languageBacking', () => {
  const met = (term: string, level: string, name = 'English') => languageBacking(parseLanguage(term)!, [{ name, level }]).length > 0;

  it('needs the level asked for, or a higher one', () => {
    expect(met('Inglés B1', 'B2')).toBe(true);
    expect(met('Inglés B2', 'B2')).toBe(true);
    expect(met('Inglés C1', 'B2 (listening C1)')).toBe(false);
    expect(met('Inglés B2', 'good')).toBe(false);
  });

  it('without a level, listing the language is enough', () => {
    expect(met('Inglés', 'good')).toBe(true);
    expect(met('Inglés', 'Native', 'Spanish')).toBe(false);
  });

  it('a level in words is only met by a native speaker', () => {
    expect(met('Fluent English', 'C2')).toBe(false);
    expect(met('Fluent English', 'Native')).toBe(true);
    expect(met('English C2', 'Native')).toBe(true);
    expect(met('Native English', 'C2')).toBe(false);
  });
});
