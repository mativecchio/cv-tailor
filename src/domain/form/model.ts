/**
 * `select`: <select> o grupo de botones de opción, con sus opciones.
 * `custom`: desplegable propio del ATS o checkbox. La extensión no puede elegir en él:
 * Greenhouse, por ejemplo, ignora los eventos que no vienen del usuario.
 */
export type FieldKind = 'text' | 'textarea' | 'file' | 'select' | 'custom';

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
  /** Texto de cada opción, solo en `select`. */
  options?: string[];
}

/** Respuesta que el usuario quiere reutilizar cuando otra oferta haga la misma pregunta. */
export interface SavedAnswer {
  question: string;
  answer: string;
}

export type ProfileFact = 'firstName' | 'lastName' | 'fullName' | 'email' | 'phone' | 'location' | 'linkedin' | 'github' | 'resume';

/** De dónde sale una propuesta: un dato del perfil o una respuesta guardada. */
export type ProposalSource = ProfileFact | 'saved';

export interface FieldProposal {
  field: FormField;
  /** Vacío si no hay propuesta. Para `resume`, el archivo lo pone quien rellena. */
  value: string;
  /** De dónde sale el valor; null si lo tiene que rellenar el usuario. */
  source: ProposalSource | null;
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
