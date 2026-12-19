import { SelectedLLM } from '../src/adapters/llm/selected-llm';
import type { LLMPort } from '../src/application/ports';
import { posting, profile } from './fixtures';

const fake = (name: string): LLMPort => ({
  extractPosting: async () => ({ ...posting, title: name }),
  tailorCV: vi.fn(),
  draftAnswers: async () => [{ key: name, answer: name }],
});
const page = { url: 'u', title: 't', text: 'x' };

describe('SelectedLLM', () => {
  it('usa el motor elegido en Ajustes en cada llamada', async () => {
    let engine: 'cli' | 'api' = 'cli';
    const llm = new SelectedLLM({ loadLlmEngine: async () => engine }, { cli: fake('cli'), api: fake('api') });
    expect((await llm.extractPosting(page)).title).toBe('cli');
    engine = 'api';
    expect((await llm.extractPosting(page)).title).toBe('api');
  });

  it('redacta respuestas con el motor elegido', async () => {
    const llm = new SelectedLLM({ loadLlmEngine: async () => 'api' }, { cli: fake('cli'), api: fake('api') });
    const input = { posting, profile, matches: [], questions: [] };
    expect(await llm.draftAnswers(input)).toEqual([{ key: 'api', answer: 'api' }]);
  });
});
