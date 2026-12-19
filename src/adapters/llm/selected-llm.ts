import type { LlmEngine, LlmEnginePort, LLMPort } from '../../application/ports';

/** LLMPort que usa el motor elegido en Ajustes. Lo lee en cada llamada: puede cambiar con el panel abierto. */
export class SelectedLLM implements LLMPort {
  constructor(
    private readonly engines: Pick<LlmEnginePort, 'loadLlmEngine'>,
    private readonly by: Record<LlmEngine, LLMPort>,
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
    return this.by[await this.engines.loadLlmEngine()];
  }
}
