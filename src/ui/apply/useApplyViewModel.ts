import { useEffect, useState } from 'react';
import { describeError } from '../tailor/model';
import {
  type ApplyContext,
  type ApplyDeps,
  type ApplyState,
  canRemember,
  draftable,
  draftBlocker,
  failDrafting,
  finishDrafting,
  initialState,
  invalidateDrafting,
  isCustom,
  isFillable,
  isLegal,
  isRendered,
  isResume,
  markReviewed,
  needsAttention,
  type Row,
  startDrafting,
  stepAttention,
  toRow,
  toSavedAnswer,
  touch,
} from './model';

export function useApplyViewModel({ apply, drafts }: ApplyDeps, context: ApplyContext) {
  const [state, setState] = useState(initialState);
  const rows = state.rows ?? [];
  const company = context.analysis?.posting.company ?? null;
  const canAttach = context.cv !== null && context.analysis !== null;
  const writable = (r: Row) => isFillable(r) || (isCustom(r) && state.customMode);
  const toFill = rows.filter((r) => r.selected && (writable(r) ? r.value.trim() !== '' : isResume(r) && canAttach));
  const toRemember = rows.filter((r) => r.remember && canRemember(r) && r.value.trim() !== '');
  const attention = needsAttention(rows, state.results, canAttach);
  const order = rows.filter(isRendered).map((r) => r.proposal.field.key);

  // Un análisis nuevo descarta el borrador en curso: sería de otra oferta
  const analysedAt = context.analysis?.createdAt;
  useEffect(() => setState(invalidateDrafting), [analysedAt]);

  /** Cambio del usuario en una fila: si se está redactando, el borrador ya no la pisará. */
  const editRow = (key: string, change: (row: Row) => Row) =>
    setState((s) => touch({ ...s, rows: s.rows?.map((r) => (r.proposal.field.key === key ? change(r) : r)) ?? null }, key));

  const run = async (busy: ApplyState['busy'], operation: () => Promise<Partial<ApplyState>>) => {
    setState((s) => ({ ...s, busy, error: null, savedCount: null }));
    const changes = await operation().catch((e: unknown) => ({ error: describeError(e).message }));
    setState((s) => ({ ...s, ...changes, busy: null }));
  };

  const target = (dir: 1 | -1) => stepAttention(attention, order, state.focusKey, dir);

  return {
    state,
    canAttach,
    toFill,
    toRemember,
    company,
    attention,
    /** Fila a la que llevan «Anterior» y «Siguiente». */
    previousKey: target(-1),
    nextKey: target(1),
    drafting: state.drafting !== null,
    draftBlocker: draftBlocker(rows, context.analysis !== null),
    /** Adjuntos que no son el CV y aceptaciones legales: los hace el usuario en la página. */
    manual: rows.filter((r) => (r.proposal.field.kind === 'file' && !isResume(r)) || isLegal(r)),

    read: () => {
      // Lo que se esté redactando es del formulario anterior
      setState((s) => ({ ...invalidateDrafting(s), focusKey: null }));
      return run('reading', async () => {
        const [proposals, customMode] = await Promise.all([apply.propose(context.analysis?.profile), apply.canChooseCustom()]);
        return { rows: proposals.map((p) => toRow(p, company)), customMode, results: null };
      });
    },

    /** Redacta las preguntas abiertas en una sola llamada; los borradores entran sin marcar. */
    async draft() {
      const { analysis } = context;
      const questions = draftable(rows).map((r) => r.proposal);
      if (!analysis || questions.length === 0 || state.drafting) return;
      const { generation } = state;
      setState((s) => (s.generation === generation ? startDrafting(s) : s));
      try {
        const outcomes = await drafts.draft(analysis, questions);
        setState((s) => finishDrafting(s, generation, outcomes));
      } catch (e) {
        setState((s) => failDrafting(s, generation, describeError(e).message));
      }
    },

    /** Guarda las respuestas marcadas y escribe en la página lo seleccionado. */
    async fill() {
      const { cv, analysis } = context;
      if (state.drafting) return;
      const resume = toFill.find(isResume);
      const entry = (r: Row) => ({ key: r.proposal.field.key, value: r.value.trim() });
      const entries = toFill.filter(isFillable).map(entry);
      const custom = toFill.filter(isCustom).map(entry);
      const answers = toRemember.map((r) => toSavedAnswer(r, company));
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
      editRow(key, (r) => markReviewed({ ...r, value, selected: writable(r) && value.trim() !== '', note: undefined })),
    toggle: (key: string, selected: boolean) => editRow(key, (r) => (selected ? markReviewed({ ...r, selected }) : { ...r, selected })),
    toggleRemember: (key: string, remember: boolean) => editRow(key, (r) => ({ ...r, remember })),
    /** Fila actual de «Necesita atención»; el navegador la desplaza con el enlace. */
    focus: (key: string) => setState((s) => ({ ...s, focusKey: key })),
  };
}
