import { SelectedLLM } from '../src/adapters/llm/selected-llm';
import type { LLMPort } from '../src/application/ports';
import { posting } from './fixtures';

const fake = (name: string): LLMPort => ({
  extractPosting: async () => ({ ...posting, title: name }),
  tailorCV: vi.fn(),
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
});
