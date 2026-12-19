import { ChromeForm } from '../src/adapters/form/chrome-form';
import { attachToScannedTab } from '../src/adapters/form/debugger-chooser';
import { ScannedTab, type TabsApi } from '../src/adapters/page/active-tab';
import { PageReadError } from '../src/application/ports';

type Tab = { id: number; url: string };

/** A browser where the user can switch tabs, close them or navigate between calls. */
function browser(...open: Tab[]) {
  const tabs = new Map(open.map((t) => [t.id, { ...t }]));
  let active = open[0]!.id;
  const api: TabsApi = {
    query: async () => [tabs.get(active)!],
    get: async (id) => {
      const tab = tabs.get(id);
      if (!tab) throw new Error(`No tab with id: ${id}`);
      return tab;
    },
  };
  return {
    api,
    activate: (id: number) => void (active = id),
    close: (id: number) => void tabs.delete(id),
    navigate: (id: number, url: string) => void (tabs.get(id)!.url = url),
  };
}

const A = { id: 1, url: 'https://boards.greenhouse.io/acme/jobs/1' };
const B = { id: 2, url: 'https://jobs.lever.co/other/2' };

function formOn(b: ReturnType<typeof browser>) {
  const run = vi.fn(async (tabId: number) => [{ key: 'id:email', status: 'filled', tabId }]);
  return { run, form: new ChromeForm(run as never, new ScannedTab(() => b.api)) };
}

describe('the form is filled on the tab that was read', () => {
  it('fills the scanned tab even after the user switched to another one', async () => {
    const b = browser(A, B);
    const { run, form } = formOn(b);
    await form.scan();
    b.activate(B.id);
    await form.fill([{ key: 'id:email', value: 'a@b.c' }], null);
    expect(run.mock.calls.map(([tabId]) => tabId)).toEqual([A.id, A.id]);
  });

  it.each([
    ['was closed', (b: ReturnType<typeof browser>) => b.close(A.id)],
    ['navigated elsewhere', (b: ReturnType<typeof browser>) => b.navigate(A.id, 'https://example.com/other')],
  ])('refuses to write when the scanned tab %s', async (_, change) => {
    const b = browser(A, B);
    const { run, form } = formOn(b);
    await form.scan();
    change(b);
    const error = await form.fill([{ key: 'id:email', value: 'a@b.c' }], null).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PageReadError);
    expect((error as PageReadError).kind).toBe('tab-changed');
    expect(run).toHaveBeenCalledTimes(1); // only the scan
  });

  it('ignores a change of fragment only', async () => {
    const b = browser(A);
    const { run, form } = formOn(b);
    await form.scan();
    b.navigate(A.id, `${A.url}#step-2`);
    await form.fill([], null);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('refuses to fill before any scan', async () => {
    const { run, form } = formOn(browser(A));
    await expect(form.fill([], null)).rejects.toMatchObject({ kind: 'tab-changed' });
    expect(run).not.toHaveBeenCalled();
  });

  it('attaches the debugger to the scanned tab, not the active one', async () => {
    const b = browser(A, B);
    const tab = new ScannedTab(() => b.api);
    await tab.remember();
    b.activate(B.id);
    const attach = vi.fn(async () => {});
    vi.stubGlobal('chrome', { debugger: { attach, sendCommand: vi.fn(), detach: vi.fn(async () => {}) } });
    try {
      await attachToScannedTab(tab);
      expect(attach).toHaveBeenCalledWith({ tabId: A.id }, '1.3');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
