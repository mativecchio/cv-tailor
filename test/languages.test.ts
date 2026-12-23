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
    ['B2 (listening C1)', 'b2'],
    ['Professional (C1)', 'c1'],
    ['B1/B2', 'b1'],
    ['Native', 'native'],
    ['Nativo', 'native'],
    ['Native (C2)', 'native'],
    ['near-native', null],
    ['good', null],
    ['Native or bilingual proficiency', 'native'],
    ['Preparing C1', null],
    ['Preparing for C1', null],
    ['not C1 yet', null],
    ['C1 pending', null],
    ['Studying for C1', null],
    ['Estudiando el C1', null],
    ['Not yet C1', null],
    ['Aún no tengo C1', null],
    ['C1 not passed', null],
    ['C1, pending', null],
    ['C1 - not yet', null],
    ['B2 and preparing C1', 'b2'],
    ['B2 \u2013 preparing C1', 'b2'],
    ['C1 professional working proficiency', 'c1'],
    ['B2, not yet C1', 'b2'],
    ['Learning (A2)', 'a2'],
    ['Studying, B1', 'b1'],
    ['B2, not certified', 'b2'],
    ['B2, preparing C1', 'b2'],
    ['Upper intermediate (B2)', 'b2'],
  ])('%s → %s', (level, expected) => {
    expect(profileLevel(level)).toBe(expected);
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
