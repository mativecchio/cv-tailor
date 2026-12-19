// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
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

import { ChromeSessionStore } from '../src/adapters/storage/chrome-session-store';
import { SAVED_ANALYSIS_VERSION, type SavedAnalysis } from '../src/ui/tailor/analyses';
import { sessionArea } from './session-area';
import { DraftOpenAnswers } from '../src/application/draft-open-answers';
import { FillApplicationForm } from '../src/application/fill-application-form';
import type { DraftedAnswer, FillEntry, FillResult, FormField, OpenQuestion } from '../src/domain/form/model';

const FORM: FormField[] = [
  { key: 'id:first_name', label: 'First Name', kind: 'text', required: true, currentValue: '', autocomplete: 'given-name' },
  { key: 'id:email', label: 'Email', kind: 'text', required: true, currentValue: 'old@x.com', autocomplete: 'email' },
  { key: 'id:phone', label: 'Phone', kind: 'text', required: false, currentValue: '', inputType: 'tel' },
  { key: 'id:resume', label: 'Resume/CV', kind: 'file', required: true, currentValue: '' },
  { key: 'id:q1', label: 'Why us?', kind: 'textarea', required: true, currentValue: '' },
  { key: 'id:q2', label: 'Do you need a visa?', kind: 'custom', required: true, currentValue: '' },
  { key: 'id:src', label: 'How did you hear about us?', kind: 'select', required: false, currentValue: '', options: ['LinkedIn', 'Referral'] },
  { key: 'id:cover', label: 'Cover Letter', kind: 'file', required: false, currentValue: '' },
];

