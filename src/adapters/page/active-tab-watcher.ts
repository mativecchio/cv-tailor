import type { ActiveTabPort } from '../../application/ports';

type Event<L> = { addListener(listener: L): void; removeListener(listener: L): void };
type Tab = { url?: string; active?: boolean; windowId?: number };
type Activated = (info: { tabId: number; windowId: number }) => void;
type Updated = (tabId: number, change: { url?: string }, tab: Tab) => void;

/** What the watcher needs from `chrome.tabs` and `chrome.windows`. */
export type TabEventsApi = {
  tabs: {
    query(query: { active: boolean; currentWindow: boolean }): Promise<Tab[]>;
    get(tabId: number): Promise<Tab>;
    onActivated: Event<Activated>;
    onUpdated: Event<Updated>;
  };
  windows: { getCurrent(): Promise<{ id?: number }> };
};

/**
 * Tells the panel the URL of its window's active tab when the user switches tab or the tab
 * changes page. Without the `tabs` permission Chrome shows the URL only of tabs where the icon
 * was clicked and that have not navigated since: for the others nothing is reported, on purpose.
 */
export class ChromeActiveTab implements ActiveTabPort {
  constructor(private readonly api: () => TabEventsApi = () => ({ tabs: chrome.tabs, windows: chrome.windows })) {}

  watch(onUrl: (url: string) => void): () => void {
    const { tabs, windows } = this.api();
    let windowId: number | undefined;
    let stopped = false;
    // Only the latest event counts: a slower lookup of an earlier tab is dropped.
    let latest = 0;
    const report = (lookup: Promise<Tab | undefined>) => {
      const n = ++latest;
      void lookup.then(
        (tab) => !stopped && n === latest && tab?.url && onUrl(tab.url),
        () => {}, // the tab closed meanwhile
      );
    };

    const onActivated: Activated = (info) => {
      if (windowId !== undefined && info.windowId === windowId) report(tabs.get(info.tabId));
    };
    const onUpdated: Updated = (_, change, tab) => {
      if (windowId !== undefined && tab.windowId === windowId && tab.active && change.url) report(Promise.resolve(tab));
    };
    tabs.onActivated.addListener(onActivated);
    tabs.onUpdated.addListener(onUpdated);
    void windows.getCurrent().then(
      (w) => {
        if (stopped) return;
        windowId = w.id;
        report(tabs.query({ active: true, currentWindow: true }).then(([tab]) => tab));
      },
      () => {}, // no window: the panel works without following the tabs
    );
    return () => {
      stopped = true;
      tabs.onActivated.removeListener(onActivated);
      tabs.onUpdated.removeListener(onUpdated);
    };
  }
}
