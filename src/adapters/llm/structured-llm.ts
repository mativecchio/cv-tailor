import type { z } from 'zod';
import { LLMError, type LLMPort } from '../../application/ports';
import type { DraftedAnswer } from '../../domain/form/model';
import type { JobPosting, TailoredCV } from '../../domain/model';
import { DRAFT_SYSTEM, draftPrompt, EXTRACT_SYSTEM, extractPrompt, MAX_BULLETS_PER_EXPERIENCE, TAILOR_SYSTEM, tailorPrompt } from './prompts';
import { draftedAnswersSchema, extractedPostingSchema, tailoredDraftSchema } from './schemas';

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

  /**
   * Las preguntas van como `q1…qn`: las claves de la página (`name:job_application[...]`) se copian mal.
   * Ignora ids desconocidos y repetidos (gana el primero); una respuesta en blanco es null.
   * Si no responde a ninguna pregunta pedida, lanza invalid-output.
   */
  async draftAnswers({ posting, profile, matches, questions }: Parameters<LLMPort['draftAnswers']>[0]): Promise<DraftedAnswer[]> {
    if (questions.length === 0) return [];
    const keys = new Map(questions.map((q, i) => [`q${i + 1}`, q.key]));
    const { answers } = await this.ask({
      system: DRAFT_SYSTEM,
      prompt: draftPrompt(
        posting,
        profile,
        matches,
        questions.map((q, i) => ({ id: `q${i + 1}`, question: q.question, ...(q.maxLength !== undefined && { maxLength: q.maxLength }) })),
      ),
      schema: draftedAnswersSchema,
      effort: 'medium',
    });
    const drafted = new Map<string, string | null>();
    for (const { id, answer } of answers) {
      const key = keys.get(id);
      if (key === undefined || drafted.has(key)) continue;
      drafted.set(key, answer?.trim() ? answer : null);
    }
    if (drafted.size === 0) throw new LLMError('invalid-output', 'La respuesta no contesta a ninguna pregunta');
    return questions.filter((q) => drafted.has(q.key)).map((q) => ({ key: q.key, answer: drafted.get(q.key)! }));
  }
}
