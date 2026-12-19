import type { Analysis } from '../../application/tailor-cv-for-posting';
import { offerId } from '../../domain/offer';
import type { Draft, UserError } from './model';

/** Open analyses are bounded: each one stores the offer, the profile and the CV in session storage. */
export const MAX_ANALYSES = 10;

/** Raise it when SavedAnalysis changes shape: entries of another format are ignored, never deleted. */
export const SAVED_ANALYSIS_VERSION = 2;

/** What is stored per offer, under its own key. */
export interface SavedAnalysis {
  analysis: Analysis;
  draft: Draft | null;
  /** Orders the tabs; kept when the offer is re-analysed. */
  openedAt: string;
}

/** One open analysis. `error` and `downloaded` belong to this panel only and are never stored. */
export interface Entry {
  saved: SavedAnalysis;
  error: UserError | null;
  downloaded: { historySaved: boolean } | null;
}

/** The analyses of this panel, by offer id. The selection is this panel's own, never stored. */
export interface AnalysesState {
  entries: Record<string, Entry>;
  selected: string | null;
}

export const noAnalyses: AnalysesState = { entries: {}, selected: null };

const entryOf = (saved: SavedAnalysis): Entry => ({ saved, error: null, downloaded: null });

/** Tabs in the order they were opened. */
export const ordered = (state: AnalysesState): [string, Entry][] =>
  Object.entries(state.entries).sort(([, a], [, b]) => a.saved.openedAt.localeCompare(b.saved.openedAt));

/** On open: the analysis of the active tab's offer, else the most recently opened one. */
export function fromSaved(saved: Record<string, SavedAnalysis>, activeUrl?: string): AnalysesState {
  const state = { entries: Object.fromEntries(Object.entries(saved).map(([id, s]) => [id, entryOf(s)])), selected: null };
  const latest = ordered(state).at(-1)?.[0] ?? null;
  return activeUrl ? selectByUrl({ ...state, selected: latest }, activeUrl) : { ...state, selected: latest };
}

/** Whether analysing this offer opens a tab, redoes its tab, or is refused by the cap. */
export function planAnalyze(state: AnalysesState, id: string): 'new' | 'reanalyze' | 'refused' {
  if (id in state.entries) return 'reanalyze';
  return Object.keys(state.entries).length >= MAX_ANALYSES ? 'refused' : 'new';
}

/** A new offer: opens its tab and selects it. */
export function addAnalysis(state: AnalysesState, id: string, analysis: Analysis): AnalysesState {
  const saved = { analysis, draft: null, openedAt: state.entries[id]?.saved.openedAt ?? analysis.createdAt };
  return { entries: { ...state.entries, [id]: entryOf(saved) }, selected: id };
}

/** A change from this panel. If the analysis was closed meanwhile, it is dropped, never recreated. */
export function applyLocal(state: AnalysesState, id: string, change: (entry: Entry) => Entry): AnalysesState {
  const entry = state.entries[id];
  return entry ? { ...state, entries: { ...state.entries, [id]: change(entry) } } : state;
}

/** Re-analysing an offer drops its CV draft, as a new analysis always did. */
export const reanalyzed = (analysis: Analysis) => (entry: Entry): Entry => ({
  ...entry,
  saved: { ...entry.saved, analysis, draft: null },
  downloaded: null,
});

/** Changes the CV draft, if the analysis has one. */
export const withDraft = (change: (draft: Draft) => Draft) => (entry: Entry): Entry =>
  entry.saved.draft ? { ...entry, saved: { ...entry.saved, draft: change(entry.saved.draft) } } : entry;

/** A change written by another window: `null` when it closed the analysis. */
export function applyRemote(state: AnalysesState, id: string, saved: SavedAnalysis | null): AnalysesState {
  if (!saved) return id in state.entries ? closeAnalysis(state, id) : state;
  const entry = state.entries[id];
  return {
    entries: { ...state.entries, [id]: entry ? { ...entry, saved } : entryOf(saved) },
    // With nothing selected here, an analysis opened in another window is shown.
    selected: state.selected ?? id,
  };
}

/** Closing the selected tab selects the next one, or the previous one if it was the last. */
export function closeAnalysis(state: AnalysesState, id: string): AnalysesState {
  const ids = ordered(state).map(([i]) => i);
  const { [id]: _, ...entries } = state.entries;
  if (state.selected !== id) return { ...state, entries };
  const at = ids.indexOf(id);
  return { entries, selected: ids[at + 1] ?? ids[at - 1] ?? null };
}

export const select = (state: AnalysesState, id: string): AnalysesState =>
  id in state.entries ? { ...state, selected: id } : state;

/** The browser switched to this URL: show its offer's analysis if there is one, else keep the selection. */
export const selectByUrl = (state: AnalysesState, url: string): AnalysesState => select(state, offerId(url));

/**
 * The analyses to store: those whose value is not the one last written or read from storage.
 * By identity, so an edit made while a save is under way is still written afterwards.
 */
export const pendingWrites = (state: AnalysesState, lastWritten: ReadonlyMap<string, SavedAnalysis>): [string, SavedAnalysis][] =>
  Object.entries(state.entries)
    .filter(([id, e]) => lastWritten.get(id) !== e.saved)
    .map(([id, e]) => [id, e.saved]);

export const tabLabel = ({ posting }: Analysis): string => `${posting.company} — ${posting.title}`;
