import { z } from 'zod';

// Campos opcionales como `nullable`: structured outputs obliga al modelo a decidir.
export const extractedPostingSchema = z.object({
  title: z.string(),
  company: z.string(),
  seniority: z.string().nullable(),
  language: z.enum(['en', 'es', 'other']),
  remote: z.boolean().nullable(),
  requirements: z.array(z.object({ term: z.string(), priority: z.enum(['must', 'nice']) })),
});

export const tailoredDraftSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  experiences: z.array(
    z.object({
      experienceId: z.string(),
      bullets: z.array(z.object({ sourceId: z.string(), text: z.string() })),
    }),
  ),
});

/** Raíz objeto (structured outputs la exige); `answer` nullable: el modelo decide si el perfil da para responder. */
export const draftedAnswersSchema = z.object({
  answers: z.array(z.object({ id: z.string(), answer: z.string().nullable() })),
});
