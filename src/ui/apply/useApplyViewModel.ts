import { useState } from 'react';
import { describeError } from '../tailor/model';
import { type ApplyContext, type ApplyDeps, type ApplyState, initialState, isEditable, isResume, type Row, toRow } from './model';

export function useApplyViewModel({ apply }: ApplyDeps, context: ApplyContext) {
  const [state, setState] = useState(initialState);
  const rows = state.rows ?? [];
  const canAttach = context.cv !== null;
  const toFill = rows.filter((r) => r.selected && (isEditable(r) ? r.value.trim() !== '' : isResume(r) && canAttach));

  const editRow = (key: string, change: (row: Row) => Row) =>
    setState((s) => ({ ...s, rows: s.rows?.map((r) => (r.proposal.field.key === key ? change(r) : r)) ?? null }));

  const run = async (busy: ApplyState['busy'], operation: () => Promise<Partial<ApplyState>>) => {
    setState((s) => ({ ...s, busy, error: null }));
    const changes = await operation().catch((e: unknown) => ({ error: describeError(e).message }));
    setState((s) => ({ ...s, ...changes, busy: null }));
  };

  return {
    state,
    canAttach,
    toFill,
    /** Lo que el usuario tiene que contestar en la página: desplegables y adjuntos que no son el CV. */
    manual: rows.filter((r) => !isEditable(r) && !isResume(r)),

    read: () =>
      run('reading', async () => ({ rows: (await apply.propose(context.analysis.profile)).map(toRow), results: null })),

    async fill() {
      const { cv, analysis } = context;
      const resume = toFill.find(isResume);
      const entries = toFill.filter(isEditable).map((r) => ({ key: r.proposal.field.key, value: r.value }));
      await run('filling', async () => {
        const results = await apply.fill(
          entries,
          resume && cv
            ? { key: resume.proposal.field.key, cv, profile: analysis.profile, company: analysis.posting.company }
            : null,
        );
        return { results: Object.fromEntries(results.map((r) => [r.key, r.status])) };
      });
    },

    edit: (key: string, value: string) => editRow(key, (r) => ({ ...r, value, selected: value.trim() !== '' })),
    toggle: (key: string, selected: boolean) => editRow(key, (r) => ({ ...r, selected })),
  };
}
