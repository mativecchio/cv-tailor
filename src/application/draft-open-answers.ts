import { guardDraftedAnswers, isDraftable, toOpenQuestion } from '../domain/form/draft-answers';
import type { DraftOutcome, FieldProposal } from '../domain/form/model';
import { TechNormalizer } from '../domain/tech/normalizer';
import type { LLMPort } from './ports';
import type { Analysis } from './tailor-cv-for-posting';

/**
 * Drafts the open questions of the form read for an analysed posting, in one LLM call.
 * Every draft passes the anti-invention guard before it is returned; nothing is written to the page.
 */
export class DraftOpenAnswers {
  constructor(
    private readonly ports: { llm: Pick<LLMPort, 'draftAnswers'> },
    private readonly normalizer = new TechNormalizer(),
  ) {}

  /** One outcome per draftable question; `[]` without calling the LLM when there is none. */
  async draft({ posting, profile, matches }: Analysis, proposals: FieldProposal[]): Promise<DraftOutcome[]> {
    // Checked again here, not only in the panel: a consent or a filled field never reaches the LLM
    const questions = proposals.filter(isDraftable).map((p) => toOpenQuestion(p.field));
    if (questions.length === 0) return [];
    const drafted = await this.ports.llm.draftAnswers({ posting, profile, matches, questions });
    return guardDraftedAnswers(drafted, questions, profile, matches, this.normalizer);
  }
}
