import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import { LLMError } from '../../application/ports';
import { StructuredLLM, type StructuredRequest } from './structured-llm';

/**
 * LLMPort sobre la API de Claude. El cliente se inyecta: quien lo crea decide
 * dónde vive la API key (local o proxy).
 */
export class ClaudeLLMAdapter extends StructuredLLM {
  constructor(
    private readonly client: Anthropic,
    private readonly model = 'claude-opus-5-5',
  ) {
    super();
  }

  protected async ask<S extends z.ZodType>({ system, prompt, schema, effort }: StructuredRequest<S>): Promise<z.infer<S>> {
    const response = await this.client.beta.messages
      .create({
        model: this.model,
        max_tokens: 16000,
        system,
        messages: [{ role: 'user', content: prompt }],
        output_config: { effort, format: betaZodOutputFormat(schema) },
        // Si el modelo rechaza la petición, la API la reintenta con otro modelo
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      })
      .catch((e: unknown) => {
        throw toLLMError(e);
      });

    if (response.stop_reason === 'refusal') throw new LLMError('refusal', 'El modelo rechazó la petición');
    if (response.stop_reason === 'max_tokens') throw new LLMError('truncated', 'La respuesta superó el límite de tokens');

    const text = response.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    try {
      return schema.parse(JSON.parse(text));
    } catch (cause) {
      throw new LLMError('invalid-output', 'La respuesta del modelo no cumple el schema', { cause });
    }
  }
}

function toLLMError(cause: unknown): unknown {
  if (!(cause instanceof Anthropic.APIError)) return cause;
  const wrap = (kind: LLMError['kind'], message: string) => new LLMError(kind, message, { cause });

  if (cause instanceof Anthropic.AuthenticationError || cause instanceof Anthropic.PermissionDeniedError)
    return wrap('auth', 'API key inválida o sin permisos');
  if (cause instanceof Anthropic.RateLimitError) return wrap('rate-limit', 'Límite de uso alcanzado');
  if (cause.status !== undefined && cause.status < 500) return wrap('bad-request', cause.message);
  return wrap('unavailable', 'No se pudo contactar con la API de Claude');
}
