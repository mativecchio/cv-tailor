import type { DraftedAnswer, FillEntry, FillResult, FormField, OpenQuestion, SavedAnswer } from '../domain/form/model';
import type { JobPosting, MasterProfile, RequirementMatch, TailoredCV } from '../domain/model';

export type PageReadErrorKind =
  | 'no-access' // página restringida (chrome://) o sin permiso sobre la pestaña
  | 'empty'
  | 'tab-changed'; // the tab whose form was read was closed or navigated away

export class PageReadError extends Error {
  override readonly name = 'PageReadError';
  constructor(readonly kind: PageReadErrorKind, message: string, options?: ErrorOptions) {
    super(message, options);
  }
}

/** Lee la pestaña actual. Si falla, lanza PageReadError. */
export interface PageReaderPort {
  readCurrentPage(): Promise<{ url: string; title: string; text: string }>;
}

export type LLMErrorKind =
  | 'missing-key' // aún no hay API key guardada
  | 'auth' // API key inválida o sin permisos
  | 'rate-limit'
  | 'bad-request'
  | 'unavailable' // red o servidor
  | 'refusal' // el modelo se negó a responder
  | 'truncated' // la respuesta llegó al límite de tokens
  | 'invalid-output' // no es JSON o no cumple el schema
  | 'cli-missing' // falta el conector de la CLI o la propia CLI
  | 'cli-failed'; // la CLI respondió con un error (p. ej. sin sesión iniciada)

/** Único error que sale de un LLMPort: la UI no necesita conocer el SDK. */
export class LLMError extends Error {
  override readonly name = 'LLMError';
  constructor(readonly kind: LLMErrorKind, message: string, options?: ErrorOptions) {
    super(message, options);
  }
}

/** LLM (Claude API). Devuelve JSON validado contra schema; si falla, lanza LLMError. */
export interface LLMPort {
  extractPosting(page: { url: string; title: string; text: string }): Promise<JobPosting>;
  tailorCV(input: { posting: JobPosting; profile: MasterProfile; matches: RequirementMatch[] }): Promise<TailoredCV>;
  /** Una respuesta por pregunta respondida; las que el LLM no respondió no aparecen. */
  draftAnswers(input: {
    posting: JobPosting;
    profile: MasterProfile;
    matches: RequirementMatch[];
    questions: OpenQuestion[];
  }): Promise<DraftedAnswer[]>;
}

export interface PdfRendererPort {
  render(cv: TailoredCV, profile: MasterProfile): Promise<{ pdf: Blob; text: string }>;
}

/**
 * Work that survives closing the panel, not the browser: one entry per id, so a write to one
 * entry never touches another. Other windows' panels write the same entries.
 */
export interface KeyedSessionStorePort<T> {
  /** Entries of another format are left out. */
  loadAll(): Promise<Record<string, T>>;
  save(id: string, value: T): Promise<void>;
  remove(id: string): Promise<void>;
  /**
   * Reports what other panels change (`null` when they remove it). A change to an entry this
   * panel has a save in flight for is not reported until that save is confirmed, so a late
   * echo never rolls back what this panel wrote. Returns the unsubscribe.
   */
  watch(onChange: (id: string, value: T | null) => void): () => void;
}

/** The URL of the active tab of the panel's window, when the browser lets the extension see it. */
export interface ActiveTabPort {
  /** Returns the unsubscribe. */
  watch(onUrl: (url: string) => void): () => void;
}

/** Formulario de candidatura de la pestaña activa. Si no puede entrar, lanza PageReadError. */
export interface FormPort {
  scan(): Promise<FormField[]>;
  /** Escribe los valores y adjunta el archivo. Nunca envía el formulario. */
  fill(entries: FillEntry[], resume: { key: string; name: string; file: Blob } | null): Promise<FillResult[]>;
}

/** Respuestas a preguntas de formulario que el usuario quiere reutilizar. */
export interface AnswersPort {
  loadAnswers(): Promise<SavedAnswer[]>;
  /** Reemplaza la respuesta si ya hay una para la misma pregunta. */
  saveAnswers(answers: SavedAnswer[]): Promise<void>;
  deleteAnswer(question: string): Promise<void>;
}

/**
 * Elige opciones en desplegables propios del ATS con eventos reales. Solo existe en la
 * versión con permiso `debugger`, y solo se usa si el usuario activa el modo en Ajustes.
 */
export interface CustomFieldPort {
  choose(entries: FillEntry[]): Promise<FillResult[]>;
}

export interface DebuggerModePort {
  load(): Promise<boolean>;
  save(on: boolean): Promise<void>;
}

/** Entrega un archivo al usuario. */
export interface DownloadPort {
  save(file: Blob, fileName: string): void;
}

/** Quién responde: una CLI de este ordenador (Claude Code…) o la API de Claude con API key. */
export type LlmEngine = 'cli' | 'api';

export interface LlmEnginePort {
  loadLlmEngine(): Promise<LlmEngine>;
  saveLlmEngine(engine: LlmEngine): Promise<void>;
}

export interface ApiKeyPort {
  loadApiKey(): Promise<string | null>;
  saveApiKey(key: string): Promise<void>;
  deleteApiKey(): Promise<void>;
}

export class ProfileError extends Error {
  override readonly name = 'ProfileError';
  constructor(
    readonly kind: 'missing' | 'invalid',
    /** Un mensaje por problema, listo para mostrar. */
    readonly issues: string[],
    options?: ErrorOptions,
  ) {
    super(issues.join('\n'), options);
  }
}

export interface StoragePort {
  /** Lanza ProfileError si no hay perfil o no cumple el formato. */
  loadProfile(): Promise<MasterProfile>;
  saveProfile(profile: MasterProfile): Promise<void>;
  /** Guardar otra vez con la misma oferta y `createdAt` reemplaza la entrada. */
  saveApplication(entry: { posting: JobPosting; cv: TailoredCV; createdAt: string }): Promise<void>;
}
