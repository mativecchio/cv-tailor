import { useEffect, useState } from 'react';
import type { TailoredBullet } from '../../domain/model';
import { type Busy, type CvForm, describeError, initialState, type TailorDeps, type TailorState, toCv, toForm } from './model';

export function useTailorViewModel({ tailor, session }: TailorDeps) {
  const [state, setState] = useState(initialState);
  const { analysis, draft, restoring } = state;

  useEffect(() => {
    let active = true;
    void session
      .load()
      .catch(() => null)
      .then((saved) => {
        if (active) setState((s) => ({ ...s, ...saved, restoring: false }));
      });
    return () => {
      active = false;
    };
  }, [session]);

  // Cada cambio se guarda: el panel se puede cerrar en cualquier momento.
  useEffect(() => {
    if (restoring) return;
    // Si no se puede guardar, solo se pierde la recuperación: no merece interrumpir.
    void (analysis ? session.save({ analysis, draft }) : session.clear()).catch(() => {});
  }, [session, restoring, analysis, draft]);

  /** Una operación a la vez. Si falla, se conserva lo que ya había. */
  const run = async (busy: Busy, operation: () => Promise<Partial<TailorState>>) => {
    setState((s) => ({ ...s, busy, error: null, downloaded: null }));
    const changes = await operation().catch((e: unknown) => ({ error: describeError(e) }));
    setState((s) => ({ ...s, ...changes, busy: null }));
  };

  const editForm = (change: (form: CvForm) => CvForm) =>
    setState((s) => (s.draft ? { ...s, downloaded: null, draft: { ...s.draft, form: change(s.draft.form) } } : s));

  const editBullets = (experienceId: string, change: (bullets: TailoredBullet[]) => TailoredBullet[]) =>
    editForm((form) => ({
      ...form,
      experiences: form.experiences.map((e) =>
        e.experienceId === experienceId ? { ...e, bullets: change(e.bullets) } : e,
      ),
    }));

  return {
    state,
    canGenerate: analysis !== null && analysis.matches.length > 0,
    scoreIsStale: draft !== null && draft.form !== draft.reviewedForm,

    analyze: () => run('analyzing', async () => ({ analysis: await tailor.analyze(), draft: null })),

    async generate() {
      if (!analysis) return;
      await run('generating', async () => {
        const { cv, rejected, ...review } = await tailor.generate(analysis);
        const form = toForm(cv, analysis.profile);
        return { draft: { base: cv, form, rejected, review, reviewedForm: form } };
      });
    },

    async updateScore() {
      if (!analysis || !draft) return;
      await run('reviewing', async () => {
        const review = await tailor.review(analysis, toCv(draft.base, draft.form));
        return { draft: { ...draft, review, reviewedForm: draft.form } };
      });
    },

    async download() {
      if (!analysis || !draft) return;
      await run('downloading', async () => {
        const { review, historySaved } = await tailor.download(analysis, toCv(draft.base, draft.form));
        return { draft: { ...draft, review, reviewedForm: draft.form }, downloaded: { historySaved } };
      });
    },

    /** El perfil ha podido cambiar en Ajustes: actualiza requisitos y score sin llamar al LLM. */
    async refreshProfile() {
      if (!analysis) return setState((s) => ({ ...s, error: null }));
      await run('reviewing', async () => {
        const updated = await tailor.rematch(analysis);
        if (!draft) return { analysis: updated };
        const cv = toCv(draft.base, draft.form);
        const form = toForm(cv, updated.profile);
        const review = await tailor.review(updated, toCv(cv, form));
        return { analysis: updated, draft: { ...draft, form, review, reviewedForm: form } };
      });
    },

    editField: (field: 'headline' | 'summary' | 'skills', value: string) =>
      editForm((form) => ({ ...form, [field]: value })),
    editBullet: (experienceId: string, index: number, text: string) =>
      editBullets(experienceId, (bullets) => bullets.map((b, i) => (i === index ? { ...b, text } : b))),
    removeBullet: (experienceId: string, index: number) =>
      editBullets(experienceId, (bullets) => bullets.filter((_, i) => i !== index)),
  };
}

export type TailorViewModel = ReturnType<typeof useTailorViewModel>;
