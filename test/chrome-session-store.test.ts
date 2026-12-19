import { ChromeSessionStore } from '../src/adapters/storage/chrome-session-store';
import { sessionArea } from './session-area';

const storeOn = (area: ReturnType<typeof sessionArea>, writer: string, version = 2) =>
  new ChromeSessionStore<{ v: number }>('analysis:', version, area, writer);

/** A panel: its store and what it last heard from the others, by id. */
function panel(area: ReturnType<typeof sessionArea>, writer: string) {
  const store = storeOn(area, writer);
  const heard = new Map<string, { v: number } | null>();
  const stop = store.watch((id, value) => heard.set(id, value));
  return { store, heard, stop };
}

describe('ChromeSessionStore', () => {
  it('saves, loads and removes each entry under its own key', async () => {
    const area = sessionArea();
    const store = storeOn(area, 'p1');
    await store.save('a', { v: 1 });
    await store.save('b', { v: 2 });
    const b = JSON.stringify(area.data['analysis:b']);
    await store.save('a', { v: 3 });
    expect(JSON.stringify(area.data['analysis:b'])).toBe(b);
    expect(await store.loadAll()).toEqual({ a: { v: 3 }, b: { v: 2 } });
    await store.remove('a');
    expect(await store.loadAll()).toEqual({ b: { v: 2 } });
  });

  it('leaves out other keys, other versions and records without a value', async () => {
    const area = sessionArea({
      work: { version: 1, value: { analysis: {} } },
      'analysis:old': { version: 1, writer: 'x', seq: 1, value: { v: 1 } },
      'analysis:broken': { version: 2 },
      'analysis:ok': { version: 2, writer: 'x', seq: 1, value: { v: 2 } },
    });
    expect(await storeOn(area, 'p1').loadAll()).toEqual({ ok: { v: 2 } });
    expect(area.data.work).toBeDefined();
  });

  it('reports what another panel saves and removes, not its own writes', async () => {
    const area = sessionArea();
    const p1 = panel(area, 'p1');
    const p2 = panel(area, 'p2');
    await p1.store.save('a', { v: 1 });
    await area.delivered();
    expect(p2.heard.get('a')).toEqual({ v: 1 });
    expect(p1.heard.has('a')).toBe(false);
    await p1.store.remove('a');
    await area.delivered();
    expect(p2.heard.get('a')).toBeNull();
  });

  it('two panels writing in turn: each ends on the value storage holds', async () => {
    const area = sessionArea();
    const p1 = panel(area, 'p1');
    const p2 = panel(area, 'p2');
    // P1 v1, P2 v2, P1 v3, all before any event is delivered.
    await p1.store.save('a', { v: 1 });
    await p2.store.save('a', { v: 2 });
    await p1.store.save('a', { v: 3 });
    await area.delivered();
    expect((await p1.store.loadAll()).a).toEqual({ v: 3 });
    // P1 never heard v2, which v3 superseded; P2 ends on v3.
    expect(p1.heard.has('a')).toBe(false);
    expect(p2.heard.get('a')).toEqual({ v: 3 });
  });

  it('another panel removing an entry this one wrote last is reported', async () => {
    const area = sessionArea();
    const p1 = panel(area, 'p1');
    const p2 = panel(area, 'p2');
    await p1.store.save('a', { v: 1 });
    await area.delivered();
    await p2.store.remove('a');
    await area.delivered();
    expect(p1.heard.get('a')).toBeNull();
  });

  it('a failed save does not keep hiding the other panels’ changes', async () => {
    const area = sessionArea();
    const p1 = panel(area, 'p1');
    const p2 = panel(area, 'p2');
    const set = area.set;
    area.set = () => Promise.reject(new Error('quota'));
    await expect(p1.store.save('a', { v: 1 })).rejects.toThrow('quota');
    area.set = set;
    await p2.store.save('a', { v: 2 });
    await area.delivered();
    expect(p1.heard.get('a')).toEqual({ v: 2 });
  });

  it('a failed save does not reveal another panel’s change that an earlier save of this one superseded', async () => {
    const area = sessionArea();
    const p1 = panel(area, 'p1');
    const p2 = panel(area, 'p2');
    await p2.store.save('a', { v: 2 });
    await p1.store.save('a', { v: 1 });
    const set = area.set;
    area.set = () => Promise.reject(new Error('quota'));
    await expect(p1.store.save('a', { v: 3 })).rejects.toThrow('quota');
    area.set = set;
    await area.delivered();
    // Storage holds P1's v1, applied after P2's v2: P1 must not take on v2.
    expect((await p1.store.loadAll()).a).toEqual({ v: 1 });
    expect(p1.heard.has('a')).toBe(false);
  });

  it('ignores changes of another format and stops reporting once unsubscribed', async () => {
    const area = sessionArea();
    const p1 = panel(area, 'p1');
    await storeOn(area, 'old', 1).save('a', { v: 1 });
    await area.set({ other: 1 });
    await area.delivered();
    expect(p1.heard.size).toBe(0);
    p1.stop();
    await storeOn(area, 'p2').save('b', { v: 2 });
    await area.delivered();
    expect(p1.heard.size).toBe(0);
  });
});
