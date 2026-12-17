import type { FillApplicationForm } from '../../application/fill-application-form';
import type { Analysis } from '../../application/tailor-cv-for-posting';
import type { FieldProposal, FillResult } from '../../domain/form/model';
import type { TailoredCV } from '../../domain/model';

export interface ApplyDeps {
  apply: Pick<FillApplicationForm, 'propose' | 'fill'>;
}

/** Lo que el formulario necesita del flujo del CV. */
export interface ApplyContext {
  analysis: Analysis;
  /** CV con los cambios de pantalla; null si aún no se ha generado. */
  cv: TailoredCV | null;
}

export interface Row {
  proposal: FieldProposal;
  value: string;
  selected: boolean;
}

export interface ApplyState {
  busy: 'reading' | 'filling' | null;
  error: string | null;
  rows: Row[] | null;
  results: Record<string, FillResult['status']> | null;
}

export const initialState: ApplyState = { busy: null, error: null, rows: null, results: null };

export const isEditable = (row: Row) => row.proposal.field.kind === 'text' || row.proposal.field.kind === 'textarea';
export const isResume = (row: Row) => row.proposal.source === 'resume';

/** Se marca solo si hay valor y no pisa nada de lo que ya hay en la página. */
export const toRow = (proposal: FieldProposal): Row => ({
  proposal,
  value: proposal.value,
  selected: proposal.source === 'resume' || (proposal.value !== '' && proposal.field.currentValue === ''),
});

export const RESULT_LABEL: Record<FillResult['status'], string> = {
  filled: 'Rellenado',
  'not-found': 'Ya no está en la página',
  rejected: 'La página no aceptó el valor: revísalo allí',
  unverified: 'Adjuntado: compruébalo en la página',
};
