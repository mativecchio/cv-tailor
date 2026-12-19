import type { FormField } from './model';

/**
 * Textos de aceptación legal. Se queda corto a propósito en palabras comunes como
 * "authorized" o "confirm": "Are you authorized to work…?" es una pregunta normal.
 */
const LEGAL = /acknowledg|\bi agree\b|\bagree to\b|consent|arbitration|terms (and|&) conditions|terms of (use|service)|privacy|\bpolicy\b|\bi (have )?read\b|\bcertif(y|ies)\b|\battest|\bdeclare\b/i;

/**
 * Aceptaciones legales: el usuario las marca en la página, después de leer lo que acepta.
 * Nunca se rellenan ni se recuerdan: "I confirm I have read the above" es la misma
 * pregunta en todas las ofertas, pero "the above" cambia, y Ashby guarda cada valor al instante.
 * Una casilla suelta cuenta siempre como aceptación: si no lo es, cuesta un clic.
 */
export function isConsent(field: FormField): boolean {
  if (field.kind === 'multi' && (field.options?.length ?? 0) <= 1) return true;
  if (field.kind !== 'multi' && field.kind !== 'select' && field.kind !== 'custom') return false;
  return LEGAL.test(field.label) || (field.options ?? []).some((o) => LEGAL.test(o));
}
