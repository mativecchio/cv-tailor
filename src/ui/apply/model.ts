import type { DraftOpenAnswers } from '../../application/draft-open-answers';
import type { FillApplicationForm } from '../../application/fill-application-form';
import type { Analysis } from '../../application/tailor-cv-for-posting';
import type { InventionReason } from '../../domain/invention';
import { isConsent } from '../../domain/form/consent';
import { isDraftable } from '../../domain/form/draft-answers';
import type { DraftOutcome, FieldProposal, FillResult, SavedAnswer } from '../../domain/form/model';
import { writtenForOtherCompany } from '../../domain/form/propose-fill';
import type { TailoredCV } from '../../domain/model';

export interface ApplyDeps {
  apply: Pick<FillApplicationForm, 'propose' | 'fill' | 'remember' | 'canChooseCustom'>;
  drafts: Pick<DraftOpenAnswers, 'draft'>;
}

/** Lo que el formulario necesita del flujo del CV. */
export interface ApplyContext {
  /** null si no se ha analizado la oferta: se rellena con el perfil guardado y sin CV. */
  analysis: Analysis | null;
  /** CV con los cambios de pantalla; null si aún no se ha generado. */
  cv: TailoredCV | null;
}

export interface Row {
  proposal: FieldProposal;
  value: string;
  /** Escribirlo en la página. */
  selected: boolean;
  /** Guardar la respuesta para otras ofertas. */
  remember: boolean;
  /** Solo en borradores del LLM: si el usuario ya lo ha revisado (lo editó o lo marcó). */
  draft?: { reviewed: boolean };
  /** Qué pasó al redactar esta pregunta sin dejar un borrador. */
  note?: RowNote;
}

export type RowNote =
  | { kind: 'nothing' }
  | { kind: 'omitted' }
  | { kind: 'rejected'; reason: InventionReason | 'too-long'; detail: string };

export interface ApplyState {
  busy: 'reading' | 'filling' | null;
  error: string | null;
  rows: Row[] | null;
  results: Record<string, FillResult['status']> | null;
  savedCount: number | null;
  /** Modo debugger activo: los desplegables propios también se rellenan. */
  customMode: boolean;
  /** null si no se está redactando. `touched`: filas que el usuario cambió mientras tanto. */
  drafting: { generation: number; touched: string[] } | null;
  /** Sube al volver a leer el formulario o con un análisis nuevo: descarta el borrador en curso. */
  generation: number;
  /** Fila actual de «Necesita atención». */
  focusKey: string | null;
}

export const initialState: ApplyState = {
  busy: null,
  error: null,
  rows: null,
  results: null,
  savedCount: null,
  customMode: false,
  drafting: null,
  generation: 0,
  focusKey: null,
};

const kind = (row: Row) => row.proposal.field.kind;
/** Campos que la extensión escribe en la página. */
export const isFillable = (row: Row) => ['text', 'textarea', 'select', 'multi'].includes(kind(row)) && !isLegal(row);
/** Desplegables propios del ATS: la extensión no puede elegir, el usuario sí. */
export const isCustom = (row: Row) => kind(row) === 'custom' && !isLegal(row);
/** Aceptaciones legales: siempre las marca el usuario en la página. */
export const isLegal = (row: Row) => isConsent(row.proposal.field);
export const isResume = (row: Row) => row.proposal.source === 'resume';
/** Los datos del perfil no se guardan como respuestas: ya están en el perfil. */
export const canRemember = (row: Row) =>
  (isFillable(row) || isCustom(row)) && [null, 'saved', 'generated'].includes(row.proposal.source);
/** Lo que se muestra como fila (el resto va a «Rellénalos tú»). */
export const isRendered = (row: Row) => isFillable(row) || isCustom(row) || isResume(row);

/**
 * Se marca solo si hay valor y no pisa nada de lo que ya hay en la página. Una respuesta guardada
 * que nombra la empresa para la que se escribió empieza sin marcar: nunca se rellena sin un clic.
 */
export const toRow = (proposal: FieldProposal, company: string | null): Row => ({
  proposal,
  value: proposal.value,
  selected:
    proposal.source === 'resume' ||
    (proposal.value !== '' &&
      proposal.field.currentValue === '' &&
      writtenForOtherCompany(proposal.savedFor, proposal.value, company) === null),
  remember: proposal.source === 'saved',
});

const keyOf = (row: Row) => row.proposal.field.key;

/** Preguntas abiertas que «Redactar respuestas» enviaría: vacías también en el panel. */
export const draftable = (rows: Row[]) => rows.filter((r) => isDraftable(r.proposal) && r.value.trim() === '');

/** Por qué no se puede redactar; null si se puede. */
export function draftBlocker(rows: Row[], hasAnalysis: boolean): string | null {
  if (!hasAnalysis) return 'Analiza la oferta para redactar respuestas.';
  if (draftable(rows).length === 0) return 'No hay preguntas abiertas que redactar.';
  return null;
}

/**
 * Mete los borradores en las filas. Nunca toca una fila que el usuario cambió mientras se
 * redactaba, ni una que ya tenga valor o un origen: solo rellena huecos.
 */
export function mergeDrafts(rows: Row[], outcomes: DraftOutcome[], touched: string[]): Row[] {
  const byKey = new Map(outcomes.map((o) => [o.key, o]));
  return rows.map((row) => {
    const outcome = byKey.get(keyOf(row));
    if (!outcome || touched.includes(keyOf(row)) || row.value !== '' || row.proposal.source !== null) return row;
    if (outcome.status === 'drafted') {
      const { answer } = outcome;
      return {
        ...row,
        proposal: { ...row.proposal, source: 'generated', value: answer },
        value: answer,
        selected: false,
        remember: false,
        draft: { reviewed: false },
        note: undefined,
      };
    }
    const note: RowNote =
      outcome.status === 'rejected' ? { kind: 'rejected', reason: outcome.reason, detail: outcome.detail } : { kind: outcome.status };
    return { ...row, note };
  });
}

