import type { MasterProfile, RequirementMatch, TailoredCV, TailoredBullet } from '../model';
import { mentionsTerm } from '../requirement-matcher';
import { TechNormalizer } from '../tech/normalizer';

/** `unsupported-requirement`: requisito de la oferta, fuera del catálogo, que la fuente no respalda. */
export type InventionReason = 'invented-tech' | 'unsupported-requirement';

export interface RejectedBullet {
  bullet: TailoredBullet;
  reason: 'unknown-source' | 'wrong-experience' | InventionReason;
  detail?: string;
}

/** Titular o summary descartado; en el CV queda el texto original del perfil. */
export interface RejectedField {
  field: 'headline' | 'summary';
  text: string;
  reason: InventionReason;
  detail: string;
}

export type Rejection = RejectedBullet | RejectedField;

export interface GuardResult {
  cv: TailoredCV;
  rejected: Rejection[];
}

/**
 * Anti-alucinación: el LLM puede reescribir, nunca inventar.
 * - Todo bullet debe apuntar a un sourceId existente y estar en su experiencia.
 * - No puede mencionar tecnologías que no estén en su bullet fuente
 *   ni en extraSkills del perfil.
 * - Titular y summary solo pueden mencionar tecnologías que estén en el perfil.
 *
 * Detecta las tecnologías del catálogo (`tech/aliases.ts`) y los requisitos de
 * la oferta. No detecta otras invenciones, como cifras infladas.
 */
export function guardTailoredCV(
  cv: TailoredCV,
  profile: MasterProfile,
  matches: RequirementMatch[],
  normalizer = new TechNormalizer(),
): GuardResult {
  const uncataloguedTerms = matches.filter((m) => !m.known).map((m) => m.postingForm);

  /** Lo primero que `text` menciona y no respaldan ni `evidence` ni extraSkills. */
  const findInvented = (text: string, evidence: string[]): { reason: InventionReason; detail: string } | undefined => {
    const allowed = [...evidence, ...profile.extraSkills];
    const techs = new Set(allowed.flatMap((t) => normalizer.findMentions(t).map((m) => m.canonical)));
    const tech = normalizer.findMentions(text).find((m) => !techs.has(m.canonical));
    if (tech) return { reason: 'invented-tech', detail: tech.form };

    const term = uncataloguedTerms.find((t) => mentionsTerm(text, t) && !allowed.some((a) => mentionsTerm(a, t)));
    return term === undefined ? undefined : { reason: 'unsupported-requirement', detail: term };
  };

  const sources = new Map<string, { text: string; experienceId: string }>();
  for (const e of profile.experiences)
    for (const b of e.bullets) sources.set(b.id, { text: b.text, experienceId: e.id });

  const profileTexts = [profile.headline, profile.summary, ...[...sources.values()].map((s) => s.text)];

  const rejected: Rejection[] = [];

  const guardField = (field: RejectedField['field']): string => {
    const invented = findInvented(cv[field], profileTexts);
    if (!invented) return cv[field];
    rejected.push({ field, text: cv[field], ...invented });
    return profile[field];
  };
  const headline = guardField('headline');
  const summary = guardField('summary');

  const experienceIds = new Set(profile.experiences.map((e) => e.id));
  const experiences = cv.experiences
    .map((exp) => ({
      ...exp,
      bullets: exp.bullets.filter((bullet) => {
        const source = sources.get(bullet.sourceId);
        if (!source) {
          rejected.push({ bullet, reason: 'unknown-source' });
          return false;
        }
        if (source.experienceId !== exp.experienceId) {
          rejected.push({ bullet, reason: 'wrong-experience', detail: source.experienceId });
          return false;
        }
        const invented = findInvented(bullet.text, [source.text]);
        if (invented) {
          rejected.push({ bullet, ...invented });
          return false;
        }
        return true;
      }),
    }))
    .filter((exp) => experienceIds.has(exp.experienceId));

  return { cv: { ...cv, headline, summary, experiences }, rejected };
}
