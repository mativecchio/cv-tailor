import type { JobPosting, MasterProfile, RequirementMatch } from './model';
import { TechNormalizer } from './tech/normalizer';

const slug = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\+/g, '-plus-').replace(/#/g, '-sharp-').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** ¿Menciona el texto este término? Palabras completas, sin distinguir mayúsculas, acentos ni guiones. */
export const mentionsTerm = (text: string, term: string) => `-${slug(text)}-`.includes(`-${slug(term)}-`);

/**
 * Cruza los requisitos de la oferta con el perfil maestro.
 * Solo marca `inProfile` si hay evidencia (bullet o skill declarada).
 */
export function matchRequirements(
  posting: JobPosting,
  profile: MasterProfile,
  normalizer = new TechNormalizer(),
): RequirementMatch[] {
  // canonical -> sourceIds que lo mencionan
  const evidence = new Map<string, Set<string>>();
  const add = (c: string, id: string) => (evidence.get(c) ?? evidence.set(c, new Set()).get(c)!).add(id);

  for (const exp of profile.experiences) {
    for (const b of exp.bullets) {
      for (const m of normalizer.findMentions(b.text)) add(m.canonical, b.id);
      // términos no técnicos (p.ej. "mentoring") por texto literal
      add(`text:${slug(b.text)}`, b.id);
    }
  }
  for (const s of profile.extraSkills) {
    const c = normalizer.resolve(s) ?? slug(s);
    add(c, 'extra-skill');
  }

  const seen = new Set<string>();
  const result: RequirementMatch[] = [];

  for (const req of posting.requirements) {
    const known = normalizer.resolve(req.term);
    const canonical = known ?? slug(req.term);
    if (seen.has(canonical)) continue;
    seen.add(canonical);

    let sourceIds = [...(evidence.get(canonical) ?? [])];
    if (!known && sourceIds.length === 0) {
      // Desconocido: búsqueda literal tolerante en bullets
      for (const exp of profile.experiences)
        for (const b of exp.bullets) if (mentionsTerm(b.text, req.term)) sourceIds.push(b.id);
    }
    sourceIds = [...new Set(sourceIds)];

    result.push({
      canonical,
      known: known !== null,
      postingForm: req.term,
      priority: req.priority,
      sourceIds,
      inProfile: sourceIds.length > 0,
    });
  }

  // must primero, conservando el orden de la oferta
  return result.sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'must' ? -1 : 1));
}
