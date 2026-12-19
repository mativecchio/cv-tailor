import { readFileSync } from 'node:fs';
import { ChromeStorage, type KeyValueArea } from '../src/adapters/storage/chrome-storage';
import { parseProfileJson } from '../src/adapters/storage/profile-schema';
import { ProfileError } from '../src/application/ports';
import type { TailoredCV } from '../src/domain/model';
import { posting, profile } from './fixtures';

/** Como chrome.storage: guarda copias serializadas, no referencias. */
function fakeArea() {
  const data: Record<string, string> = {};
  const area: KeyValueArea = {
    get: async (key) => (key in data ? { [key]: JSON.parse(data[key]!) } : {}),
    set: async (items) => {
      for (const [k, v] of Object.entries(items)) data[k] = JSON.stringify(v);
    },
    remove: async (key) => void delete data[key],
  };
  return { area, data };
}

const issuesOf = (json: unknown): string[] => {
  try {
    parseProfileJson(typeof json === 'string' ? json : JSON.stringify(json));
  } catch (e) {
    if (e instanceof ProfileError) return e.issues;
    throw e;
  }
  return [];
};

describe('ChromeStorage', () => {
  it('el motor por defecto es la CLI; se guarda el elegido', async () => {
    const storage = new ChromeStorage(fakeArea().area);
    expect(await storage.loadLlmEngine()).toBe('cli');
    await storage.saveLlmEngine('api');
    expect(await storage.loadLlmEngine()).toBe('api');
  });

  it('guarda y recupera el perfil', async () => {
    const storage = new ChromeStorage(fakeArea().area);
    await storage.saveProfile(profile);
    expect(await storage.loadProfile()).toEqual(profile);
  });

  it('sin perfil → ProfileError "missing"', async () => {
    await expect(new ChromeStorage(fakeArea().area).loadProfile()).rejects.toMatchObject({
      name: 'ProfileError',
      kind: 'missing',
    });
  });

  it('perfil guardado que ya no cumple el formato → ProfileError "invalid"', async () => {
    const { area } = fakeArea();
    await area.set({ profile: { name: 'Mati' } });
    await expect(new ChromeStorage(area).loadProfile()).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('no guarda un perfil inválido ni pisa el anterior', async () => {
    const storage = new ChromeStorage(fakeArea().area);
    await storage.saveProfile(profile);
    await expect(storage.saveProfile({ ...profile, name: '' })).rejects.toMatchObject({ kind: 'invalid' });
    expect(await storage.loadProfile()).toEqual(profile);
  });

  it('cada candidatura se guarda aparte, también si se guardan a la vez', async () => {
    const { area, data } = fakeArea();
    const storage = new ChromeStorage(area);
    const cv: TailoredCV = { postingUrl: posting.url, language: 'en', headline: '', summary: '', skills: [], experiences: [] };
    const first = { posting, cv, createdAt: '2026-12-15T10:00:00.000Z' };
    const second = { posting, cv, createdAt: '2026-12-15T11:00:00.000Z' };
    await Promise.all([storage.saveApplication(first), storage.saveApplication(second)]);
    expect(Object.values(data).map((v) => JSON.parse(v))).toEqual([first, second]);
  });
});

describe('parseProfileJson', () => {
  it('acepta el perfil de ejemplo', () => {
    expect(parseProfileJson(readFileSync('profile.example.json', 'utf8')).name).toBe('Ada Ejemplo');
  });

  it('las listas y el summary son opcionales', () => {
    const { summary, extraSkills, languages, education, ...minimal } = profile;
    expect(parseProfileJson(JSON.stringify(minimal))).toMatchObject({
      summary: '',
      extraSkills: [],
      languages: [],
      education: [],
    });
  });

  it('rechaza lo que no es JSON', () => {
    expect(issuesOf('{ nope')).toHaveLength(1);
  });

  it('indica la ruta de cada error', () => {
    const [exp] = profile.experiences;
    const issues = issuesOf({ ...profile, experiences: [{ ...exp, start: '2024-01' }] });
    expect(issues).toEqual(['experiences.0.start: usa el formato MM/YYYY']);
  });

  it('rechaza claves desconocidas en vez de perder datos en silencio', () => {
    expect(issuesOf({ ...profile, extraSkils: ['Expo'] })[0]).toContain('extraSkils');
  });

  it('rechaza ids repetidos: el guard los usa para encontrar la fuente', () => {
    const [a, b] = profile.experiences;
    const repeatedBullet = { ...b!, bullets: [{ id: 'initech-1', text: 'Otro' }] };
    expect(issuesOf({ ...profile, experiences: [a, repeatedBullet] })).toEqual([
      'experiences.1.bullets.0.id: id repetido "initech-1"',
    ]);
    expect(issuesOf({ ...profile, experiences: [a, { ...b!, id: 'initech' }] })).toEqual([
      'experiences.1.id: id repetido "initech"',
    ]);
  });
});

describe('ChromeStorage: respuestas guardadas', () => {
  const area = () => {
    const data: Record<string, unknown> = {};
    return {
      data,
      get: async (key: string) => (key in data ? { [key]: data[key] } : {}),
      set: async (items: Record<string, unknown>) => void Object.assign(data, items),
      remove: async (key: string) => void delete data[key],
    };
  };

  it('añade, reemplaza la misma pregunta y borra', async () => {
    const a = area();
    const storage = new ChromeStorage(a);
    expect(await storage.loadAnswers()).toEqual([]);
    await storage.saveAnswers([{ question: 'Visa?', answer: 'Yes' }, { question: 'Start date', answer: 'ASAP' }]);
    await storage.saveAnswers([{ question: 'visa', answer: 'No' }]);
    expect(await storage.loadAnswers()).toEqual([{ question: 'Start date', answer: 'ASAP' }, { question: 'visa', answer: 'No' }]);
    await storage.deleteAnswer('VISA?');
    expect(await storage.loadAnswers()).toEqual([{ question: 'Start date', answer: 'ASAP' }]);
  });

  it('conserva la empresa de cada respuesta al guardar otra, reemplazar y borrar', async () => {
    const a = area();
    const storage = new ChromeStorage(a);
    await storage.saveAnswers([{ question: 'Why us?', answer: 'I love Acme.', company: 'Acme' }, { question: 'Visa?', answer: 'Yes' }]);
    await storage.saveAnswers([{ question: 'Start date', answer: 'ASAP', company: 'Globex' }]);
    await storage.deleteAnswer('Visa?');
    expect(await storage.loadAnswers()).toEqual([
      { question: 'Why us?', answer: 'I love Acme.', company: 'Acme' },
      { question: 'Start date', answer: 'ASAP', company: 'Globex' },
    ]);
  });

  it('las respuestas guardadas antes de existir la empresa siguen valiendo', async () => {
    const a = area();
    a.data.answers = [{ question: 'Visa?', answer: 'Yes' }];
    expect(await new ChromeStorage(a).loadAnswers()).toEqual([{ question: 'Visa?', answer: 'Yes' }]);
  });

  it('si lo guardado no tiene el formato esperado, empieza de cero', async () => {
    const a = area();
    a.data.answers = [{ question: 1 }];
    expect(await new ChromeStorage(a).loadAnswers()).toEqual([]);
  });
});
