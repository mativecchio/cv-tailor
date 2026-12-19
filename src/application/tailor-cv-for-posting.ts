import { scoreAgainstPosting, type AtsScore } from '../domain/ats-scorer';
import { cvFileName } from '../domain/cv/cv-file-name';
import { guardTailoredCV, type Rejection } from '../domain/cv/tailored-cv-guard';
import type { JobPosting, MasterProfile, RequirementMatch, TailoredCV } from '../domain/model';
import { matchRequirements } from '../domain/requirement-matcher';
import { TechNormalizer } from '../domain/tech/normalizer';
import type { DownloadPort, LLMPort, PageReaderPort, PdfRendererPort, StoragePort } from './ports';

export interface TailorPorts {
  page: PageReaderPort;
  llm: Pick<LLMPort, 'extractPosting' | 'tailorCV'>;
  pdf: PdfRendererPort;
  storage: Pick<StoragePort, 'loadProfile' | 'saveApplication'>;
  downloads: DownloadPort;
  now?: () => Date;
}

type Page = Awaited<ReturnType<PageReaderPort['readCurrentPage']>>;

/** Oferta cruzada con el perfil. Los pasos siguientes usan este perfil, no el que haya guardado después. */
export interface Analysis {
  posting: JobPosting;
  profile: MasterProfile;
  matches: RequirementMatch[];
  createdAt: string;
}

export interface Review {
  score: AtsScore;
  /** Lo que el texto menciona y el perfil no respalda. Solo avisa: el texto editado es del usuario. */
  warnings: Rejection[];
}

export interface Generated extends Review {
  cv: TailoredCV;
  rejected: Rejection[];
}

/**
 * Caso de uso fase 1, por pasos: analizar → generar → revisar → descargar.
 * Solo los dos primeros llaman al LLM. Nada se envía a la empresa.
 */
export class TailorCvForPosting {
  constructor(
    private readonly ports: TailorPorts,
    private readonly normalizer = new TechNormalizer(),
  ) {}

  /** Reads the active tab, so the caller can tell which offer it is before spending an LLM call. */
  readPage(): Promise<Page> {
    return this.ports.page.readCurrentPage();
  }

  /** Analyses `page` if it was already read, else reads the active tab. */
  async analyze(page?: Page): Promise<Analysis> {
    const profile = await this.ports.storage.loadProfile();
    const posting = await this.ports.llm.extractPosting(page ?? (await this.ports.page.readCurrentPage()));
    const createdAt = (this.ports.now?.() ?? new Date()).toISOString();
    return { posting, profile, createdAt, matches: matchRequirements(posting, profile, this.normalizer) };
  }

  /** Vuelve a cruzar la oferta con el perfil guardado ahora. */
  async rematch(analysis: Analysis): Promise<Analysis> {
    const profile = await this.ports.storage.loadProfile();
    return { ...analysis, profile, matches: matchRequirements(analysis.posting, profile, this.normalizer) };
  }

  async generate(analysis: Analysis): Promise<Generated> {
    const { posting, profile, matches } = analysis;
    const draft = await this.ports.llm.tailorCV({ posting, profile, matches });
    const { cv: guarded, rejected } = guardTailoredCV(draft, profile, matches, this.normalizer);

    // Skills: solo las que tienes, con la forma de la oferta + variante
    const cv: TailoredCV = {
      ...guarded,
      skills: matches
        .filter((m) => m.inProfile)
        .map((m) => (m.known ? this.normalizer.formatForCv(m.canonical, m.postingForm) : m.postingForm)),
    };
    return { cv, rejected, ...(await this.review(analysis, cv)) };
  }

  async review(analysis: Analysis, cv: TailoredCV): Promise<Review> {
    return (await this.render(analysis, cv)).review;
  }

  /** Descarga el CV tal como está ahora y lo guarda en el historial. */
  async download(analysis: Analysis, cv: TailoredCV): Promise<{ review: Review; historySaved: boolean }> {
    const { posting, profile, createdAt } = analysis;
    const { pdf, review } = await this.render(analysis, cv);
    this.ports.downloads.save(pdf, cvFileName(profile.name, posting.company));
    const historySaved = await this.ports.storage.saveApplication({ posting, cv, createdAt }).then(
      () => true,
      () => false,
    );
    return { review, historySaved };
  }

  private async render({ profile, matches }: Analysis, cv: TailoredCV): Promise<{ pdf: Blob; review: Review }> {
    const { pdf, text } = await this.ports.pdf.render(cv, profile);
    return {
      pdf,
      review: {
        score: scoreAgainstPosting(text, matches, this.normalizer),
        warnings: guardTailoredCV(cv, profile, matches, this.normalizer).rejected,
      },
    };
  }
}
