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
    });
    expect(await apply.propose(profile)).toMatchObject([{ value: 'mati@example.com', source: 'email' }]);

    await apply.fill([{ key: 'id:email', value: 'x@y.z' }], { key: 'id:resume', cv, profile, company: 'Acme' });
    expect(render).toHaveBeenCalledWith(cv, profile);
    expect(fill).toHaveBeenCalledWith([{ key: 'id:email', value: 'x@y.z' }], { key: 'id:resume', name: 'CV_Mati_Acme.pdf', file: expect.any(Blob) });
  });

  it('sin CV no renderiza nada', async () => {
    const render = vi.fn();
    const fill = vi.fn(async () => []);
    const apply = new FillApplicationForm({ form: { scan: async () => [], fill }, pdf: { render }, answers: { loadAnswers: async () => [], saveAnswers: vi.fn() } });
    await apply.fill([], null);
    expect(render).not.toHaveBeenCalled();
    expect(fill).toHaveBeenCalledWith([], null);
  });
});
