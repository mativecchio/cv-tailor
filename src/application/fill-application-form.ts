import { cvFileName } from '../domain/cv/cv-file-name';
import type { FieldProposal, FillEntry, FillResult, SavedAnswer } from '../domain/form/model';
import { isConsent } from '../domain/form/consent';
import { proposeFill, questionKey } from '../domain/form/propose-fill';
import type { MasterProfile, TailoredCV } from '../domain/model';
import type { AnswersPort, CustomFieldPort, DebuggerModePort, FormPort, PdfRendererPort, StoragePort } from './ports';

/** Fase 2: propone valores para el formulario de candidatura y escribe los que apruebe el usuario. Nunca lo envía. */
export class FillApplicationForm {
  /** Aceptaciones legales del último formulario leído: nunca se escriben ni se recuerdan, aunque la UI las mande. */
  private consent = { keys: new Set<string>(), questions: new Set<string>() };

  constructor(
    private readonly ports: {
      form: FormPort;
      pdf: PdfRendererPort;
      answers: Pick<AnswersPort, 'loadAnswers' | 'saveAnswers'>;
      /** Perfil guardado, para rellenar sin haber analizado la oferta. */
      storage: Pick<StoragePort, 'loadProfile'>;
      /** Solo en la versión con permiso `debugger`. */
      custom?: CustomFieldPort;
      debuggerMode?: Pick<DebuggerModePort, 'load'>;
    },
  ) {}

  /** ¿Puede elegir en desplegables propios del ATS? Solo con la versión debugger y el modo activado. */
  async canChooseCustom(): Promise<boolean> {
    return this.ports.custom !== undefined && (await this.ports.debuggerMode?.load()) === true;
  }

  /** Sin perfil usa el guardado: rellenar no necesita el LLM. */
  async propose(profile?: MasterProfile): Promise<FieldProposal[]> {
    const [fields, answers, known] = await Promise.all([
      this.ports.form.scan(),
      this.ports.answers.loadAnswers(),
      profile ?? this.ports.storage.loadProfile(),
    ]);
    const legal = fields.filter(isConsent);
    this.consent = { keys: new Set(legal.map((f) => f.key)), questions: new Set(legal.map((f) => questionKey(f.label))) };
    return proposeFill(fields, known, answers);
  }

  remember(answers: SavedAnswer[]): Promise<void> {
    return this.ports.answers.saveAnswers(answers.filter((a) => !this.consent.questions.has(questionKey(a.question))));
  }

  async fill(
    entries: FillEntry[],
    resume: { key: string; cv: TailoredCV; profile: MasterProfile; company: string } | null,
    custom: FillEntry[] = [],
  ): Promise<FillResult[]> {
    const allowed = (e: FillEntry) => !this.consent.keys.has(e.key);
    entries = entries.filter(allowed);
    custom = custom.filter(allowed);
    const file = resume && {
      key: resume.key,
      name: cvFileName(resume.profile.name, resume.company),
      file: (await this.ports.pdf.render(resume.cv, resume.profile)).pdf,
    };
    const filled = await this.ports.form.fill(entries, file);
    if (custom.length === 0) return filled;
    if (!(await this.canChooseCustom())) throw new Error('El modo debugger no está activado');
    return [...filled, ...(await this.ports.custom!.choose(custom))];
  }
}
