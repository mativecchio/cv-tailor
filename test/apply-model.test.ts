import type { DraftOutcome, FieldProposal, FormField } from '../src/domain/form/model';
import {
  type ApplyState,
  canRemember,
  companyWarning,
  draftable,
  draftBlocker,
  failDrafting,
  finishDrafting,
  initialState,
  invalidateDrafting,
  lengthWarning,
  markReviewed,
  mergeDrafts,
  needsAttention,
  noteText,
  type Row,
  rowId,
  startDrafting,
  stepAttention,
  toRow,
  toSavedAnswer,
  touch,
} from '../src/ui/apply/model';

const field = (key: string, extra: Partial<FormField> = {}): FormField => ({
  key, label: key, kind: 'textarea', required: false, currentValue: '', ...extra,
});
const proposal = (key: string, extra: Partial<FieldProposal> = {}, f: Partial<FormField> = {}): FieldProposal => ({
  field: field(key, f), value: '', source: null, ...extra,
});
const row = (key: string, extra: Partial<FieldProposal> = {}, f: Partial<FormField> = {}): Row => toRow(proposal(key, extra, f), null);

describe('toRow', () => {
  it('a saved answer starts selected and remembered', () => {
    const r = toRow(proposal('q', { source: 'saved', value: 'I like it' }), 'Acme');
    expect([r.selected, r.remember]).toEqual([true, true]);
  });

  it('a saved answer that names the company it was written for starts unselected', () => {
    const p = proposal('q', { source: 'saved', value: 'I love Globex', savedFor: 'Globex' });
    expect(toRow(p, 'Acme').selected).toBe(false);
    // Without an analysis the company is unknown: it still warns
    expect(toRow(p, null).selected).toBe(false);
    expect(toRow(p, 'Globex').selected).toBe(true);
  });
});

describe('canRemember', () => {
  it('accepts drafts, saved answers and empty fields, not profile facts', () => {
    expect(canRemember(row('a', { source: 'generated', value: 'x' }))).toBe(true);
    expect(canRemember(row('b', { source: 'saved', value: 'x' }))).toBe(true);
    expect(canRemember(row('c'))).toBe(true);
    expect(canRemember(row('d', { source: 'email', value: 'x' }, { kind: 'text' }))).toBe(false);
  });
});

describe('mergeDrafts', () => {
  const rows = [row('a'), row('b'), row('c'), row('d')];

  it('a draft enters unselected, without Remember, pending review', () => {
    const [a] = mergeDrafts(rows, [{ key: 'a', status: 'drafted', answer: 'Because.' }], []);
    expect(a).toMatchObject({ value: 'Because.', selected: false, remember: false, draft: { reviewed: false } });
    expect(a?.proposal).toMatchObject({ source: 'generated', value: 'Because.' });
    expect(a?.note).toBeUndefined();
  });

  it('nothing, omitted and rejected keep the value empty and set the note', () => {
    const outcomes: DraftOutcome[] = [
      { key: 'b', status: 'nothing' },
      { key: 'c', status: 'omitted' },
      { key: 'd', status: 'rejected', reason: 'invented-tech', detail: 'Kotlin' },
    ];
    const [, b, c, d] = mergeDrafts(rows, outcomes, []);
    expect([b?.value, c?.value, d?.value]).toEqual(['', '', '']);
    expect([b?.proposal.source, c?.proposal.source, d?.proposal.source]).toEqual([null, null, null]);
    expect(b?.note).toEqual({ kind: 'nothing' });
    expect(c?.note).toEqual({ kind: 'omitted' });
    expect(d?.note).toEqual({ kind: 'rejected', reason: 'invented-tech', detail: 'Kotlin' });
  });

  it('skips a row the user touched while drafting', () => {
    const [a] = mergeDrafts(rows, [{ key: 'a', status: 'drafted', answer: 'Because.' }], ['a']);
    expect(a).toBe(rows[0]);
  });

  it('never overwrites a row that already has a value or a source', () => {
    const typed = { ...row('a'), value: 'mine' };
    const saved = row('b', { source: 'saved', value: 'old' });
    const merged = mergeDrafts([typed, saved], [
      { key: 'a', status: 'drafted', answer: 'Because.' },
      { key: 'b', status: 'nothing' },
    ], []);
    expect(merged).toEqual([typed, saved]);
  });

  it('a later merge overwrites an earlier note', () => {
    const [first] = mergeDrafts([row('a')], [{ key: 'a', status: 'omitted' }], []);
    const [second] = mergeDrafts([first!], [{ key: 'a', status: 'nothing' }], []);
    expect(second?.note).toEqual({ kind: 'nothing' });
  });

  it('a draft the user cleared is not drafted again', () => {
    const [a] = mergeDrafts(rows, [{ key: 'a', status: 'drafted', answer: 'Because.' }], []);
    const cleared = { ...a!, value: '' };
    expect(draftable([cleared, row('b')]).map((r) => r.proposal.field.key)).toEqual(['b']);
  });
});

