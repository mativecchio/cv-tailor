import { FillApplicationForm } from '../src/application/fill-application-form';
import type { FillEntry } from '../src/domain/form/model';
import type { TailoredCV } from '../src/domain/model';
import { posting, profile } from './fixtures';

const cv: TailoredCV = { postingUrl: posting.url, language: 'en', headline: 'H', summary: '', skills: [], experiences: [] };

describe('FillApplicationForm', () => {
  it('propone con el perfil y adjunta el CV renderizado con su nombre', async () => {
    const fill = vi.fn(async (entries: FillEntry[]) => entries.map((e) => ({ key: e.key, status: 'filled' as const })));
    const render = vi.fn(async () => ({ pdf: new Blob(['pdf']), text: '' }));
    const apply = new FillApplicationForm({
      form: {
        scan: async () => [{ key: 'id:email', label: 'Email', kind: 'text', required: true, currentValue: '' }],
        fill,
      },
      pdf: { render },
      answers: { loadAnswers: async () => [], saveAnswers: vi.fn() },
      storage: { loadProfile: async () => profile },
    });
    expect(await apply.propose(profile)).toMatchObject([{ value: 'mati@example.com', source: 'email' }]);

    await apply.fill([{ key: 'id:email', value: 'x@y.z' }], { key: 'id:resume', cv, profile, company: 'Acme' });
    expect(render).toHaveBeenCalledWith(cv, profile);
    expect(fill).toHaveBeenCalledWith([{ key: 'id:email', value: 'x@y.z' }], { key: 'id:resume', name: 'CV_Mati_Acme.pdf', file: expect.any(Blob) });
  });

  it('sin perfil explícito usa el guardado (rellenar sin analizar la oferta)', async () => {
    const apply = new FillApplicationForm({
      form: { scan: async () => [{ key: 'id:email', label: 'Email', kind: 'text', required: true, currentValue: '' }], fill: vi.fn() },
      pdf: { render: vi.fn() },
      answers: { loadAnswers: async () => [], saveAnswers: vi.fn() },
      storage: { loadProfile: async () => profile },
    });
    expect(await apply.propose()).toMatchObject([{ value: 'mati@example.com', source: 'email' }]);
  });

  it('nunca escribe ni recuerda una aceptación legal, aunque la UI la mande', async () => {
    const fill = vi.fn(async (entries: FillEntry[]) => entries.map((e) => ({ key: e.key, status: 'filled' as const })));
    const saveAnswers = vi.fn(async () => {});
    const apply = new FillApplicationForm({
      form: {
        scan: async () => [
          { key: 'id:city', label: 'City', kind: 'text', required: false, currentValue: '' },
          { key: 'id:privacy', label: '¿Aceptas la política de privacidad?', kind: 'select', required: true, currentValue: '', options: ['Sí', 'No'] },
        ],
        fill,
      },
      pdf: { render: vi.fn() },
      answers: { loadAnswers: async () => [], saveAnswers },
      storage: { loadProfile: async () => profile },
    });
    await apply.propose(profile);

    await apply.remember([{ question: 'City', answer: 'Madrid' }, { question: '¿Aceptas la política de privacidad?', answer: 'Sí' }]);
    expect(saveAnswers).toHaveBeenCalledWith([{ question: 'City', answer: 'Madrid' }]);
    expect(await apply.fill([{ key: 'id:city', value: 'Madrid' }, { key: 'id:privacy', value: 'Sí' }], null)).toEqual([{ key: 'id:city', status: 'filled' }]);
    expect(fill).toHaveBeenCalledWith([{ key: 'id:city', value: 'Madrid' }], null);
  });

  it('sin CV no renderiza nada', async () => {
    const render = vi.fn();
    const fill = vi.fn(async () => []);
    const apply = new FillApplicationForm({ form: { scan: async () => [], fill }, pdf: { render }, answers: { loadAnswers: async () => [], saveAnswers: vi.fn() },
      storage: { loadProfile: async () => profile } });
    await apply.fill([], null);
    expect(render).not.toHaveBeenCalled();
    expect(fill).toHaveBeenCalledWith([], null);
  });
});
