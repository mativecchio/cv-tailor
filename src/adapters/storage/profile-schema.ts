import { z } from 'zod';
import { ProfileError } from '../../application/ports';
import type { MasterProfile } from '../../domain/model';

const text = z.string().trim().min(1);
const monthYear = z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, 'usa el formato MM/YYYY');

// strictObject: una clave mal escrita ("extraSkils") da error en vez de perderse.
const profileSchema = z
  .strictObject({
    name: text,
    headline: text,
    contact: z.strictObject({
      email: text,
      phone: text.optional(),
      location: text.optional(),
      linkedin: text.optional(),
      github: text.optional(),
    }),
    summary: z.string().default(''),
    experiences: z
      .array(
        z.strictObject({
          id: text,
          company: text,
          role: text,
          start: monthYear,
          end: monthYear.optional(),
          bullets: z.array(z.strictObject({ id: text, text })),
        }),
      )
      .min(1),
    extraSkills: z.array(text).default([]),
    languages: z.array(z.strictObject({ name: text, level: text })).default([]),
    education: z.array(z.strictObject({ title: text, institution: text, year: text.optional() })).default([]),
  })
  .superRefine((profile, ctx) => {
    const unique = () => {
      const seen = new Set<string>();
      return (id: string, path: (string | number)[]) => {
        if (seen.has(id)) ctx.addIssue({ code: 'custom', path, message: `id repetido "${id}"` });
        seen.add(id);
      };
    };
    const checkExperience = unique();
    const checkBullet = unique();
    profile.experiences.forEach((exp, i) => {
      checkExperience(exp.id, ['experiences', i, 'id']);
      exp.bullets.forEach((b, j) => checkBullet(b.id, ['experiences', i, 'bullets', j, 'id']));
    });
  });

const { localeError } = z.locales.es();

/** Valida un perfil. Lanza ProfileError con un mensaje por campo. */
export function parseProfile(data: unknown): MasterProfile {
  const result = profileSchema.safeParse(data, { error: localeError });
  if (result.success) return result.data;
  throw new ProfileError(
    'invalid',
    result.error.issues.map((i) => (i.path.length > 0 ? `${i.path.join('.')}: ${i.message}` : i.message)),
  );
}

/** Perfil importado por el usuario como archivo JSON. */
export function parseProfileJson(json: string): MasterProfile {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (cause) {
    throw new ProfileError('invalid', ['El archivo no es un JSON válido'], { cause });
  }
  return parseProfile(data);
}
