// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cvLines } from '../src/adapters/pdf/cv-lines';
import { ChromeStorage } from '../src/adapters/storage/chrome-storage';
import { parseProfileJson } from '../src/adapters/storage/profile-schema';
import { LLMError, PageReadError } from '../src/application/ports';
import { type TailorPorts, TailorCvForPosting } from '../src/application/tailor-cv-for-posting';
import type { JobPosting, MasterProfile, TailoredCV } from '../src/domain/model';
import { App } from '../src/ui/sidepanel/App';
import { posting, profile } from './fixtures';

afterEach(cleanup);

const draft: TailoredCV = {
  postingUrl: posting.url,
  language: 'en',
  headline: 'Senior Mobile Engineer',
  summary: 'I build apps',
  skills: [],
  experiences: [
    { experienceId: 'globex', bullets: [{ sourceId: 'globex-1', text: 'Defined React-Native architecture' }] },
    {
      experienceId: 'initech',
      bullets: [
        { sourceId: 'initech-1', text: 'Built booking flows' },
        { sourceId: 'initech-2', text: 'Wrote Kotlin modules' },
      ],
    },
  ],
};

function setup(overrides: Partial<TailorPorts> = {}, data: Record<string, unknown> = { profile }) {
  const storage = new ChromeStorage({
    get: async (key) => (key in data ? { [key]: data[key] } : {}),
    set: async (items) => void Object.assign(data, items),
    remove: async (key) => void delete data[key],
  });
  const save = vi.fn<(file: Blob, fileName: string) => void>();
  const extractPosting = vi.fn(async (): Promise<JobPosting> => posting);
  const tailorCV = vi.fn(async () => draft);
  const tailor = new TailorCvForPosting({
    page: { readCurrentPage: async () => ({ url: posting.url, title: 't', text: 'x' }) },
    llm: { extractPosting, tailorCV },
    pdf: {
      render: async (cv: TailoredCV, p: MasterProfile) => {
        const text = cvLines(cv, p).map((l) => l.text).join('\n');
        return { pdf: new Blob([text]), text };
      },
    },
    storage,
    downloads: { save },
    ...overrides,
  });
  render(<App deps={{ storage, parseProfileJson, tailor }} />);
  const user = userEvent.setup();
  const click = async (name: string | RegExp) => user.click(await screen.findByRole('button', { name }));
  return { data, user, click, save, extractPosting, tailorCV, storage };
}
const history = (data: Record<string, unknown>) =>
  Object.entries(data).filter(([k]) => k.startsWith('application:')).map(([, v]) => v as { cv: TailoredCV });
const field = (name: string) => screen.findByLabelText<HTMLTextAreaElement>(name);

