import { useEffect, useRef, useState } from 'react';
import type { TailoredBullet } from '../../domain/model';
import { offerId } from '../../domain/offer';
import {
  addAnalysis,
  type AnalysesState,
  applyLocal,
  applyRemote,
  closeAnalysis,
  type Entry,
  fromSaved,
  ordered,
  pendingWrites,
  planAnalyze,
  reanalyzed,
  type SavedAnalysis,
  select,
  selectByUrl,
  tabLabel,
  withDraft,
} from './analyses';
import {
  type Busy,
  BUSY_LABEL,
  CAP_MESSAGE,
  type CvForm,
  describeError,
  initialState,
  type TailorDeps,
  toCv,
  toForm,
  workingOn,
} from './model';

export function useTailorViewModel({ tailor, analyses: store, activeTab }: TailorDeps) {
  const [state, setState] = useState(initialState);
  const { analyses, busy, restoring } = state;
  /** The state as of the last render, for decisions taken inside an operation. */
  const latest = useRef(state);
  latest.current = state;
  /** What storage holds as far as this panel knows, by id: only other values are written. */
  const lastWritten = useRef(new Map<string, SavedAnalysis>());
  /**
   * Where the focus goes after ✕ removed the focused button: the tab selected by that close, or
   * «Analizar oferta» when none is left. `n` remounts the target so `autoFocus` applies again;
   * once it has the focus the request is `used`, so a later remount (back from Ajustes) does not take it.
   */
  const [refocus, setRefocus] = useState<{ id: string | null; n: number; used: boolean } | null>(null);
  /** The active tab's URL can arrive before the saved analyses do. */
  const activeUrl = useRef<string | undefined>(undefined);

  const setAnalyses = (change: (a: AnalysesState) => AnalysesState) =>
    setState((s) => ({ ...s, analyses: change(s.analyses) }));

  useEffect(() => {
    let active = true;
    void store
      .loadAll()
      .catch(() => ({}))
      .then((saved) => {
        if (!active) return;
        lastWritten.current = new Map(Object.entries(saved));
        setState((s) => ({ ...s, analyses: fromSaved(saved, activeUrl.current), restoring: false }));
      });
    const stopStore = store.watch((id, value) => {
      if (value) lastWritten.current.set(id, value);
      else lastWritten.current.delete(id);
      setAnalyses((a) => applyRemote(a, id, value));
    });
    const stopTabs = activeTab.watch((url) => {
      activeUrl.current = url;
      // Only the selection moves: an operation keeps the analysis it started on.
      setAnalyses((a) => selectByUrl(a, url));
    });
    return () => {
      active = false;
      stopStore();
      stopTabs();
    };
  }, [store, activeTab]);

  // Each change is saved, only that analysis: the panel can be closed at any moment.
  useEffect(() => {
    if (restoring) return;
    for (const [id, saved] of pendingWrites(analyses, lastWritten.current)) {
      lastWritten.current.set(id, saved);
      // If it cannot be saved, only the recovery is lost: not worth interrupting.
      void store.save(id, saved).catch(() => {});
    }
  }, [store, restoring, analyses]);

  const selectedId = analyses.selected;
  const selected: Entry | null = selectedId ? (analyses.entries[selectedId] ?? null) : null;
  const analysis = selected?.saved.analysis ?? null;
  const draft = selected?.saved.draft ?? null;

  /**
   * One operation at a time. Its result lands on analysis `id` even if another one is selected
   * by then, and is dropped if that analysis was closed. If it fails, what was there is kept.
   */
  const run = async (kind: Busy, id: string, operation: (entry: Entry) => Promise<(entry: Entry) => Entry>) => {
    const entry = latest.current.analyses.entries[id];
    if (!entry) return;
    setState((s) => ({
      ...s,
      busy: { kind, id },
      error: null,
      analyses: applyLocal(s.analyses, id, (e) => ({ ...e, error: null, downloaded: null })),
    }));
    const change = await operation(entry).catch((e: unknown) => (en: Entry): Entry => ({ ...en, error: describeError(e) }));
    setState((s) => ({ ...s, busy: null, analyses: applyLocal(s.analyses, id, change) }));
  };

  const editForm = (change: (form: CvForm) => CvForm) => {
    if (!selectedId) return;
    setAnalyses((a) =>
      applyLocal(a, selectedId, (e) => ({ ...withDraft((d) => ({ ...d, form: change(d.form) }))(e), downloaded: null })),
    );
  };

  const editBullets = (experienceId: string, change: (bullets: TailoredBullet[]) => TailoredBullet[]) =>
    editForm((form) => ({
      ...form,
      experiences: form.experiences.map((e) =>
        e.experienceId === experienceId ? { ...e, bullets: change(e.bullets) } : e,
      ),
    }));

  const busyEntry = busy?.id ? analyses.entries[busy.id] : undefined;

  return {
    state,
    selectedId,
    refocus,
    /** The element `refocus` named took the focus. */
    focused: () => setRefocus((r) => r && { ...r, used: true }),
    /** The selected analysis; its error shows after the panel's own. */
    current: {
      analysis,
      draft,
      downloaded: selected?.downloaded ?? null,
      error: state.error ?? selected?.error ?? null,
    },
    tabs: ordered(analyses).map(([id, e]) => ({ id, label: tabLabel(e.saved.analysis), selected: id === selectedId })),
    busyLabel: busy && (busyEntry && busy.id !== selectedId ? workingOn(tabLabel(busyEntry.saved.analysis)) : BUSY_LABEL[busy.kind]),
    canGenerate: analysis !== null && analysis.matches.length > 0,
    scoreIsStale: draft !== null && draft.form !== draft.reviewedForm,

    select: (id: string) => setAnalyses((a) => select(a, id)),

    /** Closing is the only way an analysis is deleted. Refused while an operation runs. */
    close(id: string) {
      if (latest.current.busy) return;
      lastWritten.current.delete(id);
      const next = closeAnalysis(latest.current.analyses, id).selected;
      setRefocus((r) => ({ id: next, n: (r?.n ?? 0) + 1, used: false }));
      // A panel-level message (the cap, a page that could not be read) no longer applies.
      setState((s) => ({ ...s, error: null, analyses: closeAnalysis(s.analyses, id) }));
      // If it fails the analysis may come back on the next open: accepted (CVT-14).
      void store.remove(id).catch(() => {});
    },

    /** Reads the active tab: a new offer opens a tab, a known one is re-analysed in its tab. */
    async analyze() {
      setState((s) => ({ ...s, busy: { kind: 'analyzing', id: null }, error: null }));
      let plan: ReturnType<typeof planAnalyze> | null = null;
      let id = '';
      try {
        const page = await tailor.readPage();
        id = offerId(page.url);
        plan = planAnalyze(latest.current.analyses, id);
        if (plan === 'refused') return setState((s) => ({ ...s, busy: null, error: CAP_MESSAGE }));
        if (plan === 'reanalyze') {
          setState((s) => ({
            ...s,
            busy: { kind: 'analyzing', id },
            analyses: applyLocal(select(s.analyses, id), id, (e) => ({ ...e, error: null })),
          }));
        }
        const result = await tailor.analyze(page);
        setState((s) => ({
          ...s,
          busy: null,
          analyses: plan === 'new' ? addAnalysis(s.analyses, id, result) : applyLocal(s.analyses, id, reanalyzed(result)),
        }));
      } catch (e) {
        const error = describeError(e);
        setState((s) =>
          plan === 'reanalyze'
            ? { ...s, busy: null, analyses: applyLocal(s.analyses, id, (en) => ({ ...en, error })) }
            : { ...s, busy: null, error },
        );
      }
    },

    async generate() {
      if (!selectedId) return;
      await run('generating', selectedId, async ({ saved: { analysis: a } }) => {
        const { cv, rejected, ...review } = await tailor.generate(a);
        const form = toForm(cv, a.profile);
        return (e) => ({ ...e, saved: { ...e.saved, draft: { base: cv, form, rejected, review, reviewedForm: form } } });
      });
    },

    async updateScore() {
      if (!selectedId || !draft) return;
      await run('reviewing', selectedId, async ({ saved: { analysis: a, draft: d } }) => {
        if (!d) return (e) => e;
        const review = await tailor.review(a, toCv(d.base, d.form));
        return withDraft((current) => ({ ...current, review, reviewedForm: d.form }));
      });
    },

    async download() {
      if (!selectedId || !draft) return;
      await run('downloading', selectedId, async ({ saved: { analysis: a, draft: d } }) => {
        if (!d) return (e) => e;
        const { review, historySaved } = await tailor.download(a, toCv(d.base, d.form));
        return (e) => ({ ...withDraft((current) => ({ ...current, review, reviewedForm: d.form }))(e), downloaded: { historySaved } });
      });
    },

    /** The profile may have changed in Ajustes: updates the selected analysis without the LLM. */
    async refreshProfile() {
      if (!selectedId) return setState((s) => ({ ...s, error: null }));
      await run('reviewing', selectedId, async ({ saved: { analysis: a, draft: d } }) => {
        const updated = await tailor.rematch(a);
        if (!d) return (e) => ({ ...e, saved: { ...e.saved, analysis: updated } });
        const cv = toCv(d.base, d.form);
        const form = toForm(cv, updated.profile);
        const review = await tailor.review(updated, toCv(cv, form));
        return (e) => ({ ...e, saved: { ...e.saved, analysis: updated, draft: { ...d, form, review, reviewedForm: form } } });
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
