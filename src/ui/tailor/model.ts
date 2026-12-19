import {
  type ActiveTabPort,
  type KeyedSessionStorePort,
  LLMError,
  type LLMErrorKind,
  PageReadError,
  ProfileError,
} from '../../application/ports';
import type { Review, TailorCvForPosting } from '../../application/tailor-cv-for-posting';
import type { ScoredRequirement } from '../../domain/ats-scorer';
import type { Rejection } from '../../domain/cv/tailored-cv-guard';
import type { MasterProfile, Priority, RequirementMatch, TailoredCV } from '../../domain/model';
import { type AnalysesState, MAX_ANALYSES, noAnalyses, type SavedAnalysis } from './analyses';

export interface TailorDeps {
  tailor: Pick<TailorCvForPosting, 'readPage' | 'analyze' | 'rematch' | 'generate' | 'review' | 'download'>;
  analyses: KeyedSessionStorePort<SavedAnalysis>;
  activeTab: ActiveTabPort;
}

/** El CV como se edita: las skills son un texto y las experiencias siguen el orden del perfil. */
export interface CvForm {
  headline: string;
  summary: string;
  skills: string;
  experiences: TailoredCV['experiences'];
}

export interface Draft {
  base: TailoredCV;
  form: CvForm;
  rejected: Rejection[];
  review: Review;
  /** Formulario que se puntuó: si no es el actual, el score es antiguo. */
  reviewedForm: CvForm;
}

export type Busy = 'analyzing' | 'generating' | 'reviewing' | 'downloading';

export interface UserError {
  message: string;
  opensSettings: boolean;
}

export interface TailorState {
  /** Leyendo el trabajo guardado de la sesión anterior del panel. */
  restoring: boolean;
  /** One operation per panel; `id` is the analysis it lands on, null while the offer is unknown. */
  busy: { kind: Busy; id: string | null } | null;
  /** Errors that belong to no analysis: the page could not be read, the cap, a new offer that failed. */
  error: UserError | null;
  analyses: AnalysesState;
}

export const initialState: TailorState = { restoring: true, busy: null, error: null, analyses: noAnalyses };

export const CAP_MESSAGE: UserError = {
  message: `Tienes ${MAX_ANALYSES} análisis abiertos. Cierra uno para analizar otra oferta.`,
  opensSettings: false,
};

export const workingOn = (label: string) => `Trabajando en ${label}…`;

export const BUSY_LABEL: Record<Busy, string> = {
  analyzing: 'Leyendo la oferta…',
  generating: 'Escribiendo el CV. Puede tardar un minuto…',
  reviewing: 'Calculando el score…',
  downloading: 'Creando el PDF…',
};

export function toForm(cv: TailoredCV, profile: MasterProfile): CvForm {
  return {
    headline: cv.headline,
    summary: cv.summary,
    skills: cv.skills.join(', '),
    experiences: profile.experiences.map(({ id }) => ({
      experienceId: id,
      bullets: cv.experiences.filter((e) => e.experienceId === id).flatMap((e) => e.bullets),
    })),
  };
}

export function toCv(base: TailoredCV, form: CvForm): TailoredCV {
  return {
    ...base,
    headline: form.headline.trim(),
    summary: form.summary.trim(),
    skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean),
    experiences: form.experiences.map((e) => ({ ...e, bullets: e.bullets.filter((b) => b.text.trim()) })),
  };
}

export const requirementsByPriority = (matches: RequirementMatch[], priority: Priority) =>
  matches.filter((m) => m.priority === priority);

/** Dónde aparece el requisito en el perfil. */
export function evidence(match: RequirementMatch, profile: MasterProfile): string[] {
  const bullets = profile.experiences.flatMap((e) => e.bullets).filter((b) => match.sourceIds.includes(b.id));
  return [...bullets.map((b) => b.text), ...(match.sourceIds.includes('extra-skill') ? ['En las skills de tu perfil'] : [])];
}

/** Qué hacer con un requisito que el ATS no encontraría; null si ya aparece. */
export function scoreHint({ match, status }: ScoredRequirement): string | null {
  switch (status.kind) {
    case 'literal':
      return null;
    case 'variant':
      return `${match.postingForm}: aparece como ${status.foundAs} → usa ${status.suggestion}`;
    case 'missing-but-in-profile':
      return `${match.postingForm}: lo tienes en el perfil, pero no aparece en el CV`;
    case 'missing':
      return `${match.postingForm}: no está en tu perfil`;
  }
}

export function describeRejection(rejection: Rejection, profile: MasterProfile): { text: string; reason: string } {
  if ('field' in rejection) {
    const name = rejection.field === 'headline' ? 'el titular' : 'el resumen';
    return { text: rejection.text, reason: `En ${name}: «${rejection.detail}» no está en tu perfil.` };
  }
  const { bullet, reason, detail } = rejection;
  const explain = () => {
    switch (reason) {
      case 'unknown-source':
        return 'No corresponde a ningún bullet de tu perfil.';
      case 'wrong-experience':
        return `Es de otra experiencia: ${profile.experiences.find((e) => e.id === detail)?.company ?? detail}.`;
      case 'invented-tech':
      case 'unsupported-requirement':
        return `«${detail}» no está en el bullet original ni en tus skills.`;
    }
  };
  return { text: bullet.text, reason: explain() };
}

const LLM_MESSAGES: Record<Exclude<LLMErrorKind, 'bad-request' | 'cli-failed'>, string> = {
  'missing-key': 'Falta tu API key de Claude.',
  auth: 'Claude no acepta tu API key. Comprueba que sea correcta y siga activa.',
  'rate-limit': 'Has llegado al límite de uso de la API. Espera un poco y vuelve a intentarlo.',
  unavailable: 'No se pudo contactar con Claude. Comprueba la conexión y vuelve a intentarlo.',
  refusal: 'Claude no ha querido procesar esta oferta.',
  truncated: 'La respuesta de Claude llegó cortada. Vuelve a intentarlo.',
  'invalid-output': 'La respuesta de Claude no tenía el formato esperado. Vuelve a intentarlo.',
  'cli-missing': 'En la carpeta del proyecto ejecuta «npm run install-host» y vuelve a intentarlo.',
};

export function describeError(e: unknown): UserError {
  if (e instanceof ProfileError) return { message: e.issues.join(' '), opensSettings: true };
  if (e instanceof PageReadError)
    return {
      message:
        e.kind === 'no-access'
          ? 'No puedo leer esta pestaña. Ve a la oferta, pulsa el icono de CV Tailor y vuelve a analizar.'
          : e.kind === 'tab-changed'
            ? 'La pestaña del formulario leído se cerró o cambió de página. No he rellenado nada: vuelve a leer el formulario.'
            : 'La página no tiene texto legible. Si aún está cargando, espera y vuelve a analizar.',
      opensSettings: false,
    };
  if (e instanceof LLMError)
    return {
      message:
        e.kind === 'bad-request'
          ? `Claude rechazó la petición: ${e.message}`
          : e.kind === 'cli-failed'
            ? `La CLI falló: ${e.message}`
            : e.kind === 'cli-missing'
              ? `${e.message}. ${LLM_MESSAGES['cli-missing']}`
              : LLM_MESSAGES[e.kind],
      opensSettings: e.kind === 'missing-key' || e.kind === 'auth' || e.kind === 'cli-missing',
    };
  return { message: `Algo ha fallado: ${e instanceof Error ? e.message : String(e)}`, opensSettings: false };
}