describe('Analizar', () => {
  it('separa must y nice, y marca lo que tienes con su evidencia', async () => {
    const { click, tailorCV } = setup();
    await click('Analizar oferta');
    await screen.findByRole('heading', { name: 'Senior Mobile Engineer' });
    const must = within(screen.getByRole('list', { name: 'Imprescindibles' })).getAllByRole('listitem');
    const nice = within(screen.getByRole('list', { name: 'Deseables' })).getAllByRole('listitem');
    expect(must).toHaveLength(4);
    expect(nice).toHaveLength(3);
    expect(must[0]?.textContent).toMatch(/✓.*React-Native.*Defined MVVM-per-feature/);
    expect(must[3]?.textContent).toMatch(/Redux Toolkit.*skills de tu perfil/);
    expect(nice[1]?.textContent).toMatch(/✗.*Kotlin/);
    expect(tailorCV).not.toHaveBeenCalled();
  });

  it('si la página no tiene requisitos, no ofrece generar el CV', async () => {
    const { click, extractPosting } = setup();
    extractPosting.mockResolvedValue({ ...posting, requirements: [] });
    await click('Analizar oferta');
    await screen.findByText(/No he encontrado requisitos/);
    expect(screen.queryByRole('button', { name: 'Generar CV' })).toBeNull();
  });

  it('sin perfil, lleva a Ajustes', async () => {
    const { click } = setup({}, {});
    await click('Analizar oferta');
    expect((await screen.findByRole('alert')).textContent).toContain('Aún no has importado tu perfil');
    await click('Abrir Ajustes');
    await screen.findByLabelText('Importar perfil (JSON)');
    await click('Volver');
    await screen.findByRole('button', { name: 'Analizar oferta' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    [new LLMError('missing-key', ''), /API key/, true],
    [new LLMError('auth', ''), /API key/, true],
    [new LLMError('rate-limit', ''), /límite de uso/, false],
    [new LLMError('bad-request', 'credit balance is too low'), /credit balance is too low/, false],
    [new PageReadError('no-access', ''), /icono de CV Tailor/, false],
    [new Error('raro'), /raro/, false],
  ])('explica el error %s', async (error, message, offersSettings) => {
    const { click, extractPosting } = setup();
    extractPosting.mockRejectedValue(error);
    await click('Analizar oferta');
    expect((await screen.findByRole('alert')).textContent).toMatch(message);
    expect(screen.queryByRole('button', { name: 'Abrir Ajustes' }) !== null).toBe(offersSettings);
  });

  it('mientras trabaja lo indica y no deja lanzar otra petición', async () => {
    const { click, extractPosting } = setup();
    let finish = (_: JobPosting) => {};
    extractPosting.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await click('Analizar oferta');
    expect((await screen.findByRole('status')).textContent).toContain('Leyendo la oferta');
    expect(screen.getByRole('button', { name: 'Analizar oferta' }).matches(':disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Ajustes' }).matches(':disabled')).toBe(true);
    finish(posting);
    await screen.findByRole('button', { name: 'Generar CV' });
  });

  it('al volver de Ajustes con otro perfil, actualiza los requisitos sin gastar otra llamada', async () => {
    const { click, extractPosting, storage } = setup();
    await click('Analizar oferta');
    await screen.findByText('Kotlin');
    await click('Ajustes');
    await storage.saveProfile({ ...profile, extraSkills: [...profile.extraSkills, 'Kotlin'] });
    await click('Volver');
    const nice = await screen.findByRole('list', { name: 'Deseables' });
    await vi.waitFor(() => expect(within(nice).getAllByRole('listitem')[1]?.textContent).toMatch(/✓.*Kotlin/));
    expect(extractPosting).toHaveBeenCalledTimes(1);
  });
});

describe('Revisar', () => {
  async function generated() {
    const ctx = setup();
    await ctx.click('Analizar oferta');
    await ctx.click('Generar CV');
    await field('Titular');
    return ctx;
  }

  it('muestra el CV en el orden del perfil, los rechazos con su motivo y el score', async () => {
    await generated();
    expect((await field('Resumen')).value).toBe('I build apps');
    expect((await field('Skills')).value).toContain('Redux Toolkit (RTK)');
    const groups = screen.getAllByRole('group', { name: /,/ }).map((g) => g.getAttribute('aria-label'));
    expect(groups).toEqual(['Frontend Developer, Initech', 'Frontend Architect, Globex']);
    expect(screen.getByRole('list', { name: 'Descartado' }).textContent).toMatch(/Wrote Kotlin modules.*Kotlin/);
    expect(screen.queryByDisplayValue('Wrote Kotlin modules')).toBeNull();
    expect(screen.getByText(/must 4\/4 · nice/)).not.toBeNull();
  });

  it('al editar marca el score como antiguo y lo recalcula con sugerencias', async () => {
    const { user, click } = await generated();
    await user.clear(await field('Skills'));
    await user.type(await field('Skills'), 'RTK, Expo');
    await screen.findByText(/anterior a tus cambios/);
    await click('Actualizar score');
    await screen.findByText(/Redux Toolkit: aparece como RTK → usa Redux Toolkit \(RTK\)/);
    expect((await field('Skills')).value).toBe('RTK, Expo');
    expect(screen.queryByText(/anterior a tus cambios/)).toBeNull();
  });

  it('avisa si lo que escribes no lo respalda el perfil, sin borrarlo', async () => {
    const { user, click } = await generated();
    await user.type(await field('Titular'), ' Kotlin');
    await click('Actualizar score');
    expect((await screen.findByRole('list', { name: 'Avisos' })).textContent).toContain('Kotlin');
    expect((await field('Titular')).value).toBe('Senior Mobile Engineer Kotlin');
  });

  it('si falla la generación, conserva el análisis y permite reintentar', async () => {
    const { click, tailorCV } = setup();
    tailorCV.mockRejectedValueOnce(new LLMError('unavailable', ''));
    await click('Analizar oferta');
    await click('Generar CV');
    await screen.findByRole('alert');
    await click('Generar CV');
    await field('Titular');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Descargar', () => {
  it('descarga lo que hay en pantalla, aunque no se haya actualizado el score, y lo guarda', async () => {
    const { data, user, click, save } = setup();
    await click('Analizar oferta');
    await click('Generar CV');
    await user.type(await field('Titular'), ' (editado)');
    await click('Quitar bullet 1 de Initech');
    await click('Descargar PDF');
    await screen.findByText(/CV descargado y guardado en el historial/);
    expect(save.mock.calls[0]![1]).toBe('CV_Mati_Acme.pdf');
    expect(history(data)).toHaveLength(1);
    const { cv } = history(data)[0]!;
    expect(cv.headline).toBe('Senior Mobile Engineer (editado)');
    expect(cv.experiences.flatMap((e) => e.bullets.map((b) => b.sourceId))).toEqual(['globex-1']);
    expect(screen.queryByText(/anterior a tus cambios/)).toBeNull();

    await user.type(await field('Titular'), '!');
    expect(screen.queryByText(/CV descargado/)).toBeNull();
    await click('Descargar PDF');
    await screen.findByText(/CV descargado/);
    expect(history(data)).toHaveLength(1);
  });

  it('los bullets vacíos no llegan al CV', async () => {
    const { data, user, click } = setup();
    await click('Analizar oferta');
    await click('Generar CV');
    await user.clear(await field('Bullet 1 de Globex'));
    await click('Descargar PDF');
    await screen.findByText(/CV descargado/);
    expect(history(data)[0]!.cv.experiences.flatMap((e) => e.bullets.map((b) => b.sourceId))).toEqual(['initech-1']);
  });

  it('si no se guarda en el historial, lo dice', async () => {
    const { click } = setup({
      storage: { loadProfile: async () => profile, saveApplication: () => Promise.reject(new Error('quota')) },
    });
    await click('Analizar oferta');
    await click('Generar CV');
    await click('Descargar PDF');
    await screen.findByText(/no se pudo guardar en el historial/);
  });

  it('ir a Ajustes y volver no pierde los cambios', async () => {
    const { user, click } = setup();
    await click('Analizar oferta');
    await click('Generar CV');
    await user.type(await field('Titular'), ' X');
    await click('Ajustes');
    await click('Volver');
    expect((await field('Titular')).value).toBe('Senior Mobile Engineer X');
  });
});
