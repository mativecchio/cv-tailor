import Anthropic from '@anthropic-ai/sdk';
import { type ApiKeyPort, LLMError, type LLMPort } from '../../application/ports';
import { ClaudeLLMAdapter } from './claude-llm-adapter';

// dangerouslyAllowBrowser: la key es del propio usuario y no sale de su navegador (ver SPEC, "Decisiones tomadas").
const claudeWithKey = (apiKey: string): LLMPort =>
  new ClaudeLLMAdapter(new Anthropic({ apiKey, dangerouslyAllowBrowser: true }));

/** LLMPort que usa la API key guardada en Ajustes. La lee en cada llamada: puede cambiar con el panel abierto. */
export class StoredKeyLLM implements LLMPort {
  constructor(
    private readonly keys: Pick<ApiKeyPort, 'loadApiKey'>,
    private readonly create: (apiKey: string) => LLMPort = claudeWithKey,
  ) {}

  async extractPosting(page: Parameters<LLMPort['extractPosting']>[0]) {
    return (await this.llm()).extractPosting(page);
  }

  async tailorCV(input: Parameters<LLMPort['tailorCV']>[0]) {
    return (await this.llm()).tailorCV(input);
  }

  async draftAnswers(input: Parameters<LLMPort['draftAnswers']>[0]) {
    return (await this.llm()).draftAnswers(input);
  }

  private async llm(): Promise<LLMPort> {
    const key = await this.keys.loadApiKey();
    if (!key) throw new LLMError('missing-key', 'No hay API key guardada');
    return this.create(key);
  }
}