describe('drafting transitions', () => {
  const withRows: ApplyState = { ...initialState, rows: [row('a')] };
  const drafted: DraftOutcome[] = [{ key: 'a', status: 'drafted', answer: 'Because.' }];

  it('finish merges and stops drafting', () => {
    const s = finishDrafting(startDrafting(withRows), 0, drafted);
    expect(s.drafting).toBeNull();
    expect(s.rows?.[0]?.value).toBe('Because.');
  });

  it('a result from before a re-read or a new analysis is ignored', () => {
    const stale = invalidateDrafting(startDrafting(withRows));
    expect(stale.drafting).toBeNull();
    expect(finishDrafting(stale, 0, drafted)).toBe(stale);
    expect(failDrafting(stale, 0, 'boom')).toBe(stale);
  });

  it('fail shows the error and stops drafting, rows untouched', () => {
    const s = failDrafting(startDrafting(withRows), 0, 'boom');
    expect([s.drafting, s.error, s.rows]).toEqual([null, 'boom', withRows.rows]);
  });

  it('touched keys are kept out of the merge', () => {
    const s = finishDrafting(touch(startDrafting(withRows), 'a'), 0, drafted);
    expect(s.rows?.[0]?.value).toBe('');
  });

  it('touch does nothing when not drafting', () => {
    expect(touch(withRows, 'a')).toBe(withRows);
  });
});

describe('markReviewed', () => {
  it('marks a draft reviewed and leaves other rows alone', () => {
    const [a] = mergeDrafts([row('a')], [{ key: 'a', status: 'drafted', answer: 'x.' }], []);
    expect(markReviewed(a!).draft).toEqual({ reviewed: true });
    const plain = row('b');
    expect(markReviewed(plain)).toBe(plain);
  });
});

describe('draftBlocker', () => {
  it('needs an analysis and an open question', () => {
    expect(draftBlocker([row('a')], false)).toBe('Analiza la oferta para redactar respuestas.');
    expect(draftBlocker([row('a', { source: 'saved', value: 'x' })], true)).toBe('No hay preguntas abiertas que redactar.');
    expect(draftBlocker([row('a')], true)).toBeNull();
  });

  it('a textarea the user is already typing in is not draftable', () => {
    expect(draftable([{ ...row('a'), value: 'typing' }])).toEqual([]);
  });
});

describe('needsAttention', () => {
  const [draft] = mergeDrafts([row('draft')], [{ key: 'draft', status: 'drafted', answer: 'x.' }], []);
  const required = row('req', {}, { required: true, kind: 'text' });
  const resume = row('cv', { source: 'resume' }, { required: true, kind: 'file' });
  const [omitted] = mergeDrafts([row('omit')], [{ key: 'omit', status: 'omitted' }], []);
  const fine = row('fine', { source: 'email', value: 'a@b.c' }, { kind: 'text' });
  const legal = row('legal', {}, { label: 'I agree to the Privacy Policy', kind: 'multi', required: true, options: ['Yes'] });
  const rows = [draft!, required, resume, omitted!, fine, legal];

  it('lists unreviewed drafts, empty required fields, omitted questions and an unattachable CV, in row order', () => {
    expect(needsAttention(rows, null, false)).toEqual(['draft', 'req', 'cv', 'omit']);
  });

  it('a reviewed draft, a filled field and an attachable CV stop counting', () => {
    const reviewed = markReviewed(draft!);
    expect(needsAttention([reviewed, required, resume], { req: 'filled' }, true)).toEqual([]);
  });

  it('fields the page did not accept count', () => {
    expect(needsAttention([fine], { fine: 'rejected' }, false)).toEqual(['fine']);
    expect(needsAttention([fine], { fine: 'not-found' }, false)).toEqual(['fine']);
  });

  it('a required field already filled on the page does not count', () => {
    expect(needsAttention([row('x', {}, { required: true, kind: 'text', currentValue: 'there' })], null, false)).toEqual([]);
  });
});

