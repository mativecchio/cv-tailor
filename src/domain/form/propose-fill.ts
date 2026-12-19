import type { MasterProfile } from '../model';
import { mentionsTerm } from '../requirement-matcher';
import { isConsent } from './consent';
import { type FieldProposal, type FormField, joinChoices, type ProfileFact, type SavedAnswer, splitChoices } from './model';

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/**
 * Reglas por orden. Las etiquetas van ancladas: solo reconocen campos cortos y
 * claros, no preguntas que mencionen la palabra ("What's the name you'd prefer…").
 */
const RULES: Array<{ fact: ProfileFact; matches: (f: FormField, label: string) => boolean }> = [
  { fact: 'firstName', matches: (f, l) => f.autocomplete === 'given-name' || /^(first name|given name|nombre)$/.test(l) },
  { fact: 'lastName', matches: (f, l) => f.autocomplete === 'family-name' || /^(last name|surname|family name|apellidos?)$/.test(l) },
  { fact: 'fullName', matches: (f, l) => f.autocomplete === 'name' || /^(name|full name|nombre completo|nombre y apellidos)$/.test(l) },
  { fact: 'email', matches: (f, l) => f.autocomplete === 'email' || f.inputType === 'email' || /^(e-?mail|correo( electronico)?)( address)?$/.test(l) },
  { fact: 'phone', matches: (f, l) => f.autocomplete === 'tel' || f.inputType === 'tel' || /^(phone|mobile|telefono|movil)( number| movil)?$/.test(l) },
  { fact: 'linkedin', matches: (_, l) => /^linkedin( profile| url| perfil)?$/.test(l) || /^perfil de linkedin$/.test(l) },
  { fact: 'github', matches: (_, l) => /^github( profile| url)?$/.test(l) },
  { fact: 'location', matches: (_, l) => /^(location|city|current location|ciudad|ubicacion|localidad)$/.test(l) },
];

/** Clave para reconocer la misma pregunta en otra oferta. */
export const questionKey = (question: string) => fold(question).replace(/[^a-z0-9]+/g, ' ').trim();

const isResume = (f: FormField) => /(^|\W)(resume|cv|curriculum)(\W|$)/.test(fold(f.label)) || /(^|:)resume$/.test(f.key);

function facts(profile: MasterProfile): Record<Exclude<ProfileFact, 'resume'>, string> {
  const [first = '', ...rest] = profile.name.trim().split(/\s+/);
  const { email, phone, location, linkedin, github } = profile.contact;
  return {
    firstName: first,
    lastName: rest.join(' '),
    fullName: profile.name.trim(),
    email,
    phone: phone ?? '',
    location: location ?? '',
    linkedin: linkedin ?? '',
    github: github ?? '',
  };
}

/**
 * Propone el valor de cada campo: primero con los datos del perfil, después con las
 * respuestas guardadas para la misma pregunta. Lo que no reconoce lo deja para el usuario.
 */
export function proposeFill(fields: FormField[], profile: MasterProfile, answers: SavedAnswer[] = []): FieldProposal[] {
  const known = facts(profile);
  const saved = new Map(answers.map((a) => [questionKey(a.question), a]));
  const none = (field: FormField): FieldProposal => ({ field, value: '', source: null });

  return fields.map((field) => {
    if (field.kind === 'file') return { field, value: '', source: isResume(field) ? 'resume' : null };

    if (isConsent(field)) return none(field);

    // Los desplegables propios (la ubicación de Ashby) muestran el dato para elegirlo en la página
    if (field.kind === 'text' || field.kind === 'textarea' || field.kind === 'custom') {
      const rule = RULES.find((r) => r.matches(field, fold(field.label)));
      const value = rule ? known[rule.fact as Exclude<ProfileFact, 'resume'>] : '';
      if (value) return { field, value, source: rule!.fact };
    }

    const stored = saved.get(questionKey(field.label));
    if (stored === undefined) return none(field);
    const answer = stored.answer;
    const from = stored.company === undefined ? {} : { savedFor: stored.company };
    if (field.kind === 'multi') {
      // Solo las opciones que existen en esta pregunta, con su texto exacto
      const chosen = splitChoices(answer).map((a) => field.options?.find((o) => questionKey(o) === questionKey(a)));
      if (chosen.length === 0 || chosen.some((o) => o === undefined)) return none(field);
      return { field, value: joinChoices(chosen as string[]), source: 'saved', ...from };
    }
    if (field.kind !== 'select') return { field, value: answer, source: 'saved', ...from };
    // En un select solo vale una opción que exista, con su texto exacto
    const option = field.options?.find((o) => questionKey(o) === questionKey(answer));
    return option ? { field, value: option, source: 'saved', ...from } : none(field);
  });
}

/**
 * Empresa sobre la que avisar: la respuesta guardada se escribió para otra empresa y el texto aún
 * la nombra. Sin análisis (`company` null) no se sabe cuál es la actual: avisa si la nombra.
 */
export function writtenForOtherCompany(savedFor: string | undefined, value: string, company: string | null): string | null {
  if (savedFor === undefined || savedFor.trim() === '') return null;
  if (company !== null && fold(company) === fold(savedFor)) return null;
  return mentionsTerm(value, savedFor) ? savedFor : null;
}
