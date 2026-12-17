import type { MasterProfile, TailoredCV } from '../../domain/model';

export type LineKind = 'name' | 'headline' | 'contact' | 'section' | 'role' | 'dates' | 'text' | 'bullet';

export interface CvLine {
  kind: LineKind;
  text: string;
}

const LABELS = {
  en: { summary: 'Summary', skills: 'Skills', experience: 'Experience', education: 'Education', languages: 'Languages', present: 'Present' },
  es: { summary: 'Resumen', skills: 'Habilidades', experience: 'Experiencia', education: 'Educación', languages: 'Idiomas', present: 'Actualidad' },
};

/** Signos que la fuente estándar del PDF no tiene, o que rompen el matching literal. */
const REPLACEMENTS: [RegExp, string][] = [
  [/[‐‑−]/g, '-'],
  [/[   ]/g, ' '],
  [/[​­﻿]/g, ''],
  [/→/g, '->'],
  [/≥/g, '>='],
  [/≤/g, '<='],
];
const clean = (text: string) =>
  REPLACEMENTS.reduce((t, [from, to]) => t.replace(from, to), text.normalize('NFC')).replace(/\s+/g, ' ').trim();

/**
 * Contenido del CV en orden de lectura. El PDF y el texto plano salen de aquí,
 * así que el score ATS puntúa lo mismo que se descarga.
 */
export function cvLines(cv: TailoredCV, profile: MasterProfile): CvLine[] {
  const label = LABELS[cv.language === 'es' ? 'es' : 'en'];
  const lines: CvLine[] = [];
  const add = (kind: LineKind, text: string) => lines.push({ kind, text: clean(text) });
  const section = (title: string, items: string[]) => {
    const filled = items.filter((i) => i.trim());
    if (filled.length === 0) return;
    add('section', title);
    filled.forEach((i) => add('text', i));
  };

  const { email, phone, location, linkedin, github } = profile.contact;
  add('name', profile.name);
  add('headline', cv.headline);
  add('contact', [email, phone, location, linkedin, github].filter(Boolean).join(' | '));

  section(label.summary, [cv.summary]);
  section(label.skills, [cv.skills.join(', ')]);

  // Se recorre el perfil, no la respuesta del LLM: orden real y sin huecos.
  add('section', label.experience);
  for (const exp of profile.experiences) {
    add('role', `${exp.role}, ${exp.company}`);
    add('dates', `${exp.start} - ${exp.end ?? label.present}`);
    cv.experiences
      .filter((e) => e.experienceId === exp.id)
      .flatMap((e) => e.bullets)
      .forEach((b) => add('bullet', `• ${b.text}`));
  }

  section(label.education, profile.education.map((e) => [e.title, e.institution, e.year].filter(Boolean).join(', ')));
  section(label.languages, profile.languages.map((l) => `${l.name}: ${l.level}`));
  return lines.filter((l) => l.text);
}
