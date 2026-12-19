import type { FillApplicationForm } from '../../application/fill-application-form';
import type { Analysis } from '../../application/tailor-cv-for-posting';
import { isConsent } from '../../domain/form/consent';
import type { FieldProposal, FillResult } from '../../domain/form/model';
import type { TailoredCV } from '../../domain/model';

export interface ApplyDeps {
  apply: Pick<FillApplicationForm, 'propose' | 'fill' | 'remember' | 'canChooseCustom'>;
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
}

export interface ApplyState {
  busy: 'reading' | 'filling' | null;
  error: string | null;
  rows: Row[] | null;
  results: Record<string, FillResult['status']> | null;
  savedCount: number | null;
  /** Modo debugger activo: los desplegables propios también se rellenan. */
  customMode: boolean;
}

export const initialState: ApplyState = { busy: null, error: null, rows: null, results: null, savedCount: null, customMode: false };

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
  (isFillable(row) || isCustom(row)) && (row.proposal.source === null || row.proposal.source === 'saved');

/** Se marca solo si hay valor y no pisa nada de lo que ya hay en la página. */
export const toRow = (proposal: FieldProposal): Row => ({
  proposal,
  value: proposal.value,
  selected: proposal.source === 'resume' || (proposal.value !== '' && proposal.field.currentValue === ''),
  remember: proposal.source === 'saved',
});

export const RESULT_LABEL: Record<FillResult['status'], string> = {
  filled: 'Rellenado',
  'not-found': 'Ya no está en la página',
  rejected: 'La página no aceptó el valor: revísalo allí',
  unverified: 'Adjuntado: compruébalo en la página',
};
