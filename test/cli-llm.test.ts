import { CliLLM } from '../src/adapters/llm/cli-llm';
import { LLMError } from '../src/application/ports';
import { matchRequirements } from '../src/domain/requirement-matcher';
import { posting, profile } from './fixtures';

const page = { url: posting.url, title: 'Senior Mobile Engineer', text: 'We need React-Native. Kotlin is a plus.' };
const extracted = {
  title: 'Senior Mobile Engineer',
  company: 'Acme',
  seniority: null,
  language: 'en',
  remote: true,
  requirements: [{ term: 'React-Native', priority: 'must' }],
};

const setup = (reply: unknown | Error) => {
  const send = vi.fn(async (_message: unknown) => {
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return { llm: new CliLLM(send), send };
};
const failure = (promise: Promise<unknown>) => promise.then(() => null, (e: unknown) => e);

describe('CliLLM (Claude Code u otra CLI en este ordenador)', () => {
  it('pide al conector la respuesta con su JSON Schema y la convierte como la API', async () => {
    const { llm, send } = setup({ ok: true, json: extracted });
    const result = await llm.extractPosting(page);
    expect(result).toEqual({ ...extracted, seniority: undefined, url: page.url, rawText: page.text });
    expect(result).not.toHaveProperty('seniority');
    const message = send.mock.calls[0]![0] as { type: string; system: string; prompt: string; schema: { $schema: string; type: string; required: string[] } };
    // Claude Code valida el schema con draft-07: rechaza el 2020-12 que Zod genera por defecto
    expect(message.schema.$schema).toBe('http://json-schema.org/draft-07/schema#');
    expect(message.type).toBe('complete');
    expect(message.prompt).toContain('We need React-Native');
    expect(message.system).not.toBe('');
    expect(message.schema).toMatchObject({ type: 'object', required: expect.arrayContaining(['title', 'requirements']) });
  });

  it('genera el CV con el mismo recorte de bullets que la API', async () => {
    const bullets = Array.from({ length: 7 }, (_, i) => ({ sourceId: `b${i}`, text: `t${i}` }));
    const { llm } = setup({ ok: true, json: { headline: 'H', summary: 'S', experiences: [{ experienceId: 'e1', bullets }] } });
    const cv = await llm.tailorCV({ posting, profile, matches: matchRequirements(posting, profile) });
    expect(cv).toMatchObject({ headline: 'H', postingUrl: posting.url, skills: [] });
    expect(cv.experiences[0]!.bullets).toHaveLength(5);
  });

  it('una respuesta que no cumple el schema es invalid-output', async () => {
    const { llm } = setup({ ok: true, json: { title: 'x' } });
    expect(await failure(llm.extractPosting(page))).toMatchObject({ kind: 'invalid-output' });
  });

  it('sin el conector instalado lo dice (cli-missing)', async () => {
    const { llm } = setup(new Error('Specified native messaging host not found.'));
    const error = await failure(llm.extractPosting(page));
    expect(error).toBeInstanceOf(LLMError);
    expect(error).toMatchObject({ kind: 'cli-missing' });
  });

  it('si la CLI no está o falla, pasa el motivo (cli-failed)', async () => {
    expect(await failure(setup({ ok: false, error: { kind: 'not-found', message: 'No encuentro «claude»' } }).llm.extractPosting(page))).toMatchObject({
      kind: 'cli-missing',
      message: 'No encuentro «claude»',
    });
    expect(await failure(setup({ ok: false, error: { kind: 'failed', message: 'Not logged in' } }).llm.extractPosting(page))).toMatchObject({
      kind: 'cli-failed',
      message: 'Not logged in',
    });
    expect(await failure(setup('basura').llm.extractPosting(page))).toMatchObject({ kind: 'cli-failed' });
  });
});
