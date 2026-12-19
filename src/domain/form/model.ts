import type { InventionReason } from '../invention';

/**
 * `select`: <select>, grupo de botones de opción o botones Sí/No, con sus opciones.
 * `multi`: casillas de una pregunta; el valor lleva una opción por línea (ver `splitChoices`).
 * `custom`: desplegable propio del ATS. La extensión no puede elegir en él sin el modo
 * debugger: Greenhouse, por ejemplo, ignora los eventos que no vienen del usuario.
 */
export type FieldKind = 'text' | 'textarea' | 'file' | 'select' | 'multi' | 'custom';

/** Opciones elegidas de un campo `multi`: una por línea. */
export const splitChoices = (value: string) => value.split('\n').map((v) => v.trim()).filter((v) => v !== '');
export const joinChoices = (choices: string[]) => choices.join('\n');

/** Un campo del formulario de candidatura, tal como se ve en la página. */
export interface FormField {
  /** `id:<id>`, `name:<name>` o `field:<data-field-path>` (Ashby, sin id ni name): con esto se vuelve a encontrar en la página. */
  key: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  currentValue: string;
  autocomplete?: string;
  inputType?: string;
  /** Texto de cada opción, solo en `select` y `multi`. */
  options?: string[];
  /** `maxlength` del campo de texto, si la página lo declara. */
  maxLength?: number;
}

/** Respuesta que el usuario quiere reutilizar cuando otra oferta haga la misma pregunta. */
export interface SavedAnswer {
  question: string;
  answer: string;
  /** Empresa para la que se escribió; falta en las respuestas guardadas antes de existir este campo. */
  company?: string;
}

export type ProfileFact = 'firstName' | 'lastName' | 'fullName' | 'email' | 'phone' | 'location' | 'linkedin' | 'github' | 'resume';

/** De dónde sale una propuesta: un dato del perfil, una respuesta guardada o un borrador del LLM. */
export type ProposalSource = ProfileFact | 'saved' | 'generated';

export interface FieldProposal {
  field: FormField;
  /** Vacío si no hay propuesta. Para `resume`, el archivo lo pone quien rellena. */
  value: string;
  /** De dónde sale el valor; null si lo tiene que rellenar el usuario. */
  source: ProposalSource | null;
  /** Solo en `saved`: empresa para la que se escribió la respuesta. */
  savedFor?: string;
}

/** Pregunta abierta que se puede redactar. */
export interface OpenQuestion {
  key: string;
  question: string;
  maxLength?: number;
}

/** Respuesta del LLM a una pregunta; null si el perfil no da para responderla. */
export interface DraftedAnswer {
  key: string;
  answer: string | null;
}

/**
 * Qué pasó con cada pregunta pedida: `nothing`, el perfil no da para responder;
 * `omitted`, el LLM no la respondió; `rejected`, el borrador no pasó el guard.
 */
export type DraftOutcome =
  | { key: string; status: 'drafted'; answer: string }
  | { key: string; status: 'nothing' }
  | { key: string; status: 'omitted' }
  | { key: string; status: 'rejected'; reason: InventionReason | 'too-long'; detail: string };

export interface FillEntry {
  key: string;
  value: string;
}

/**
 * `rejected`: la página no conservó el valor (p. ej. un campo con formato propio).
 * `unverified`: el adjunto se entregó, pero la página sustituyó el campo y no se puede comprobar.
 */
export interface FillResult {
  key: string;
  status: 'filled' | 'not-found' | 'rejected' | 'unverified';
}
