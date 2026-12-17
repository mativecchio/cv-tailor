import type { MasterProfile } from '../model';
import type { FieldProposal, FormField, ProfileFact } from './model';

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

/** Propone el valor de cada campo con los datos del perfil. Lo que no reconoce lo deja para el usuario. */
export function proposeFill(fields: FormField[], profile: MasterProfile): FieldProposal[] {
  const known = facts(profile);
  return fields.map((field) => {
    if (field.kind === 'file') return { field, value: '', source: isResume(field) ? 'resume' : null };
    if (field.kind === 'choice') return { field, value: '', source: null };
    const label = fold(field.label);
    const rule = RULES.find((r) => r.matches(field, label));
    const value = rule ? known[rule.fact as Exclude<ProfileFact, 'resume'>] : '';
    return value ? { field, value, source: rule!.fact } : { field, value: '', source: null };
  });
}
