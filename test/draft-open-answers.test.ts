import { DraftOpenAnswers } from '../src/application/draft-open-answers';
import { LLMError, type LLMPort } from '../src/application/ports';
import type { Analysis } from '../src/application/tailor-cv-for-posting';
import type { FieldProposal, FormField } from '../src/domain/form/model';
import { matchRequirements } from '../src/domain/requirement-matcher';
import { posting, profile } from './fixtures';

const analysis: Analysis = { posting, profile, matches: matchRequirements(posting, profile), createdAt: '2026-12-19T10:00:00.000Z' };
const proposal = (key: string, label: string, extra: Partial<FormField> = {}, rest: Partial<FieldProposal> = {}): FieldProposal => ({
  field: { key, label, kind: 'textarea', required: false, currentValue: '', ...extra },
  value: '',
  source: null,
  ...rest,
});

const setup = (reply: Awaited<ReturnType<LLMPort['draftAnswers']>> | Error) => {
  const draftAnswers = vi.fn(async (_input: Parameters<LLMPort['draftAnswers']>[0]) => {
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return { drafts: new DraftOpenAnswers({ llm: { draftAnswers } }), draftAnswers };
};

describe('DraftOpenAnswers', () => {
  it('sends only the draftable questions, with the analysis', async () => {
    const { drafts, draftAnswers } = setup([{ key: 'id:why', answer: 'I built booking flows in ReactJS.' }]);
    await drafts.draft(analysis, [
      proposal('id:why', 'Why Acme?', { maxLength: 400 }),
      proposal('id:sign', 'Signature'),
      proposal('id:visa', 'Visa notes', {}, { value: 'None', source: 'saved' }),
      proposal('id:site', 'Website', { kind: 'text' }),
      proposal('id:cover', 'Cover letter', { currentValue: 'Dear team' }),
    ]);
    expect(draftAnswers).toHaveBeenCalledTimes(1);
    expect(draftAnswers.mock.calls[0]![0]).toEqual({
      posting,
      profile,
      matches: analysis.matches,
      questions: [{ key: 'id:why', question: 'Why Acme?', maxLength: 400 }],
    });
  });

  it('does not call the LLM when nothing is draftable', async () => {
    const { drafts, draftAnswers } = setup([]);
    expect(await drafts.draft(analysis, [proposal('id:sign', 'Signature')])).toEqual([]);
    expect(draftAnswers).not.toHaveBeenCalled();
  });

  it('guards every draft and reports the questions the reply left out', async () => {
    const { drafts } = setup([
      { key: 'id:a', answer: 'I ship GraphQL APIs.' },
      { key: 'id:b', answer: null },
    ]);
    expect(await drafts.draft(analysis, [proposal('id:a', 'A?'), proposal('id:b', 'B?'), proposal('id:c', 'C?')])).toEqual([
      { key: 'id:a', status: 'rejected', reason: 'invented-tech', detail: 'GraphQL' },
      { key: 'id:b', status: 'nothing' },
      { key: 'id:c', status: 'omitted' },
    ]);
  });

  it('lets an LLMError through', async () => {
    const { drafts } = setup(new LLMError('cli-failed', 'Not logged in'));
    await expect(drafts.draft(analysis, [proposal('id:a', 'A?')])).rejects.toMatchObject({ kind: 'cli-failed' });
  });
});
