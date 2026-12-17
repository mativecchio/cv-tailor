import { StoredKeyLLM } from '../src/adapters/llm/stored-key-llm';
import type { LLMPort } from '../src/application/ports';
import { posting } from './fixtures';

const page = { url: 'u', title: 't', text: 'x' };

describe('StoredKeyLLM', () => {
  it('usa la key guardada en cada llamada, también si cambia', async () => {
    let key = 'a';
    const create = vi.fn((): LLMPort => ({ extractPosting: async () => posting, tailorCV: vi.fn() }));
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
});