export const startDrafting = (s: ApplyState): ApplyState => ({
  ...s,
  drafting: { generation: s.generation, touched: [] },
  error: null,
  savedCount: null,
});

const current = (s: ApplyState, generation: number) => s.drafting?.generation === generation && s.generation === generation;

/** Un resultado de antes de volver a leer o de otro análisis se descarta sin avisar. */
export const finishDrafting = (s: ApplyState, generation: number, outcomes: DraftOutcome[]): ApplyState =>
  current(s, generation) ? { ...s, rows: s.rows && mergeDrafts(s.rows, outcomes, s.drafting!.touched), drafting: null } : s;

export const failDrafting = (s: ApplyState, generation: number, message: string): ApplyState =>
  current(s, generation) ? { ...s, drafting: null, error: message } : s;

export const invalidateDrafting = (s: ApplyState): ApplyState => ({ ...s, generation: s.generation + 1, drafting: null });

/** Apunta que el usuario cambió la fila mientras se redactaba: el borrador no la pisará. */
export const touch = (s: ApplyState, key: string): ApplyState =>
  s.drafting && !s.drafting.touched.includes(key) ? { ...s, drafting: { ...s.drafting, touched: [...s.drafting.touched, key] } } : s;

export const markReviewed = (row: Row): Row => (row.draft && !row.draft.reviewed ? { ...row, draft: { reviewed: true } } : row);

/**
 * Filas que piden mirarlas antes de enviar, en orden: borradores sin revisar, obligatorios vacíos
 * (el CV, si no se puede adjuntar), preguntas que el LLM se saltó y campos que la página no aceptó.
 */
export function needsAttention(rows: Row[], results: ApplyState['results'], canAttach: boolean): string[] {
  return rows
    .filter(isRendered)
    .filter((row) => {
      const result = results?.[keyOf(row)];
      if (result === 'rejected' || result === 'not-found') return true;
      if (row.draft && !row.draft.reviewed) return true;
      if (row.note?.kind === 'omitted') return true;
      const done = result === 'filled' || result === 'unverified';
      const empty = isResume(row) ? !(row.selected && canAttach) : row.value.trim() === '';
      return row.proposal.field.required && row.proposal.field.currentValue === '' && empty && !done;
    })
    .map(keyOf);
}

/** Siguiente (o anterior) fila de `attention` desde `current`, dando la vuelta; `order` es el de las filas. */
export function stepAttention(attention: string[], order: string[], current: string | null, dir: 1 | -1): string | null {
  if (attention.length === 0) return null;
  const at = current === null ? -1 : attention.indexOf(current);
  if (at >= 0) return attention[(at + dir + attention.length) % attention.length]!;
  const from = current === null ? -1 : order.indexOf(current);
  if (from < 0) return dir === 1 ? attention[0]! : attention[attention.length - 1]!;
  const ahead = attention.filter((k) => (order.indexOf(k) - from) * dir > 0);
  if (ahead.length === 0) return dir === 1 ? attention[0]! : attention[attention.length - 1]!;
  return dir === 1 ? ahead[0]! : ahead[ahead.length - 1]!;
}

/**
 * Una respuesta guardada sin cambios conserva la empresa para la que se escribió: como empieza con
 * Recordar marcado, se vuelve a guardar en cada relleno y si no perdería el dato del aviso.
 */
export function toSavedAnswer(row: Row, company: string | null): SavedAnswer {
  const { proposal } = row;
  const unchanged = proposal.source === 'saved' && row.value === proposal.value;
  const forCompany = unchanged ? proposal.savedFor : (company ?? undefined);
  return { question: proposal.field.label, answer: row.value.trim(), ...(forCompany && { company: forCompany }) };
}

/** Id de la fila en el panel: las claves de campo llevan `[]`, `:` y espacios. */
export const rowId = (index: number) => `fila-${index}`;

/** Nota de la fila sobre el borrador; null si no hay nada que decir. */
export function noteText(row: Row): string | null {
  if (row.draft && !row.draft.reviewed) return 'Borrador: revísalo antes de rellenar. Empieza sin marcar.';
  const { note } = row;
  if (!note) return null;
  if (note.kind === 'omitted') return 'No se redactó esta pregunta: vuelve a pulsar «Redactar respuestas» o escríbela tú.';
  if (note.kind === 'nothing') return 'Tu perfil no tiene con qué responder esto; escríbelo tú.';
  if (note.reason === 'too-long') return `Descartado: no cabía en los ${note.detail} caracteres que admite el campo.`;
  return `Descartado: mencionaba «${note.detail}», que no está en tu perfil.`;
}

export function lengthWarning(row: Row): string | null {
  const max = row.proposal.field.maxLength;
  const n = row.value.length;
  return max !== undefined && n > max ? `Tiene ${n} caracteres; el campo admite ${max}.` : null;
}

/** Aviso si el texto actual nombra la empresa para la que se escribió la respuesta guardada. */
export function companyWarning(row: Row, company: string | null): string | null {
  const other = writtenForOtherCompany(row.proposal.savedFor, row.value, company);
  return other && `Esta respuesta se escribió para ${other} y la nombra: revísala antes de rellenar.`;
}

export const RESULT_LABEL: Record<FillResult['status'], string> = {
  filled: 'Rellenado',
  'not-found': 'Ya no está en la página',
  rejected: 'La página no aceptó el valor: revísalo allí',
  unverified: 'Adjuntado: compruébalo en la página',
};
