import type { z } from 'zod';
import type { LLMPort } from '../../application/ports';
import type { JobPosting, TailoredCV } from '../../domain/model';
import { EXTRACT_SYSTEM, extractPrompt, MAX_BULLETS_PER_EXPERIENCE, TAILOR_SYSTEM, tailorPrompt } from './prompts';
import { extractedPostingSchema, tailoredDraftSchema } from './schemas';

export type Effort = 'low' | 'medium' | 'high';

export interface StructuredRequest<S extends z.ZodType> {
  system: string;
  prompt: string;
  schema: S;
  effort: Effort;
}

/**
 * Lo común a cualquier motor: mismas instrucciones, mismo schema y misma conversión.
 * Cada motor solo decide cómo pedir un JSON que cumpla el schema (`ask`).
 */
export abstract class StructuredLLM implements LLMPort {
  /** Devuelve el JSON validado contra `schema`; si no, lanza LLMError. */
  protected abstract ask<S extends z.ZodType>(request: StructuredRequest<S>): Promise<z.infer<S>>;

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
}