function setup(
  overrides: Partial<TailorPorts> = {},
  data: Record<string, unknown> = { profile },
  sessionData: Record<string, unknown> = {},
  { debuggerBuild = false, area = sessionArea(sessionData) }: { debuggerBuild?: boolean; area?: ReturnType<typeof sessionArea> } = {},
) {
  const storage = new ChromeStorage({
    get: async (key) => (key in data ? { [key]: data[key] } : {}),
    set: async (items) => void Object.assign(data, items),
    remove: async (key) => void delete data[key],
  });
  const save = vi.fn<(file: Blob, fileName: string) => void>();
  const extractPosting = vi.fn(async (): Promise<JobPosting> => posting);
  const tailorCV = vi.fn(async () => draft);
  const tailorPdf = {
    render: async (cv: TailoredCV, p: MasterProfile) => {
      const text = cvLines(cv, p).map((l) => l.text).join('\n');
      return { pdf: new Blob([text]), text };
    },
  };
  const page = { url: posting.url };
  const tailor = new TailorCvForPosting({
    page: { readCurrentPage: async () => ({ url: page.url, title: 't', text: 'x' }) },
    llm: { extractPosting, tailorCV },
    pdf: tailorPdf,
    storage,
    downloads: { save },
    ...overrides,
  });
  const analyses = new ChromeSessionStore<SavedAnalysis>('analysis:', SAVED_ANALYSIS_VERSION, area);
  // The browser tab the panel sees: the test switches it with `showTab`.
  let onUrl: (url: string) => void = () => {};
  const activeTab = { watch: (cb: (url: string) => void) => ((onUrl = cb), () => (onUrl = () => {})) };
  const scan = vi.fn(async (): Promise<FormField[]> => FORM);
  const fill = vi.fn(async (entries: FillEntry[], resume: { key: string } | null): Promise<FillResult[]> => [
    ...entries.map((e) => ({ key: e.key, status: e.key === 'id:phone' ? ('rejected' as const) : ('filled' as const) })),
    ...(resume ? [{ key: resume.key, status: 'filled' as const }] : []),
  ]);
  const choose = vi.fn(async (entries: FillEntry[]): Promise<FillResult[]> => entries.map((e) => ({ key: e.key, status: 'filled' as const })));
  const debuggerMode = {
    load: async () => data.debuggerMode === true,
    save: async (on: boolean) => void (data.debuggerMode = on),
  };
  const apply = new FillApplicationForm({
    form: { scan, fill },
    pdf: tailorPdf,
    answers: storage,
    storage,
    ...(debuggerBuild && { custom: { choose }, debuggerMode }),
  });
  const draftAnswers = vi.fn(async ({ questions }: { questions: OpenQuestion[] }): Promise<DraftedAnswer[]> =>
    questions.map((q) => ({ key: q.key, answer: 'I built booking flows in ReactJS and TypeScript.' })),
  );
  const drafts = new DraftOpenAnswers({ llm: { draftAnswers } });
  const deps = { storage, parseProfileJson, tailor, analyses, activeTab, apply, drafts, ...(debuggerBuild && { debuggerMode }) };
  const view = render(<App deps={deps} />);
  const user = userEvent.setup();
  const click = async (name: string | RegExp) => user.click(await screen.findByRole('button', { name }));
  const showTab = (url: string) => act(() => onUrl(url));
  return { data, user, click, save, extractPosting, tailorCV, storage, deps, sessionData, area, page, showTab, view, scan, fill, choose, draftAnswers };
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

describe('Cerrar y abrir el panel', () => {
  it('conserva el análisis y el CV con tus cambios', async () => {
    const { user, click, deps, extractPosting, tailorCV } = setup();
    await click('Analizar oferta');
    await click('Generar CV');
    await user.type(await field('Titular'), ' X');
    await vi.waitFor(async () =>
      expect((await deps.analyses.loadAll())[posting.url]?.draft?.form.headline).toBe('Senior Mobile Engineer X'),
    );
    cleanup();

    render(<App deps={deps} />);
    expect((await field('Titular')).value).toBe('Senior Mobile Engineer X');
    expect(screen.getByText(/anterior a tus cambios/)).not.toBeNull();
    expect(screen.getByRole('list', { name: 'Descartado' })).not.toBeNull();
    expect(extractPosting).toHaveBeenCalledTimes(1);
    expect(tailorCV).toHaveBeenCalledTimes(1);
  });

  it('conserva un análisis aunque aún no haya CV', async () => {
    const { click, deps } = setup();
    await click('Analizar oferta');
    await screen.findByRole('button', { name: 'Generar CV' });
    await vi.waitFor(async () => expect(await deps.analyses.loadAll()).toHaveProperty([posting.url]));
    cleanup();
    render(<App deps={deps} />);
    await screen.findByRole('button', { name: 'Generar CV' });
  });

  it('si lo guardado no se puede leer, empieza de cero', async () => {
    const { deps } = setup();
    cleanup();
    const failing = { loadAll: () => Promise.reject(new Error('x')), save: vi.fn(async () => {}), remove: vi.fn(async () => {}), watch: () => () => {} };
    render(<App deps={{ ...deps, analyses: failing }} />);
    await screen.findByRole('button', { name: 'Analizar oferta' });
    expect(failing.save).not.toHaveBeenCalled();
    expect(failing.remove).not.toHaveBeenCalled();
  });
});

describe('Varios análisis', () => {
  type Ctx = ReturnType<typeof setup>;
  const offer = (n: number) => ({ ...posting, url: `https://jobs.example.com/${n}`, company: `Co${n}` });
  const label = (o: JobPosting) => `${o.company} — ${o.title}`;
  const tab = (o: JobPosting) => screen.findByRole('button', { name: label(o) });
  async function analyse({ page, extractPosting, click }: Ctx, o: JobPosting, url = o.url) {
    const calls = extractPosting.mock.calls.length;
    page.url = url;
    extractPosting.mockResolvedValueOnce(o);
    await click('Analizar oferta');
    await vi.waitFor(() => expect(extractPosting).toHaveBeenCalledTimes(calls + 1));
    await tab(o);
  }
  const stored = (area: Ctx['area']) =>
    Object.fromEntries(Object.entries(area.data).filter(([k]) => k.startsWith('analysis:'))) as Record<string, { value: SavedAnalysis }>;
  const savedRecord = (o: JobPosting, n: number) => ({
    version: SAVED_ANALYSIS_VERSION,
    writer: 'other',
    seq: 1,
    value: { analysis: { posting: o, profile, matches: [], createdAt: `2026-12-19T10:00:${String(n).padStart(2, '0')}.000Z` }, draft: null, openedAt: `2026-12-19T10:00:${String(n).padStart(2, '0')}.000Z` },
  });
  const deferred = <T,>() => {
    let resolve = (_: T) => {};
    let reject = (_: unknown) => {};
    const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
    return { promise, resolve, reject };
  };

  it('each offer opens its own tab; the CV of the first one is still there', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await ctx.click('Generar CV');
    await ctx.user.type(await field('Titular'), ' A');
    await analyse(ctx, offer(2));
    expect((await tab(offer(2))).getAttribute('aria-current')).toBe('true');
    expect(screen.queryByLabelText('Titular')).toBeNull();
    await ctx.user.click(await tab(offer(1)));
    expect((await field('Titular')).value).toBe('Senior Mobile Engineer A');
  });

  it('analysing the same offer again redoes its tab and drops its CV', async () => {
    let t = Date.parse('2026-12-19T10:00:00Z');
    const ctx = setup({ now: () => new Date((t += 1000)) });
    await analyse(ctx, offer(1));
    await ctx.click('Generar CV');
    await field('Titular');
    const before = stored(ctx.area)[`analysis:${offer(1).url}`]!.value.analysis.createdAt;
    await analyse(ctx, offer(1), `${offer(1).url}#apply`);
    await screen.findByRole('button', { name: 'Generar CV' });
    expect(screen.queryByLabelText('Titular')).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Cerrar el análisis/ })).toHaveLength(1);
    await vi.waitFor(() => expect(stored(ctx.area)[`analysis:${offer(1).url}`]!.value.analysis.createdAt).not.toBe(before));
  });

  it('another ?currentJobId= is another offer', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1), 'https://jobs.example.com/search?currentJobId=1');
    await analyse(ctx, offer(2), 'https://jobs.example.com/search?currentJobId=2');
    expect(Object.keys(stored(ctx.area))).toEqual([
      'analysis:https://jobs.example.com/search?currentJobId=1',
      'analysis:https://jobs.example.com/search?currentJobId=2',
    ]);
  });

  it('with 10 open, a new offer is refused without calling Claude; a known one is still re-analysed', async () => {
    const offers = Array.from({ length: 10 }, (_, i) => offer(i));
    const ctx = setup({}, undefined, Object.fromEntries(offers.map((o, i) => [`analysis:${o.url}`, savedRecord(o, i)])));
    await tab(offers[9]!);
    ctx.page.url = offer(99).url;
    await ctx.click('Analizar oferta');
    expect((await screen.findByRole('alert')).textContent).toContain('Tienes 10 análisis abiertos');
    expect(ctx.extractPosting).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button', { name: /^Cerrar el análisis/ })).toHaveLength(10);
    await analyse(ctx, offers[3]!);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('✕ deletes only that analysis; opening the panel deletes nothing, old saved work included', async () => {
    const legacy = { version: 1, value: { analysis: null, draft: null } };
    const ctx = setup({}, undefined, { work: legacy, [`analysis:${offer(1).url}`]: savedRecord(offer(1), 1), [`analysis:${offer(2).url}`]: savedRecord(offer(2), 2) });
    await tab(offer(2));
    await ctx.area.delivered();
    expect(Object.keys(ctx.area.data)).toHaveLength(3);
    await ctx.click(`Cerrar el análisis de ${label(offer(1))}`);
    await vi.waitFor(() => expect(Object.keys(ctx.area.data)).toEqual(['work', `analysis:${offer(2).url}`]));
    expect(ctx.area.data.work).toBe(legacy);
    cleanup();
    render(<App deps={ctx.deps} />);
    await tab(offer(2));
    expect(screen.queryByRole('button', { name: label(offer(1)) })).toBeNull();
  });

  it('editing one analysis leaves the other one’s stored value as it was', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await analyse(ctx, offer(2));
    await ctx.click('Generar CV');
    await vi.waitFor(() => expect(stored(ctx.area)[`analysis:${offer(2).url}`]!.value.draft).not.toBeNull());
    const first = JSON.stringify(ctx.area.data[`analysis:${offer(1).url}`]);
    await ctx.user.type(await field('Titular'), ' B');
    await vi.waitFor(() => expect(stored(ctx.area)[`analysis:${offer(2).url}`]!.value.draft?.form.headline).toBe('Senior Mobile Engineer B'));
    expect(JSON.stringify(ctx.area.data[`analysis:${offer(1).url}`])).toBe(first);
  });

  it('switching browser tab selects that offer’s analysis; an unknown page keeps the selection', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await analyse(ctx, offer(2));
    await ctx.showTab(`${offer(1).url}#top`);
    expect((await tab(offer(1))).getAttribute('aria-current')).toBe('true');
    await ctx.showTab('https://mail.example.com/');
    expect((await tab(offer(1))).getAttribute('aria-current')).toBe('true');
  });

  it('on open, selects the analysis of the active tab even if its URL came first', async () => {
    const ctx = setup({}, undefined, { [`analysis:${offer(1).url}`]: savedRecord(offer(1), 1), [`analysis:${offer(2).url}`]: savedRecord(offer(2), 2) });
    await tab(offer(2));
    cleanup();
    const view = render(<App deps={{ ...ctx.deps, activeTab: { watch: (cb) => (cb(offer(1).url), () => {}) } }} />);
    expect((await within(view.container).findByRole('button', { name: label(offer(1)) })).getAttribute('aria-current')).toBe('true');
  });

  it('a CV still being written lands on its offer while another one is shown; meanwhile nothing else runs or closes', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await analyse(ctx, offer(2));
    await ctx.user.click(await tab(offer(1)));
    const writing = deferred<TailoredCV>();
    ctx.tailorCV.mockReturnValueOnce(writing.promise);
    await ctx.click('Generar CV');
    await ctx.showTab(offer(2).url);
    expect((await screen.findByRole('status')).textContent).toBe(`Trabajando en ${label(offer(1))}…`);
    expect(screen.getByRole('button', { name: 'Analizar oferta' }).matches(':disabled')).toBe(true);
    expect(screen.getByRole('button', { name: `Cerrar el análisis de ${label(offer(2))}` }).matches(':disabled')).toBe(true);
    writing.resolve(draft);
    await vi.waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(screen.queryByLabelText('Titular')).toBeNull();
    await ctx.user.click(await tab(offer(1)));
    await field('Titular');
  });

  it('a CV for an analysis another window closed meanwhile is dropped, not recreated', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    const writing = deferred<TailoredCV>();
    ctx.tailorCV.mockReturnValueOnce(writing.promise);
    await ctx.click('Generar CV');
    await new ChromeSessionStore('analysis:', SAVED_ANALYSIS_VERSION, ctx.area, 'other').remove(offer(1).url);
    await act(() => ctx.area.delivered());
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: label(offer(1)) })).toBeNull());
    writing.resolve(draft);
    await vi.waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    await act(() => ctx.area.delivered());
    expect(stored(ctx.area)).toEqual({});
    expect(screen.queryByRole('button', { name: label(offer(1)) })).toBeNull();
  });

  it('two windows: an edit in one shows in the other, which does not write it back', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await ctx.click('Generar CV');
    await field('Titular');
    const other = render(<App deps={{ ...ctx.deps, analyses: new ChromeSessionStore<SavedAnalysis>('analysis:', SAVED_ANALYSIS_VERSION, ctx.area) }} />);
    // Each panel is its own page in Chrome; here both share one document, so ids repeat.
    const headline = (c: HTMLElement) => c.querySelector<HTMLTextAreaElement>('textarea[id="cv-headline"]');
    await vi.waitFor(() => expect(headline(other.container)).not.toBeNull());
    await ctx.user.type(headline(ctx.view.container)!, ' X');
    await act(() => ctx.area.delivered());
    await vi.waitFor(() => expect(headline(other.container)!.value).toBe('Senior Mobile Engineer X'));
    const set = vi.spyOn(ctx.area, 'set');
    await act(() => ctx.area.delivered());
    await new Promise((r) => setTimeout(r, 20));
    expect(set).not.toHaveBeenCalled();
  });

  it('a new offer that fails opens no tab; a re-analysis that fails keeps the analysis and its CV', async () => {
    const ctx = setup();
    ctx.extractPosting.mockRejectedValueOnce(new LLMError('unavailable', ''));
    await ctx.click('Analizar oferta');
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: /^Cerrar el análisis/ })).toBeNull();
    await analyse(ctx, offer(1));
    await ctx.click('Generar CV');
    await field('Titular');
    ctx.extractPosting.mockRejectedValueOnce(new LLMError('unavailable', ''));
    await ctx.click('Analizar oferta');
    await screen.findByRole('alert');
    expect((await field('Titular')).value).toBe('Senior Mobile Engineer');
  });

  it('an error shows on the analysis it belongs to, not on the one selected', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await analyse(ctx, offer(2));
    await ctx.user.click(await tab(offer(1)));
    const writing = deferred<TailoredCV>();
    ctx.tailorCV.mockReturnValueOnce(writing.promise);
    await ctx.click('Generar CV');
    await ctx.user.click(await tab(offer(2)));
    writing.reject(new LLMError('unavailable', ''));
    await vi.waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    await ctx.user.click(await tab(offer(1)));
    await screen.findByRole('alert');
  });

  it('if a save to storage fails, the edit stays on screen and nothing is shown', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await ctx.click('Generar CV');
    await field('Titular');
    ctx.area.set = () => Promise.reject(new Error('quota'));
    await ctx.user.type(await field('Titular'), ' X');
    await new Promise((r) => setTimeout(r, 20));
    expect((await field('Titular')).value).toBe('Senior Mobile Engineer X');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('if removing from storage fails, ✕ still closes the tab and nothing is shown', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await analyse(ctx, offer(2));
    ctx.area.remove = () => Promise.reject(new Error('x'));
    await ctx.click(`Cerrar el análisis de ${label(offer(1))}`);
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: label(offer(1)) })).toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('closing the panel while a CV is being written saves nothing; reopening shows the analysis as it was', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await vi.waitFor(() => expect(stored(ctx.area)).toHaveProperty([`analysis:${offer(1).url}`]));
    const writing = deferred<TailoredCV>();
    ctx.tailorCV.mockReturnValueOnce(writing.promise);
    await ctx.click('Generar CV');
    cleanup();
    writing.resolve(draft);
    await new Promise((r) => setTimeout(r, 20));
    expect(stored(ctx.area)[`analysis:${offer(1).url}`]!.value.draft).toBeNull();
    render(<App deps={ctx.deps} />);
    await screen.findByRole('button', { name: 'Generar CV' });
    expect(screen.queryByLabelText('Titular')).toBeNull();
  });

  it('after ✕ the focus goes to the tab now selected, or to Analizar oferta when none is left', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await analyse(ctx, offer(2));
    await ctx.click(`Cerrar el análisis de ${label(offer(2))}`);
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe(label(offer(1))));
    await ctx.click(`Cerrar el análisis de ${label(offer(1))}`);
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('Analizar oferta'));
  });

  it('after ✕, coming back from Ajustes does not move the focus to that tab again', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await analyse(ctx, offer(2));
    await ctx.click(`Cerrar el análisis de ${label(offer(2))}`);
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe(label(offer(1))));
    await ctx.click('Ajustes');
    await ctx.click('Volver');
    await tab(offer(1));
    expect(document.activeElement?.textContent).toBe('Ajustes');
  });

  it('after ✕, a tab opened later does not take the focus', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await analyse(ctx, offer(2));
    await ctx.click(`Cerrar el análisis de ${label(offer(2))}`);
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe(label(offer(1))));
    await ctx.user.click(await screen.findByRole('button', { name: 'Leer formulario' }));
    await analyse(ctx, offer(3));
    expect(document.activeElement?.textContent).not.toBe(label(offer(3)));
  });

  it('switching analysis clears the rows read for the other offer', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await analyse(ctx, offer(2));
    await ctx.user.click(await tab(offer(1)));
    await ctx.click('Leer formulario');
    const row = await screen.findByRole('group', { name: 'Why us?' });
    await ctx.user.type(within(row).getByRole('textbox'), 'Porque sí');
    await ctx.user.click(await tab(offer(2)));
    await vi.waitFor(() => expect(screen.queryByRole('group', { name: 'Why us?' })).toBeNull());
    await ctx.user.click(await tab(offer(1)));
    expect(screen.queryByRole('group', { name: 'Why us?' })).toBeNull();
  });

  it('closing a tab clears the cap message', async () => {
    const offers = Array.from({ length: 10 }, (_, i) => offer(i));
    const ctx = setup({}, undefined, Object.fromEntries(offers.map((o, i) => [`analysis:${o.url}`, savedRecord(o, i)])));
    await tab(offers[9]!);
    ctx.page.url = offer(99).url;
    await ctx.click('Analizar oferta');
    await screen.findByRole('alert');
    await ctx.click(`Cerrar el análisis de ${label(offers[0]!)}`);
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a page that cannot be read opens no tab and leaves the open analyses as they were', async () => {
    let unreadable = false;
    const ctx: Ctx = setup({
      page: {
        readCurrentPage: async () => {
          if (unreadable) throw new PageReadError('no-access', '');
          return { url: ctx.page.url, title: 't', text: 'x' };
        },
      },
    });
    await analyse(ctx, offer(1));
    unreadable = true;
    await ctx.click('Analizar oferta');
    expect((await screen.findByRole('alert')).textContent).toMatch(/icono de CV Tailor/);
    expect(screen.getAllByRole('button', { name: /^Cerrar el análisis/ })).toHaveLength(1);
    expect((await tab(offer(1))).getAttribute('aria-current')).toBe('true');
    expect(ctx.extractPosting).toHaveBeenCalledTimes(1);
  });

  it('a re-analysis of an offer another window closed meanwhile is dropped, not recreated', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    const reading = deferred<JobPosting>();
    ctx.extractPosting.mockReturnValueOnce(reading.promise);
    ctx.page.url = offer(1).url;
    await ctx.click('Analizar oferta');
    await new ChromeSessionStore('analysis:', SAVED_ANALYSIS_VERSION, ctx.area, 'other').remove(offer(1).url);
    await act(() => ctx.area.delivered());
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: label(offer(1)) })).toBeNull());
    await act(async () => reading.resolve(offer(1)));
    await vi.waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    await act(() => ctx.area.delivered());
    expect(stored(ctx.area)).toEqual({});
    expect(screen.queryByRole('button', { name: label(offer(1)) })).toBeNull();
  });

  it('back from Ajustes, only the selected analysis is updated to the new profile', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await analyse(ctx, offer(2));
    await ctx.click('Ajustes');
    await ctx.storage.saveProfile({ ...profile, extraSkills: [...profile.extraSkills, 'Kotlin'] });
    await ctx.click('Volver');
    const skills = (o: JobPosting) => stored(ctx.area)[`analysis:${o.url}`]!.value.analysis.profile.extraSkills;
    await vi.waitFor(() => expect(skills(offer(2))).toContain('Kotlin'));
    expect(skills(offer(1))).not.toContain('Kotlin');
    expect(ctx.extractPosting).toHaveBeenCalledTimes(2);
  });

  it('“CV descargado” shows on the analysis it belongs to', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await ctx.click('Generar CV');
    await field('Titular');
    await ctx.click('Descargar PDF');
    await screen.findByText(/CV descargado/);
    await analyse(ctx, offer(2));
    expect(screen.queryByText(/CV descargado/)).toBeNull();
    await ctx.user.click(await tab(offer(1)));
    await screen.findByText(/CV descargado/);
  });

  it('Fill attaches the CV of the selected analysis', async () => {
    const ctx = setup();
    await analyse(ctx, offer(1));
    await ctx.click('Generar CV');
    await analyse(ctx, offer(2));
    await ctx.click('Generar CV');
    await field('Titular');
    await ctx.click('Leer formulario');
    await ctx.click(/^Rellenar \d+ campos?$/);
    expect(ctx.fill.mock.calls[0]![1]).toMatchObject({ key: 'id:resume', name: 'CV_Mati_Co2.pdf' });
  });
});

