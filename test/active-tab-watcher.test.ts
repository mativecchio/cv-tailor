import { ChromeActiveTab, type TabEventsApi } from '../src/adapters/page/active-tab-watcher';

type Tab = { id: number; url?: string; windowId: number; active?: boolean };

/** A browser with listeners the test can fire; `get` can be held to resolve out of order. */
function browser(...open: Tab[]) {
  const tabs = new Map(open.map((t) => [t.id, t]));
  const activated = new Set<Parameters<TabEventsApi['tabs']['onActivated']['addListener']>[0]>();
  const updated = new Set<Parameters<TabEventsApi['tabs']['onUpdated']['addListener']>[0]>();
  const held: Array<() => void> = [];
  let hold = false;
  const api: TabEventsApi = {
    tabs: {
      query: async () => [...tabs.values()].filter((t) => t.windowId === 1 && t.active),
      get: (id) =>
        new Promise((resolve, reject) => {
          const answer = () => (tabs.has(id) ? resolve(tabs.get(id)!) : reject(new Error('No tab')));
          if (hold) held.push(answer);
          else answer();
        }),
      onActivated: { addListener: (l) => void activated.add(l), removeListener: (l) => void activated.delete(l) },
      onUpdated: { addListener: (l) => void updated.add(l), removeListener: (l) => void updated.delete(l) },
    },
    windows: { getCurrent: async () => ({ id: 1 }) },
  };
  return {
    api,
    activate: (id: number, windowId = 1) => activated.forEach((l) => l({ tabId: id, windowId })),
    navigate: (id: number, url: string) => {
      const tab = tabs.get(id)!;
      tab.url = url;
      updated.forEach((l) => l(id, { url }, tab));
    },
    close: (id: number) => void tabs.delete(id),
    holdLookups: () => void (hold = true),
    held,
    listeners: () => activated.size + updated.size,
  };
}

const flush = () => new Promise((r) => setTimeout(r));

async function watching(b: ReturnType<typeof browser>) {
  const urls: string[] = [];
  const stop = new ChromeActiveTab(() => b.api).watch((u) => urls.push(u));
  await flush();
  return { urls, stop };
}

describe('ChromeActiveTab', () => {
  it('reports the active tab at start and each tab the user switches to in this window', async () => {
    const b = browser({ id: 1, url: 'https://a/', windowId: 1, active: true }, { id: 2, url: 'https://b/', windowId: 1 });
    const { urls } = await watching(b);
    b.activate(2);
    await flush();
    expect(urls).toEqual(['https://a/', 'https://b/']);
  });

  it('ignores other windows and tabs whose URL Chrome hides', async () => {
    const b = browser({ id: 1, windowId: 1, active: true }, { id: 2, url: 'https://b/', windowId: 2 }, { id: 3, windowId: 1 });
    const { urls } = await watching(b);
    b.activate(2, 2);
    b.activate(3);
    await flush();
    expect(urls).toEqual([]);
  });

  it('ignores a tab closed before it could be read', async () => {
    const b = browser({ id: 1, windowId: 1, active: true }, { id: 2, url: 'https://b/', windowId: 1 });
    const { urls } = await watching(b);
    b.close(2);
    b.activate(2);
    await flush();
    expect(urls).toEqual([]);
  });

  it('drops a slower lookup of an earlier tab', async () => {
    const b = browser({ id: 1, windowId: 1, active: true }, { id: 2, url: 'https://b/', windowId: 1 }, { id: 3, url: 'https://c/', windowId: 1 });
    const { urls } = await watching(b);
    b.holdLookups();
    b.activate(2);
    b.activate(3);
    b.held[1]!();
    b.held[0]!();
    await flush();
    expect(urls).toEqual(['https://c/']);
  });

  it('reports a new page in the active tab, as when a board changes ?currentJobId=', async () => {
    const b = browser({ id: 1, url: 'https://a/?currentJobId=1', windowId: 1, active: true }, { id: 2, url: 'https://b/', windowId: 1 });
    const { urls } = await watching(b);
    b.navigate(1, 'https://a/?currentJobId=2');
    b.navigate(2, 'https://b/2');
    await flush();
    expect(urls).toEqual(['https://a/?currentJobId=1', 'https://a/?currentJobId=2']);
  });

  it('removes its listeners when unsubscribed, and a lookup still under way reports nothing', async () => {
    const b = browser({ id: 1, windowId: 1, active: true }, { id: 2, url: 'https://b/', windowId: 1 });
    const { urls, stop } = await watching(b);
    expect(b.listeners()).toBe(2);
    b.holdLookups();
    b.activate(2);
    stop();
    expect(b.listeners()).toBe(0);
    b.held[0]!();
    await flush();
    expect(urls).toEqual([]);
  });

  it('stopped before its window is known, reports nothing', async () => {
    const b = browser({ id: 1, url: 'https://a/', windowId: 1, active: true });
    const urls: string[] = [];
    new ChromeActiveTab(() => b.api).watch((u) => urls.push(u))();
    await flush();
    expect(urls).toEqual([]);
    expect(b.listeners()).toBe(0);
  });

  it('without a window to follow, reports nothing and does not throw', async () => {
    const b = browser({ id: 1, url: 'https://a/', windowId: 1, active: true }, { id: 2, url: 'https://b/', windowId: 1 });
    b.api.windows.getCurrent = () => Promise.reject(new Error('No window'));
    const { urls } = await watching(b);
    b.activate(2);
    await flush();
    expect(urls).toEqual([]);
  });
});
