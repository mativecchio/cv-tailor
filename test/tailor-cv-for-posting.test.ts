import { ProfileError } from '../src/application/ports';
import { type TailorPorts, TailorCvForPosting } from '../src/application/tailor-cv-for-posting';
import { cvLines } from '../src/adapters/pdf/cv-lines';
import type { MasterProfile, TailoredCV } from '../src/domain/model';
import { posting, profile } from './fixtures';

const draft: TailoredCV = {
  postingUrl: posting.url,
  language: 'en',
  headline: 'Senior React-Native Engineer',
  summary: '',
  skills: [],
  experiences: [
    {
      experienceId: 'initech',
      bullets: [
        { sourceId: 'initech-1', text: 'Built booking flows in React.js and TS' },
        { sourceId: 'initech-2', text: 'Set up CI/CD and Kotlin builds' },
      ],
    },
    { experienceId: 'globex', bullets: [{ sourceId: 'globex-1', text: 'Defined the architecture of React-Native apps' }] },
  ],
};

function setup(overrides: Partial<TailorPorts> = {}) {
  let stored: MasterProfile = profile;
  const ports = {
    page: { readCurrentPage: vi.fn(async () => ({ url: posting.url, title: 't', text: 'x' })) },
    llm: { extractPosting: vi.fn(async () => posting), tailorCV: vi.fn(async () => draft) },
    pdf: {
      render: vi.fn(async (cv: TailoredCV, p: MasterProfile) => {
        const text = cvLines(cv, p).map((l) => l.text).join('\n');
        return { pdf: new Blob([text]), text };
      }),
    },
    storage: { loadProfile: vi.fn(async () => stored), saveApplication: vi.fn(async () => {}) },
    downloads: { save: vi.fn() },
    now: () => new Date('2026-12-16T10:00:00Z'),
    ...overrides,
  };
  return { ports, tailor: new TailorCvForPosting(ports), setProfile: (p: MasterProfile) => void (stored = p) };
}

describe('analyze', () => {
  it('cruza la oferta con el perfil sin generar el CV', async () => {
    const { ports, tailor } = setup();
    const analysis = await tailor.analyze();
    expect(analysis.posting).toEqual(posting);
    expect(analysis.matches.find((m) => m.postingForm === 'Kotlin')?.inProfile).toBe(false);
    expect(ports.llm.tailorCV).not.toHaveBeenCalled();
  });

  it('sin perfil no llega a llamar al LLM', async () => {
    const { ports, tailor } = setup({
      storage: { loadProfile: () => Promise.reject(new ProfileError('missing', ['x'])), saveApplication: vi.fn() },
    });
    await expect(tailor.analyze()).rejects.toBeInstanceOf(ProfileError);
    expect(ports.llm.extractPosting).not.toHaveBeenCalled();
  });
});

describe('rematch', () => {
  it('usa el perfil actual sin volver a llamar al LLM', async () => {
    const { ports, tailor, setProfile } = setup();
    const analysis = await tailor.analyze();
    setProfile({ ...profile, extraSkills: [...profile.extraSkills, 'Kotlin'] });
    const updated = await tailor.rematch(analysis);
    expect(updated.matches.find((m) => m.postingForm === 'Kotlin')?.inProfile).toBe(true);
    expect(ports.llm.extractPosting).toHaveBeenCalledTimes(1);
  });
});

describe('generate', () => {
  it('pasa el borrador por el guard y pone las skills con la forma de la oferta', async () => {
    const { tailor } = setup();
    const { cv, rejected, score } = await tailor.generate(await tailor.analyze());
    expect(rejected).toMatchObject([{ bullet: { sourceId: 'initech-2' }, reason: 'unsupported-requirement', detail: 'Kotlin' }]);
    expect(JSON.stringify(cv)).not.toContain('Kotlin');
    expect(cv.skills.join()).toContain('React-Native');
    expect(score.must).toEqual({ covered: 4, total: 4 });
  });
});

describe('generate with languages', () => {
  it('lists a met language as the posting wrote it, and leaves out one below the level asked for', async () => {
    const asked = { ...posting, requirements: [{ term: 'Inglés B2', priority: 'must' as const }, { term: 'English C1', priority: 'must' as const }] };
    const { tailor } = setup({ llm: { extractPosting: async () => asked, tailorCV: async () => ({ ...draft, experiences: [] }) } });
    const { cv, score } = await tailor.generate(await tailor.analyze());
    expect(cv.skills).toEqual(['Inglés B2']);
    expect(score.items.map((i) => i.status.kind)).toEqual(['literal', 'missing']);
  });
});

describe('review', () => {
  it('puntúa el texto editado y avisa de lo que no respalda el perfil, sin quitarlo', async () => {
    const { tailor } = setup();
    const analysis = await tailor.analyze();
    const { cv } = await tailor.generate(analysis);
    const review = await tailor.review(analysis, { ...cv, headline: 'Kotlin Engineer' });
    expect(review.warnings).toMatchObject([{ field: 'headline', detail: 'Kotlin' }]);
    expect(review.score.items.find((i) => i.match.postingForm === 'Kotlin')?.status.kind).toBe('literal');
  });
});

describe('download', () => {
  it('descarga la versión editada y guarda esa misma en el historial', async () => {
    const save = vi.fn<(file: Blob, fileName: string) => void>();
    const { ports, tailor } = setup({ downloads: { save } });
    const analysis = await tailor.analyze();
    const edited = { ...(await tailor.generate(analysis)).cv, headline: 'Editado' };
    const { historySaved } = await tailor.download(analysis, edited);
    const [blob, name] = save.mock.calls[0]!;
    expect(name).toBe('CV_Mati_Acme.pdf');
    expect(await blob.text()).toContain('Editado');
    expect(ports.storage.saveApplication).toHaveBeenCalledWith({ posting, cv: edited, createdAt: '2026-12-16T10:00:00.000Z' });
    expect(historySaved).toBe(true);
  });

  it('si falla el historial, el PDF ya está descargado y lo indica', async () => {
    const { ports, tailor } = setup({
      storage: { loadProfile: async () => profile, saveApplication: () => Promise.reject(new Error('quota')) },
    });
    const analysis = await tailor.analyze();
    const { historySaved } = await tailor.download(analysis, (await tailor.generate(analysis)).cv);
    expect(ports.downloads.save).toHaveBeenCalledTimes(1);
    expect(historySaved).toBe(false);
  });
});
