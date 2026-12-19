import { PageReadError } from '../../application/ports';
import { offerId } from '../../domain/offer';

/** Ejecuta `func` dentro de la pestaña activa. Requiere `activeTab` (clic en el icono) y `scripting`. */
export async function runInActiveTab<A extends unknown[], R>(func: (...args: A) => R, args: A): Promise<Awaited<R>> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('No hay pestaña activa');
  return runInTab(tab.id, func, args);
}

/** Runs `func` inside the given tab. */
export async function runInTab<A extends unknown[], R>(tabId: number, func: (...args: A) => R, args: A): Promise<Awaited<R>> {
  const [injection] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  if (!injection || injection.result === undefined) throw new Error('La página no devolvió nada');
  return injection.result as Awaited<R>;
}

export type TabsApi = {
  query(query: { active: boolean; currentWindow: boolean }): Promise<{ id?: number; url?: string }[]>;
  get(tabId: number): Promise<{ id?: number; url?: string }>;
};

const withoutFragment = (url: string | undefined) => (url === undefined ? undefined : offerId(url));

/**
 * The tab whose form was read. Filling and the debugger act on it, never on whichever tab is
 * active by then: with the side panel open the user can switch tabs between reading and filling.
 */
export class ScannedTab {
  private scanned: { id: number; url: string | undefined } | null = null;

  constructor(private readonly tabs: () => TabsApi = () => chrome.tabs) {}

  /** Remembers the active tab as the one being read and returns its id. */
  async remember(): Promise<number> {
    const [tab] = await this.tabs().query({ active: true, currentWindow: true });
    if (tab?.id === undefined) throw new Error('No hay pestaña activa');
    this.scanned = { id: tab.id, url: withoutFragment(tab.url) };
    return tab.id;
  }

  /** The id of the tab that was read, if it is still open on the same page. */
  async get(): Promise<number> {
    const scanned = this.scanned;
    if (!scanned) throw changed();
    // A navigation also revokes `activeTab`, which hides the URL: that reads as "changed" too.
    const tab = await this.tabs().get(scanned.id).catch(() => null);
    if (!tab || withoutFragment(tab.url) !== scanned.url) throw changed();
    return scanned.id;
  }
}

const changed = () => new PageReadError('tab-changed', 'The tab whose form was read is closed or shows another page');

/** One per side panel, shared by the form and the debugger. */
export const scannedTab = new ScannedTab();
