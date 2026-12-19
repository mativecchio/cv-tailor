import type { Analysis } from '../src/application/tailor-cv-for-posting';
import {
  addAnalysis,
  applyLocal,
  applyRemote,
  closeAnalysis,
  fromSaved,
  MAX_ANALYSES,
  noAnalyses,
  ordered,
  pendingWrites,
  planAnalyze,
  reanalyzed,
  type SavedAnalysis,
  selectByUrl,
  tabLabel,
} from '../src/ui/tailor/analyses';
import { posting, profile } from './fixtures';

const analysisOf = (n: number, company = `Company ${n}`): Analysis => ({
  posting: { ...posting, url: `https://jobs.example.com/${n}`, company },
  profile,
  matches: [],
  createdAt: `2026-12-19T10:00:0${n}.000Z`,
});
const id = (n: number) => `https://jobs.example.com/${n}`;
const savedOf = (n: number): SavedAnalysis => ({ analysis: analysisOf(n), draft: null, openedAt: analysisOf(n).createdAt });
const withOpen = (...ns: number[]) => ns.reduce((s, n) => addAnalysis(s, id(n), analysisOf(n)), noAnalyses);

describe('planAnalyze', () => {
  it('opens a tab for an unknown offer and redoes the tab of a known one', () => {
    const state = withOpen(1);
    expect(planAnalyze(state, id(2))).toBe('new');
    expect(planAnalyze(state, id(1))).toBe('reanalyze');
  });

  it(`refuses a new offer at ${MAX_ANALYSES} open analyses, still re-analyses a known one`, () => {
    const full = withOpen(...Array.from({ length: MAX_ANALYSES }, (_, i) => i));
    expect(planAnalyze(full, id(99))).toBe('refused');
    expect(planAnalyze(full, id(3))).toBe('reanalyze');
  });
});

describe('opening and re-analysing', () => {
  it('a new offer opens its tab and selects it', () => {
    const state = withOpen(1, 2);
    expect(ordered(state).map(([i]) => i)).toEqual([id(1), id(2)]);
    expect(state.selected).toBe(id(2));
  });

  it('re-analysing replaces the analysis, drops the draft and keeps the tab position', () => {
    const state = applyLocal(withOpen(1, 2), id(1), (e) => ({ ...e, saved: { ...e.saved, draft: {} as never } }));
    const again = { ...analysisOf(1), createdAt: '2026-12-19T11:00:00.000Z' };
    const next = applyLocal(state, id(1), reanalyzed(again));
    expect(next.entries[id(1)]!.saved).toEqual({ analysis: again, draft: null, openedAt: analysisOf(1).createdAt });
    expect(ordered(next)[0]![0]).toBe(id(1));
  });

  it('an answer for an analysis closed meanwhile is dropped, not recreated', () => {
    const state = closeAnalysis(withOpen(1, 2), id(1));
    expect(applyLocal(state, id(1), reanalyzed(analysisOf(1)))).toBe(state);
  });
});

describe('closeAnalysis', () => {
  it('selects the next tab, or the previous one when closing the last', () => {
    expect(closeAnalysis({ ...withOpen(1, 2, 3), selected: id(2) }, id(2)).selected).toBe(id(3));
    expect(closeAnalysis(withOpen(1, 2, 3), id(3)).selected).toBe(id(2));
    expect(closeAnalysis(withOpen(1), id(1))).toEqual(noAnalyses);
  });

  it('closing another tab keeps the selection', () => {
    const next = closeAnalysis(withOpen(1, 2, 3), id(1));
    expect(next.selected).toBe(id(3));
    expect(Object.keys(next.entries)).toEqual([id(2), id(3)]);
  });
});

describe('applyRemote', () => {
  it('adds or updates an analysis without moving the selection', () => {
    const next = applyRemote(withOpen(1), id(2), savedOf(2));
    expect(next.entries[id(2)]!.saved).toEqual(savedOf(2));
    expect(next.selected).toBe(id(1));
  });

  it('with nothing selected, shows the analysis another window opened', () => {
    expect(applyRemote(noAnalyses, id(2), savedOf(2)).selected).toBe(id(2));
  });

  it('a removal closes the tab and picks a neighbour', () => {
    expect(applyRemote(withOpen(1, 2), id(2), null).selected).toBe(id(1));
    const state = withOpen(1);
    expect(applyRemote(state, id(5), null)).toBe(state);
  });

  it('keeps this panel’s own error and download status', () => {
    const state = applyLocal(withOpen(1), id(1), (e) => ({ ...e, error: { message: 'x', opensSettings: false } }));
    expect(applyRemote(state, id(1), savedOf(1)).entries[id(1)]!.error?.message).toBe('x');
  });
});

describe('selection by the browser tab', () => {
  it('selects the offer’s analysis even if the fragment differs, else keeps the selection', () => {
    const state = withOpen(1, 2);
    expect(selectByUrl(state, `${id(1)}#apply`).selected).toBe(id(1));
    expect(selectByUrl(state, 'https://other.example.com/').selected).toBe(id(2));
  });

  it('on open, selects the active tab’s analysis, else the most recently opened', () => {
    const saved = { [id(2)]: savedOf(2), [id(1)]: savedOf(1) };
    expect(fromSaved(saved).selected).toBe(id(2));
    expect(fromSaved(saved, id(1)).selected).toBe(id(1));
    expect(fromSaved(saved, 'https://other.example.com/').selected).toBe(id(2));
    expect(fromSaved({})).toEqual(noAnalyses);
  });
});

describe('pendingWrites', () => {
  it('nothing to write after loading: opening the panel never writes or deletes', () => {
    const saved = { [id(1)]: savedOf(1) };
    expect(pendingWrites(fromSaved(saved), new Map(Object.entries(saved)))).toEqual([]);
  });

  it('only the analysis that changed, and again if it changes while being saved', () => {
    const state = withOpen(1, 2);
    const written = new Map(Object.entries(state.entries).map(([i, e]) => [i, e.saved]));
    const edited = applyLocal(state, id(2), (e) => ({ ...e, saved: { ...e.saved, openedAt: e.saved.openedAt } }));
    expect(pendingWrites(edited, written).map(([i]) => i)).toEqual([id(2)]);
    written.set(id(2), edited.entries[id(2)]!.saved);
    expect(pendingWrites(edited, written)).toEqual([]);
    // An edit made after the save was issued is a new object: still pending.
    const typedDuringSave = applyLocal(edited, id(2), (e) => ({ ...e, saved: { ...e.saved } }));
    expect(pendingWrites(typedDuringSave, written).map(([i]) => i)).toEqual([id(2)]);
  });

  it('an error or a download status alone writes nothing', () => {
    const state = withOpen(1);
    const written = new Map([[id(1), state.entries[id(1)]!.saved]]);
    const failed = applyLocal(state, id(1), (e) => ({ ...e, error: { message: 'x', opensSettings: false } }));
    expect(pendingWrites(failed, written)).toEqual([]);
  });
});

it('labels a tab with the company and the role', () => {
  expect(tabLabel(analysisOf(1, 'Acme'))).toBe('Acme — Senior Mobile Engineer');
});
