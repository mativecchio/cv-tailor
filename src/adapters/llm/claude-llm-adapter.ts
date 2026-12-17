import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import { LLMError, type LLMPort } from '../../application/ports';
import type { JobPosting, TailoredCV } from '../../domain/model';
import { EXTRACT_SYSTEM, extractPrompt, MAX_BULLETS_PER_EXPERIENCE, TAILOR_SYSTEM, tailorPrompt } from './prompts';
import { extractedPostingSchema, tailoredDraftSchema } from './schemas';

type Effort = 'low' | 'medium' | 'high';

interface Request<S extends z.ZodType> {
  system: string;
  prompt: string;
  schema: S;
  effort: Effort;
}

/**
 * LLMPort sobre la API de Claude. El cliente se inyecta: quien lo crea decide
 * dónde vive la API key (local o proxy).
 */
export class ClaudeLLMAdapter implements LLMPort {
  constructor(
    private readonly client: Anthropic,
    private readonly model = 'claude-opus-5-5',
  ) {}

  async extractPosting(page: Parameters<LLMPort['extractPosting']>[0]): Promise<JobPosting> {
    const { seniority, remote, ...rest } = await this.ask({
      system: EXTRACT_SYSTEM,
      prompt: extractPrompt(page),
      schema: extractedPostingSchema,
      effort: 'low',
    });
    return {
      ...rest,
      ...(seniority !== null && { seniority }),
      ...(remote !== null && { remote }),
      url: page.url,
      rawText: page.text,
    };
  }

  async tailorCV({ posting, profile, matches }: Parameters<LLMPort['tailorCV']>[0]): Promise<TailoredCV> {
    const draft = await this.ask({
      system: TAILOR_SYSTEM,
      prompt: tailorPrompt(posting, profile, matches),
      schema: tailoredDraftSchema,
      effort: 'medium',
    });
    return {
      ...draft,
      experiences: draft.experiences.map((e) => ({ ...e, bullets: e.bullets.slice(0, MAX_BULLETS_PER_EXPERIENCE) })),
      postingUrl: posting.url,
      language: posting.language,
      skills: [], // las calcula el caso de uso a partir de los matches
    };
  }

  private async ask<S extends z.ZodType>({ system, prompt, schema, effort }: Request<S>): Promise<z.infer<S>> {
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
