import type { FormField } from './model';

/**
 * Textos de aceptación legal, en inglés, español y alemán, sobre el texto sin acentos.
 * Se queda corto a propósito en palabras comunes como "authorized", "confirm" o "accept" a secas:
 * "Are you authorized to work…?" o "Would you accept a hybrid role?" son preguntas normales.
 */
const LEGAL = new RegExp(
  [
    // inglés
    String.raw`acknowledg|\bi agree\b|\bagree to\b|consent|arbitration|terms (and|&) conditions|terms of (use|service)|privacy|\bpolicy\b`,
    String.raw`\bi (have )?read\b|\bcertif(y|ies)\b|\battest|\bdeclare\b|\bi accept\b|\baccept(s|ed)? (the|our|these|this)\b`,
    String.raw`\b(gdpr|rgpd|dsgvo)\b|data (processing|protection|retention)|process(ing)? (of )?my (personal )?data|keep my data`,
    // español
    String.raw`privacidad|politica|\bterminos\b|he leido|\bacept(o|as|a|ar)\b|consiento|autorizo|proteccion de datos|tratamiento de (mis )?datos|\bdeclaro\b|\bcertifico\b`,
    // alemán
    String.raw`datenschutz|einwilligung|einverstanden|zustimm|\bagb\b`,
  ].join('|'),
  'i',
);

/** Firma escrita en un campo de texto: firmar es aceptar lo que dice el formulario. */
const SIGNATURE = /\bsignature\b|\bfirma\b|\bunterschrift\b/i;

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Aceptaciones legales: el usuario las marca en la página, después de leer lo que acepta.
 * Nunca se rellenan ni se recuerdan: "I confirm I have read the above" es la misma
 * pregunta en todas las ofertas, pero "the above" cambia, y Ashby guarda cada valor al instante.
 * Una casilla suelta cuenta siempre como aceptación: si no lo es, cuesta un clic.
 */
export function isConsent(field: FormField): boolean {
  if (field.kind === 'multi' && (field.options?.length ?? 0) <= 1) return true;
  const label = fold(field.label);
  if (field.kind === 'text' || field.kind === 'textarea') return LEGAL.test(label) || SIGNATURE.test(label);
  if (field.kind !== 'multi' && field.kind !== 'select' && field.kind !== 'custom') return false;
  return LEGAL.test(label) || (field.options ?? []).some((o) => LEGAL.test(fold(o)));
}
