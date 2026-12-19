import Anthropic from '@anthropic-ai/sdk';
import { ClaudeLLMAdapter } from '../src/adapters/llm/claude-llm-adapter';
import { LLMError } from '../src/application/ports';
import { matchRequirements } from '../src/domain/requirement-matcher';
import { posting, profile } from './fixtures';

const page = { url: posting.url, title: 'Senior Mobile Engineer', text: 'We need React-Native. Kotlin is a plus.' };

/** SDK real con la red simulada: así se comprueba la petición que sale de verdad. */
function setup(reply: { output?: unknown; text?: string; stop_reason?: string; status?: number }) {
  const bodies: any[] = [];
  const client = new Anthropic({
    apiKey: 'test-key',
    maxRetries: 0,
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      const status = reply.status ?? 200;
      const body =
        status === 200
          ? {
              id: 'msg_1',
              type: 'message',
              role: 'assistant',
              model: 'claude-opus-5-5',
              content: [{ type: 'text', text: reply.text ?? JSON.stringify(reply.output) }],
              stop_reason: reply.stop_reason ?? 'end_turn',
              stop_sequence: null,
              usage: { input_tokens: 1, output_tokens: 1 },
            }
          : { type: 'error', error: { type: 'api_error', message: 'boom' } };
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    },
  });
  return { adapter: new ClaudeLLMAdapter(client), bodies };
}

const extracted = {
  title: 'Senior Mobile Engineer',
  company: 'Acme',
  seniority: null,
  language: 'en',
  remote: true,
  requirements: [
    { term: 'React-Native', priority: 'must' },
    { term: 'Kotlin', priority: 'nice' },
  ],
};

const tailored = {
  headline: 'Senior Mobile Engineer',
  summary: 'I aim for simple code.',
  experiences: [{ experienceId: 'globex', bullets: [{ sourceId: 'globex-1', text: 'Defined React-Native architecture' }] }],
};

const tailorInput = { posting, profile, matches: matchRequirements(posting, profile) };

describe('ClaudeLLMAdapter.extractPosting', () => {
  it('devuelve un JobPosting; url y rawText salen de la página, no del LLM', async () => {
    const { adapter } = setup({ output: extracted });
    expect(await adapter.extractPosting(page)).toEqual({
      url: page.url,
      rawText: page.text,
      title: 'Senior Mobile Engineer',
      company: 'Acme',
      language: 'en',
      remote: true,
      requirements: extracted.requirements,
    });
  });

  it('pide JSON con schema y manda el texto de la página', async () => {
    const { adapter, bodies } = setup({ output: extracted });
    await adapter.extractPosting(page);
    expect(bodies[0].output_config.format.type).toBe('json_schema');
    expect(JSON.stringify(bodies[0].messages)).toContain(page.text);
  });
});

describe('ClaudeLLMAdapter.tailorCV', () => {
  it('devuelve un TailoredCV con la url de la oferta', async () => {
    const { adapter } = setup({ output: tailored });
    expect(await adapter.tailorCV(tailorInput)).toEqual({ ...tailored, postingUrl: posting.url, language: 'en', skills: [] });
  });

  it('solo manda los requisitos con evidencia y omite los datos de contacto', async () => {
    const { adapter, bodies } = setup({ output: tailored });
    await adapter.tailorCV(tailorInput);
    const sent = JSON.stringify(bodies[0]);
    expect(sent).toContain('React-Native');
    expect(sent).toContain('globex-1');
    expect(sent).not.toContain('Kotlin');
    expect(sent).not.toContain(profile.contact.email);
  });

  it('recorta a 5 bullets por experiencia, conservando el orden', async () => {
    const bullets = Array.from({ length: 7 }, (_, i) => ({ sourceId: 'globex-1', text: `b${i}` }));
    const { adapter } = setup({ output: { ...tailored, experiences: [{ experienceId: 'globex', bullets }] } });
    const cv = await adapter.tailorCV(tailorInput);
    expect(cv.experiences[0]?.bullets.map((b) => b.text)).toEqual(['b0', 'b1', 'b2', 'b3', 'b4']);
  });
});

describe('ClaudeLLMAdapter.draftAnswers', () => {
  const draftInput = { ...tailorInput, questions: [{ key: 'id:why', question: 'Why Acme?' }] };

  it('pide las respuestas con esfuerzo medio y schema, y las devuelve por clave', async () => {
    const { adapter, bodies } = setup({ output: { answers: [{ id: 'q1', answer: 'Because.' }] } });
    expect(await adapter.draftAnswers(draftInput)).toEqual([{ key: 'id:why', answer: 'Because.' }]);
    expect(bodies[0].output_config.effort).toBe('medium');
    expect(bodies[0].output_config.format).toMatchObject({ type: 'json_schema' });
    expect(JSON.stringify(bodies[0].messages)).toContain('Why Acme?');
    expect(JSON.stringify(bodies[0])).not.toContain(profile.contact.email);
  });

  it('si el modelo rechaza la petición lanza refusal', async () => {
    const { adapter } = setup({ text: '', stop_reason: 'refusal' });
    await expect(adapter.draftAnswers(draftInput)).rejects.toMatchObject({ kind: 'refusal' });
  });
});

describe('ClaudeLLMAdapter: errores', () => {
  it.each([
    ['no es JSON', { text: 'Sure! Here it is' }, 'invalid-output'],
    ['no cumple el schema', { output: { ...extracted, requirements: [{ term: 'TS', priority: 'maybe' }] } }, 'invalid-output'],
    ['respuesta cortada', { text: '{"title": "Sen', stop_reason: 'max_tokens' }, 'truncated'],
    ['rechazo del modelo', { text: '', stop_reason: 'refusal' }, 'refusal'],
    ['API key inválida', { status: 401 }, 'auth'],
    ['límite de uso', { status: 429 }, 'rate-limit'],
    ['API caída', { status: 500 }, 'unavailable'],
    ['petición inválida', { status: 400 }, 'bad-request'],
  ])('%s → LLMError', async (_name, reply, kind) => {
    const { adapter } = setup(reply);
    const error = await adapter.extractPosting(page).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LLMError);
    expect(error).toMatchObject({ kind });
  });
});
