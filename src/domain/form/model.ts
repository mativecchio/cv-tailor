/** `choice`: select, radio, checkbox o desplegable propio del ATS. Por ahora no se rellenan. */
export type FieldKind = 'text' | 'textarea' | 'file' | 'choice';

/** Un campo del formulario de candidatura, tal como se ve en la página. */
export interface FormField {
  /** `id:<id>` o `name:<name>`: con esto se vuelve a encontrar en la página. */
  key: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  currentValue: string;
  autocomplete?: string;
  inputType?: string;
}

export type ProfileFact = 'firstName' | 'lastName' | 'fullName' | 'email' | 'phone' | 'location' | 'linkedin' | 'github' | 'resume';

export interface FieldProposal {
  field: FormField;
  /** Vacío si no hay propuesta. Para `resume`, el archivo lo pone quien rellena. */
  value: string;
  /** De dónde sale el valor; null si lo tiene que rellenar el usuario. */
  source: ProfileFact | null;
}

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
