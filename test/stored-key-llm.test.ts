import { StoredKeyLLM } from '../src/adapters/llm/stored-key-llm';
import type { LLMPort } from '../src/application/ports';
import { posting, profile } from './fixtures';

const page = { url: 'u', title: 't', text: 'x' };

describe('StoredKeyLLM', () => {
  it('usa la key guardada en cada llamada, también si cambia', async () => {
    let key = 'a';
    const create = vi.fn((): LLMPort => ({ extractPosting: async () => posting, tailorCV: vi.fn(), draftAnswers: vi.fn() }));
    const llm = new StoredKeyLLM({ loadApiKey: async () => key }, create);
    expect(await llm.extractPosting(page)).toEqual(posting);
    key = 'b';
    await llm.extractPosting(page);
    expect(create.mock.calls).toEqual([['a'], ['b']]);
  });

  it('sin key lanza missing-key', async () => {
    const llm = new StoredKeyLLM({ loadApiKey: async () => null }, vi.fn());
    await expect(llm.extractPosting(page)).rejects.toMatchObject({ name: 'LLMError', kind: 'missing-key' });
  });

  it('redacta respuestas con la key guardada', async () => {
    const draftAnswers = vi.fn(async () => [{ key: 'k', answer: 'a' }]);
    const create = vi.fn((): LLMPort => ({ extractPosting: vi.fn(), tailorCV: vi.fn(), draftAnswers }));
    const llm = new StoredKeyLLM({ loadApiKey: async () => 'a' }, create);
    const input = { posting, profile, matches: [], questions: [] };
    expect(await llm.draftAnswers(input)).toEqual([{ key: 'k', answer: 'a' }]);
    expect(draftAnswers).toHaveBeenCalledWith(input);
  });
});
