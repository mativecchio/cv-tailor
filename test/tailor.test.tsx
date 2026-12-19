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

import { ChromeSessionStore } from '../src/adapters/storage/chrome-session-store';
import type { SavedWork } from '../src/ui/tailor/model';
import { FillApplicationForm } from '../src/application/fill-application-form';
import type { FillEntry, FillResult, FormField } from '../src/domain/form/model';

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
  { debuggerBuild = false }: { debuggerBuild?: boolean } = {},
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
  const tailor = new TailorCvForPosting({
    page: { readCurrentPage: async () => ({ url: posting.url, title: 't', text: 'x' }) },
    llm: { extractPosting, tailorCV },
    pdf: tailorPdf,
    storage,
    downloads: { save },
    ...overrides,
  });
  const session = new ChromeSessionStore<SavedWork>('work', 1, {
    get: async (key) => (key in sessionData ? { [key]: sessionData[key] } : {}),
    set: async (items) => void Object.assign(sessionData, items),
    remove: async (key) => void delete sessionData[key],
  });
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
  const deps = { storage, parseProfileJson, tailor, session, apply, ...(debuggerBuild && { debuggerMode }) };
  render(<App deps={deps} />);
  const user = userEvent.setup();
  const click = async (name: string | RegExp) => user.click(await screen.findByRole('button', { name }));
  return { data, user, click, save, extractPosting, tailorCV, storage, deps, sessionData, scan, fill, choose };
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
    await vi.waitFor(async () => expect((await deps.session.load())?.draft?.form.headline).toBe('Senior Mobile Engineer X'));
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
    await vi.waitFor(async () => expect(await deps.session.load()).not.toBeNull());
    cleanup();
    render(<App deps={deps} />);
    await screen.findByRole('button', { name: 'Generar CV' });
  });

  it('si lo guardado no se puede leer, empieza de cero', async () => {
    const { deps } = setup();
    cleanup();
    render(<App deps={{ ...deps, session: { ...deps.session, load: () => Promise.reject(new Error('x')), save: async () => {}, clear: async () => {} } }} />);
    await screen.findByRole('button', { name: 'Analizar oferta' });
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
    expect(data.answers).toEqual([{ question: 'Do you need a visa?', answer: 'No' }]);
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
    expect(data.answers).toEqual([{ question: 'How did you hear about us?', answer: 'Referral' }]);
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
    expect(data.answers).toEqual([{ question: 'Language Skill(s)', answer: 'English\nFrench' }]);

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
