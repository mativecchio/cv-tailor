import { useState } from 'react';
import { describeError } from '../tailor/model';
import {
  type ApplyContext,
  type ApplyDeps,
  type ApplyState,
  canRemember,
  initialState,
  isCustom,
  isFillable,
  isLegal,
  isResume,
  type Row,
  toRow,
} from './model';

export function useApplyViewModel({ apply }: ApplyDeps, context: ApplyContext) {
  const [state, setState] = useState(initialState);
  const rows = state.rows ?? [];
  const canAttach = context.cv !== null && context.analysis !== null;
  const writable = (r: Row) => isFillable(r) || (isCustom(r) && state.customMode);
  const toFill = rows.filter((r) => r.selected && (writable(r) ? r.value.trim() !== '' : isResume(r) && canAttach));
  const toRemember = rows.filter((r) => r.remember && canRemember(r) && r.value.trim() !== '');

  const editRow = (key: string, change: (row: Row) => Row) =>
    setState((s) => ({ ...s, rows: s.rows?.map((r) => (r.proposal.field.key === key ? change(r) : r)) ?? null }));

  const run = async (busy: ApplyState['busy'], operation: () => Promise<Partial<ApplyState>>) => {
    setState((s) => ({ ...s, busy, error: null, savedCount: null }));
    const changes = await operation().catch((e: unknown) => ({ error: describeError(e).message }));
    setState((s) => ({ ...s, ...changes, busy: null }));
  };

  return {
    state,
    canAttach,
    toFill,
    toRemember,
    /** Adjuntos que no son el CV y aceptaciones legales: los hace el usuario en la página. */
    manual: rows.filter((r) => (r.proposal.field.kind === 'file' && !isResume(r)) || isLegal(r)),

    read: () =>
      run('reading', async () => {
        const [proposals, customMode] = await Promise.all([apply.propose(context.analysis?.profile), apply.canChooseCustom()]);
        return { rows: proposals.map(toRow), customMode, results: null };
      }),

    /** Guarda las respuestas marcadas y escribe en la página lo seleccionado. */
    async fill() {
      const { cv, analysis } = context;
      const resume = toFill.find(isResume);
      const entry = (r: Row) => ({ key: r.proposal.field.key, value: r.value.trim() });
      const entries = toFill.filter(isFillable).map(entry);
      const custom = toFill.filter(isCustom).map(entry);
      const answers = toRemember.map((r) => ({ question: r.proposal.field.label, answer: r.value.trim() }));
      await run('filling', async () => {
        if (answers.length > 0) await apply.remember(answers);
        if (entries.length === 0 && custom.length === 0 && !resume) return { savedCount: answers.length };
        const results = await apply.fill(
          entries,
          resume && cv && analysis ? { key: resume.proposal.field.key, cv, profile: analysis.profile, company: analysis.posting.company } : null,
          custom,
        );
        return { savedCount: answers.length, results: Object.fromEntries(results.map((r) => [r.key, r.status])) };
      });
    },

    edit: (key: string, value: string) =>
      editRow(key, (r) => ({ ...r, value, selected: writable(r) && value.trim() !== '' })),
    toggle: (key: string, selected: boolean) => editRow(key, (r) => ({ ...r, selected })),
    toggleRemember: (key: string, remember: boolean) => editRow(key, (r) => ({ ...r, remember })),
  };
}
