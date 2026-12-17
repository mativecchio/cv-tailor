import { cvFileName } from '../domain/cv/cv-file-name';
import type { FieldProposal, FillEntry, FillResult, SavedAnswer } from '../domain/form/model';
import { proposeFill } from '../domain/form/propose-fill';
import type { MasterProfile, TailoredCV } from '../domain/model';
import type { AnswersPort, FormPort, PdfRendererPort } from './ports';

/** Fase 2: propone valores para el formulario de candidatura y escribe los que apruebe el usuario. Nunca lo envía. */
export class FillApplicationForm {
  constructor(private readonly ports: { form: FormPort; pdf: PdfRendererPort; answers: Pick<AnswersPort, 'loadAnswers' | 'saveAnswers'> }) {}

  async propose(profile: MasterProfile): Promise<FieldProposal[]> {
    const [fields, answers] = await Promise.all([this.ports.form.scan(), this.ports.answers.loadAnswers()]);
    return proposeFill(fields, profile, answers);
  }

  remember(answers: SavedAnswer[]): Promise<void> {
    return this.ports.answers.saveAnswers(answers);
  }

  async fill(
    entries: FillEntry[],
    resume: { key: string; cv: TailoredCV; profile: MasterProfile; company: string } | null,
  ): Promise<FillResult[]> {
    const file = resume && {
      key: resume.key,
      name: cvFileName(resume.profile.name, resume.company),
      file: (await this.ports.pdf.render(resume.cv, resume.profile)).pdf,
    };
    return this.ports.form.fill(entries, file);
  }
}