describe('stepAttention', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];
  const attention = ['b', 'd'];

  it('starts at the first or the last', () => {
    expect(stepAttention(attention, order, null, 1)).toBe('b');
    expect(stepAttention(attention, order, null, -1)).toBe('d');
  });

  it('moves and wraps around', () => {
    expect(stepAttention(attention, order, 'b', 1)).toBe('d');
    expect(stepAttention(attention, order, 'd', 1)).toBe('b');
    expect(stepAttention(attention, order, 'b', -1)).toBe('d');
  });

  it('from a key no longer in the list, goes to the nearest one in that direction', () => {
    expect(stepAttention(attention, order, 'c', 1)).toBe('d');
    expect(stepAttention(attention, order, 'c', -1)).toBe('b');
    expect(stepAttention(attention, order, 'e', 1)).toBe('b');
  });

  it('nothing to visit → null', () => {
    expect(stepAttention([], order, 'a', 1)).toBeNull();
  });
});

describe('toSavedAnswer', () => {
  it('an unchanged saved answer keeps the company it was written for', () => {
    const r = row('Why?', { source: 'saved', value: 'Because.', savedFor: 'Globex' });
    expect(toSavedAnswer(r, 'Acme')).toEqual({ question: 'Why?', answer: 'Because.', company: 'Globex' });
  });

  it('an edited or new answer gets the current company', () => {
    const edited = { ...row('Why?', { source: 'saved', value: 'Because.', savedFor: 'Globex' }), value: 'Because Acme. ' };
    expect(toSavedAnswer(edited, 'Acme')).toEqual({ question: 'Why?', answer: 'Because Acme.', company: 'Acme' });
    expect(toSavedAnswer({ ...row('New'), value: 'x' }, 'Acme')).toEqual({ question: 'New', answer: 'x', company: 'Acme' });
  });

  it('without an analysis, no company', () => {
    expect(toSavedAnswer({ ...row('New'), value: 'x' }, null)).toEqual({ question: 'New', answer: 'x' });
  });
});

describe('row texts', () => {
  it('notes', () => {
    const [d] = mergeDrafts([row('a')], [{ key: 'a', status: 'drafted', answer: 'x.' }], []);
    expect(noteText(d!)).toMatch(/^Borrador: revísalo/);
    expect(noteText(markReviewed(d!))).toBeNull();
    expect(noteText({ ...row('a'), note: { kind: 'omitted' } })).toMatch(/^No se redactó esta pregunta/);
    expect(noteText({ ...row('a'), note: { kind: 'nothing' } })).toMatch(/^Tu perfil no tiene con qué/);
    expect(noteText({ ...row('a'), note: { kind: 'rejected', reason: 'invented-tech', detail: 'Kotlin' } })).toBe(
      'Descartado: mencionaba «Kotlin», que no está en tu perfil.',
    );
    expect(noteText({ ...row('a'), note: { kind: 'rejected', reason: 'too-long', detail: '200' } })).toBe(
      'Descartado: no cabía en los 200 caracteres que admite el campo.',
    );
  });

  it('length warning only past maxLength', () => {
    expect(lengthWarning({ ...row('a', {}, { maxLength: 5 }), value: '12345' })).toBeNull();
    expect(lengthWarning({ ...row('a', {}, { maxLength: 5 }), value: '123456' })).toBe('Tiene 6 caracteres; el campo admite 5.');
    expect(lengthWarning({ ...row('a'), value: '123456' })).toBeNull();
  });

  it('company warning follows the current text', () => {
    const r = row('a', { source: 'saved', value: 'I love Globex', savedFor: 'Globex' });
    expect(companyWarning(r, 'Acme')).toBe('Esta respuesta se escribió para Globex y la nombra: revísala antes de rellenar.');
    expect(companyWarning({ ...r, value: 'I love you' }, 'Acme')).toBeNull();
  });

  it('row ids are safe fragments', () => {
    expect(rowId(3)).toBe('fila-3');
  });
});