describe('Rellenar el formulario', () => {
  const row = (label: string) => screen.findByRole('group', { name: label });

  it('propone valores, deja elegir qué rellenar y nunca adjunta un CV que no existe', async () => {
    const { user, click, fill } = setup();
    await click('Analizar oferta');
    await click('Leer formulario');
    expect((within(await row('First Name')).getByRole('textbox') as HTMLInputElement).value).toBe('Mati');
    expect((within(await row('First Name')).getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
    // Ya tenía un valor en la página: no se pisa salvo que lo marques
    expect((within(await row('Email')).getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
    expect(within(await row('Resume/CV')).getByText(/Genera el CV para adjuntarlo/)).not.toBeNull();
    expect(within(await row('Do you need a visa?')).getByText(/Elígela tú en la página/)).not.toBeNull();
    expect(screen.getByRole('list', { name: 'Rellénalos tú en el formulario' }).textContent).toContain('Cover Letter');
    // Ashby guarda cada respuesta al cambiarla: el usuario lo sabe antes de rellenar
    expect(screen.getByText(/guardan cada respuesta en cuanto cambia/)).not.toBeNull();

    await user.type(within(await row('Why us?')).getByRole('textbox'), 'Porque sí');
    expect((within(await row('Why us?')).getByRole('checkbox', { name: 'Rellenar Why us?' }) as HTMLInputElement).checked).toBe(true);
    await click('Rellenar 2 campos');
    expect(fill).toHaveBeenCalledWith(
      [{ key: 'id:first_name', value: 'Mati' }, { key: 'id:q1', value: 'Porque sí' }],
      null,
    );
    await screen.findByText(/Revisa el formulario y envíalo tú/);
  });

  it('sin analizar la oferta (sin LLM) rellena con el perfil guardado; el CV lo adjuntas tú', async () => {
    const { click, fill, extractPosting } = setup();
    await click('Leer formulario');
    expect((within(await row('First Name')).getByRole('textbox') as HTMLInputElement).value).toBe('Mati');
    expect(within(await row('Resume/CV')).getByText(/Genera el CV para adjuntarlo/)).not.toBeNull();
    await click('Rellenar 1 campo');
    expect(fill).toHaveBeenCalledWith([{ key: 'id:first_name', value: 'Mati' }], null);
    expect(extractPosting).not.toHaveBeenCalled();
  });

  it('adjunta el CV editado e informa de lo que la página no aceptó', async () => {
    const { user, click, fill } = setup({}, { profile: { ...profile, contact: { ...profile.contact, phone: '+34 600' } } });
    await click('Analizar oferta');
    await click('Generar CV');
    await user.type(await field('Titular'), ' X');
    await click('Leer formulario');
    expect((within(await row('Resume/CV')).getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
    await click('Rellenar 3 campos');
    const resume = fill.mock.calls[0]![1] as unknown as { cv: TailoredCV };
    expect(resume).toMatchObject({ key: 'id:resume', name: 'CV_Mati_Acme.pdf' });
    expect(within(await row('Phone')).getByText(/no aceptó el valor/)).not.toBeNull();
    expect(within(await row('First Name')).getByText('Rellenado')).not.toBeNull();
  });

  it('si la página no tiene formulario, lo dice', async () => {
    const { click, scan } = setup();
    scan.mockResolvedValue([]);
    await click('Analizar oferta');
    await click('Leer formulario');
    await screen.findByText(/No encuentro un formulario/);
    // Teamtailor y otros lo abren al pulsar «Apply»
    expect(screen.getByText(/pulsa el botón para solicitar/)).not.toBeNull();
  });
});

describe('Respuestas guardadas', () => {
  const row = (label: string) => screen.findByRole('group', { name: label });
  const answerBox = async (label: string) => within(await row(label)).getByRole('textbox') as HTMLInputElement;

  it('recuerda la respuesta de un desplegable que eliges tú y la propone en la siguiente oferta', async () => {
    const { user, click, data, fill } = setup();
    await click('Analizar oferta');
    await click('Leer formulario');
    await user.click(within(await row('First Name')).getByRole('checkbox', { name: 'Rellenar First Name' }));
    await user.type(await answerBox('Do you need a visa?'), 'No');
    await user.click(within(await row('Do you need a visa?')).getByRole('checkbox', { name: 'Recordar' }));
    await click('Guardar respuestas');
    await screen.findByText(/1 respuesta guardada/);
    expect(data.answers).toEqual([{ question: 'Do you need a visa?', answer: 'No', company: 'Acme' }]);
    expect(fill).not.toHaveBeenCalled();

    await click('Volver a leer el formulario');
    await vi.waitFor(async () => expect(within(await row('Do you need a visa?')).getByText('Elige en la página: No')).not.toBeNull());
  });

  it('rellena un select con la opción elegida y guarda la respuesta si se lo pides', async () => {
    const { user, click, data, fill } = setup();
    await click('Analizar oferta');
    await click('Leer formulario');
    await user.selectOptions(within(await row('How did you hear about us?')).getByRole('combobox'), 'Referral');
    await user.click(within(await row('How did you hear about us?')).getByRole('checkbox', { name: 'Recordar' }));
    await click('Rellenar 2 campos');
    expect(fill.mock.calls[0]![0]).toContainEqual({ key: 'id:src', value: 'Referral' });
    expect(data.answers).toEqual([{ question: 'How did you hear about us?', answer: 'Referral', company: 'Acme' }]);
  });

  it('marca casillas de una pregunta, las rellena y las recuerda', async () => {
    const { user, click, data, fill, scan } = setup();
    scan.mockResolvedValue([
      { key: 'name:langs', label: 'Language Skill(s)', kind: 'multi', required: true, currentValue: '', options: ['English', 'Spanish', 'French'] },
    ]);
    await click('Analizar oferta');
    await click('Leer formulario');
    const languages = within(await row('Language Skill(s)'));
    await user.click(languages.getByRole('checkbox', { name: 'French' }));
    await user.click(languages.getByRole('checkbox', { name: 'English' }));
    expect((languages.getByRole('checkbox', { name: 'Rellenar Language Skill(s)' }) as HTMLInputElement).checked).toBe(true);
    await user.click(languages.getByRole('checkbox', { name: 'Recordar' }));
    await click('Rellenar 1 campo');
    // En el orden de la página, no en el que se marcaron
    expect(fill.mock.calls[0]![0]).toEqual([{ key: 'name:langs', value: 'English\nFrench' }]);
    expect(data.answers).toEqual([{ question: 'Language Skill(s)', answer: 'English\nFrench', company: 'Acme' }]);

    await click('Volver a leer el formulario');
    await vi.waitFor(async () =>
      expect((within(await row('Language Skill(s)')).getByRole('checkbox', { name: 'French' }) as HTMLInputElement).checked).toBe(true),
    );
    await click('Ajustes');
    expect((await screen.findByRole('list', { name: 'Respuestas guardadas' })).textContent).toContain('English, French');
  });

  it('las aceptaciones legales van a la lista de lo que haces tú, sin casilla ni Recordar', async () => {
    const { click, scan } = setup();
    scan.mockResolvedValue([
      { key: 'id:ack', label: 'I acknowledge the Arbitration Agreement', kind: 'multi', required: true, currentValue: '', options: ['I acknowledge the Arbitration Agreement'] },
    ]);
    await click('Analizar oferta');
    await click('Leer formulario');
    const manual = await screen.findByRole('list', { name: 'Rellénalos tú en el formulario' });
    expect(manual.textContent).toContain('I acknowledge the Arbitration Agreement');
    expect(screen.queryByRole('group', { name: 'I acknowledge the Arbitration Agreement' })).toBeNull();
    expect(screen.getByText(/aceptaciones legales las marcas tú/)).not.toBeNull();
  });

  it('en Ajustes se ven y se borran', async () => {
    const { click, data } = setup({}, { profile, answers: [{ question: 'Do you need a visa?', answer: 'No' }] });
    await click('Ajustes');
    const list = await screen.findByRole('list', { name: 'Respuestas guardadas' });
    expect(list.textContent).toContain('Do you need a visa?');
    await click('Borrar respuesta: Do you need a visa?');
    await screen.findByText('No hay respuestas guardadas.');
    expect(data.answers).toEqual([]);
  });
});

describe('Modo debugger', () => {
  const row = (label: string) => screen.findByRole('group', { name: label });

  it('en la versión normal no aparece', async () => {
    const { click } = setup();
    await click('Ajustes');
    await screen.findByText('Respuestas guardadas');
    expect(screen.queryByText(/Modo debugger/)).toBeNull();
  });

  it('viene apagado y explica por qué pide el permiso; apagado, los desplegables siguen a mano', async () => {
    const { click, choose } = setup({}, undefined, {}, { debuggerBuild: true });
    await click('Ajustes');
    const toggle = (await screen.findByRole('checkbox', { name: /Modo debugger/ })) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.getByText(/solo responden a clics reales/)).not.toBeNull();
    await click('Volver');
    await click('Analizar oferta');
    await click('Leer formulario');
    expect(within(await row('Do you need a visa?')).getByText(/Elígela tú en la página/)).not.toBeNull();
    expect(within(await row('Do you need a visa?')).queryByRole('checkbox', { name: /^Rellenar/ })).toBeNull();
    expect(choose).not.toHaveBeenCalled();
  });

  it('activado, elige los desplegables aprobados con el modo debugger', async () => {
    const { user, click, choose, data } = setup({}, undefined, {}, { debuggerBuild: true });
    await click('Ajustes');
    await user.click(await screen.findByRole('checkbox', { name: /Modo debugger/ }));
    await vi.waitFor(() => expect(data.debuggerMode).toBe(true));
    await click('Volver');
    await click('Analizar oferta');
    await click('Leer formulario');
    await user.type(within(await row('Do you need a visa?')).getByRole('textbox'), 'No');
    expect(within(await row('Do you need a visa?')).getByText(/modo debugger/)).not.toBeNull();
    await click('Rellenar 2 campos');
    expect(choose).toHaveBeenCalledWith([{ key: 'id:q2', value: 'No' }]);
    expect(within(await row('Do you need a visa?')).getByText('Rellenado')).not.toBeNull();
  });
});

describe('Redactar respuestas', () => {
  const row = (label: string) => screen.findByRole('group', { name: label });
  const box = async (label: string) => within(await row(label)).getByRole('textbox') as HTMLTextAreaElement;
  const checkbox = async (label: string, name: string) => within(await row(label)).getByRole('checkbox', { name }) as HTMLInputElement;
  const draftButton = () => screen.findByRole('button', { name: 'Redactar respuestas' }) as Promise<HTMLButtonElement>;
  const deferred = <T,>() => {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
    return { promise, resolve, reject };
  };
  const OPEN: FormField[] = [
    { key: 'id:why', label: 'Why us?', kind: 'textarea', required: true, currentValue: '' },
    { key: 'id:proud', label: 'What are you proud of?', kind: 'textarea', required: false, currentValue: '' },
    { key: 'id:sign', label: 'Signature', kind: 'textarea', required: true, currentValue: '' },
  ];
  const ready = async (s: ReturnType<typeof setup>, form: FormField[] = OPEN) => {
    s.scan.mockResolvedValue(form);
    await s.click('Analizar oferta');
    await s.click('Leer formulario');
  };

  it('sin analizar la oferta está desactivado y dice por qué', async () => {
    const { click } = setup();
    await click('Leer formulario');
    expect((await draftButton()).disabled).toBe(true);
    expect(screen.getByText('Analiza la oferta para redactar respuestas.')).not.toBeNull();
  });

  it('sin preguntas abiertas está desactivado y dice por qué', async () => {
    const s = setup();
    await ready(s, [FORM[0]!]);
    expect((await draftButton()).disabled).toBe(true);
    expect(screen.getByText('No hay preguntas abiertas que redactar.')).not.toBeNull();
  });

  it('redacta las preguntas abiertas en una llamada; nunca la firma; el borrador empieza sin marcar ni Recordar', async () => {
    const s = setup();
    await ready(s);
    await s.click('Redactar respuestas');
    await vi.waitFor(async () => expect((await box('Why us?')).value).toBe('I built booking flows in ReactJS and TypeScript.'));
    expect(s.draftAnswers).toHaveBeenCalledTimes(1);
    expect(s.draftAnswers.mock.calls[0]![0].questions.map((q) => q.key)).toEqual(['id:why', 'id:proud']);
    expect((await checkbox('Why us?', 'Rellenar Why us?')).checked).toBe(false);
    expect((await checkbox('Why us?', 'Recordar')).checked).toBe(false);
    expect(within(await row('Why us?')).getByText(/^Borrador: revísalo antes de rellenar/)).not.toBeNull();
    // La firma es una aceptación: ni se redacta ni se rellena
    expect(screen.getByRole('list', { name: 'Rellénalos tú en el formulario' }).textContent).toContain('Signature');
    expect(screen.getByRole('button', { name: 'Guardar respuestas' })).not.toBeNull();
  });

  it('si el perfil no da para responder, o el LLM se salta una, la fila lo dice', async () => {
    const s = setup();
    s.draftAnswers.mockResolvedValue([{ key: 'id:why', answer: null }]);
    await ready(s);
    await s.click('Redactar respuestas');
    expect(within(await row('Why us?')).getByText(/^Tu perfil no tiene con qué responder esto/)).not.toBeNull();
    expect(within(await row('What are you proud of?')).getByText(/^No se redactó esta pregunta/)).not.toBeNull();
    expect((await box('Why us?')).value).toBe('');
  });

  it('descarta un borrador que inventa y muestra el otro', async () => {
    const s = setup();
    s.draftAnswers.mockResolvedValue([
      { key: 'id:why', answer: 'I shipped Kotlin modules for years.' },
      { key: 'id:proud', answer: 'I defined the MVVM-per-feature architecture for React Native apps.' },
    ]);
    await ready(s);
    await s.click('Redactar respuestas');
    expect(await within(await row('Why us?')).findByText('Descartado: mencionaba «Kotlin», que no está en tu perfil.')).not.toBeNull();
    expect((await box('Why us?')).value).toBe('');
    expect((await box('What are you proud of?')).value).toMatch(/MVVM-per-feature/);
  });

  it.each([
    [new LLMError('cli-failed', 'sin sesión'), 'La CLI falló: sin sesión'],
    [new LLMError('auth', '401'), 'Claude no acepta tu API key. Comprueba que sea correcta y siga activa.'],
  ])('si el LLM falla (%s) lo dice y deja las filas como estaban', async (error, message) => {
    const s = setup();
    const reply = deferred<DraftedAnswer[]>();
    s.draftAnswers.mockReturnValue(reply.promise);
    await ready(s);
    await s.click('Redactar respuestas');
    await s.user.type(await box('Why us?'), 'mine');
    reply.reject(error);
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect((await box('Why us?')).value).toBe('mine');
    expect((await box('What are you proud of?')).value).toBe('');
    expect((await draftButton()).disabled).toBe(false);
  });

  it('mientras redacta, Rellenar y Redactar están desactivados y lo que editas no se pisa', async () => {
    const s = setup();
    const reply = deferred<DraftedAnswer[]>();
    s.draftAnswers.mockReturnValue(reply.promise);
    await ready(s);
    await s.click('Redactar respuestas');
    await screen.findByText('Redactando respuestas. Puede tardar un minuto…');
    expect((await draftButton()).disabled).toBe(true);
    await s.user.type(await box('Why us?'), 'mine');
    expect((screen.getByRole('button', { name: /^Rellenar/ }) as HTMLButtonElement).disabled).toBe(true);
    reply.resolve([
      { key: 'id:why', answer: 'I built booking flows in ReactJS.' },
      { key: 'id:proud', answer: 'I set up CI/CD with GitHub Actions.' },
    ]);
    await vi.waitFor(async () => expect((await box('What are you proud of?')).value).toBe('I set up CI/CD with GitHub Actions.'));
    expect((await box('Why us?')).value).toBe('mine');
    expect((screen.getByRole('button', { name: /^Rellenar/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('volver a leer el formulario mientras redacta descarta el resultado', async () => {
    const s = setup();
    const reply = deferred<DraftedAnswer[]>();
    s.draftAnswers.mockReturnValue(reply.promise);
    await ready(s);
    await s.click('Redactar respuestas');
    await s.click('Volver a leer el formulario');
    await vi.waitFor(() => expect(screen.queryByText(/Redactando respuestas/)).toBeNull());
    expect((await draftButton()).disabled).toBe(false);
    await act(async () => {
      reply.resolve([{ key: 'id:why', answer: 'I built booking flows in ReactJS.' }]);
      await new Promise((r) => setTimeout(r, 20));
    });
    expect((await box('Why us?')).value).toBe('');
  });

  it('volver a analizar la oferta mientras redacta descarta el resultado', async () => {
    // Each analysis gets its own createdAt, which is what discards the draft.
    let t = Date.parse('2026-12-19T10:00:00Z');
    const s = setup({ now: () => new Date((t += 1000)) });
    const reply = deferred<DraftedAnswer[]>();
    s.draftAnswers.mockReturnValue(reply.promise);
    await ready(s);
    await s.click('Redactar respuestas');
    // The same offer again: its analysis keeps its id, with a new createdAt.
    await s.click('Analizar oferta');
    await vi.waitFor(() => expect(s.extractPosting).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(screen.queryByText(/Redactando respuestas/)).toBeNull());
    await act(async () => {
      reply.resolve([{ key: 'id:why', answer: 'I built booking flows in ReactJS.' }]);
      await new Promise((r) => setTimeout(r, 20));
    });
    expect((await box('Why us?')).value).toBe('');
  });

  it('un borrador recordado se guarda con la empresa de la oferta', async () => {
    const s = setup();
    await ready(s, [OPEN[0]!]);
    await s.click('Redactar respuestas');
    await vi.waitFor(async () => expect((await box('Why us?')).value).not.toBe(''));
    await s.user.click(await checkbox('Why us?', 'Rellenar Why us?'));
    await s.user.click(await checkbox('Why us?', 'Recordar'));
    await s.click('Rellenar 1 campo');
    expect(s.data.answers).toEqual([{ question: 'Why us?', answer: 'I built booking flows in ReactJS and TypeScript.', company: 'Acme' }]);
    expect(s.fill.mock.calls[0]![0]).toEqual([{ key: 'id:why', value: 'I built booking flows in ReactJS and TypeScript.' }]);
  });

  it('una respuesta guardada para otra empresa que la nombra avisa y empieza sin marcar', async () => {
    const s = setup({}, { profile, answers: [{ question: 'Why us?', answer: 'I love Globex products.', company: 'Globex' }] });
    await ready(s, [OPEN[0]!]);
    expect(
      within(await row('Why us?')).getByText('Esta respuesta se escribió para Globex y la nombra: revísala antes de rellenar.'),
    ).not.toBeNull();
    expect((await checkbox('Why us?', 'Rellenar Why us?')).checked).toBe(false);
    await s.user.clear(await box('Why us?'));
    await s.user.type(await box('Why us?'), 'I love Acme products.');
    expect(within(await row('Why us?')).queryByText(/se escribió para Globex/)).toBeNull();
  });

  it('avisa si tu edición pasa del maxlength del campo', async () => {
    const s = setup();
    await ready(s, [{ ...OPEN[0]!, maxLength: 10 }]);
    await s.user.type(await box('Why us?'), 'Twelve chars');
    expect(within(await row('Why us?')).getByText('Tiene 12 caracteres; el campo admite 10.')).not.toBeNull();
  });

  it('«Necesita atención» cuenta lo pendiente y lleva de uno a otro', async () => {
    const s = setup();
    await ready(s, [FORM[0]!, OPEN[0]!, OPEN[1]!]);
    await s.click('Redactar respuestas');
    await vi.waitFor(() => expect(screen.getByText('Necesita atención (2)')).not.toBeNull());
    const next = screen.getByRole('link', { name: 'Siguiente campo que necesita atención' });
    expect(next.getAttribute('href')).toBe('#fila-1');
    await s.user.click(next);
    expect((await row('Why us?')).getAttribute('aria-current')).toBe('true');
    expect(within(await row('Why us?')).getByText('Revisando este campo')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Siguiente campo que necesita atención' }).getAttribute('href')).toBe('#fila-2');
    expect(screen.getByRole('link', { name: 'Campo anterior que necesita atención' }).getAttribute('href')).toBe('#fila-2');
    // Revisar el borrador lo saca de la lista
    await s.user.click(await checkbox('Why us?', 'Rellenar Why us?'));
    expect(screen.getByText('Necesita atención (1)')).not.toBeNull();
  });
});
