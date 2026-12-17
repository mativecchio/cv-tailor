import type { SessionStorePort } from '../../application/ports';
import type { KeyValueArea } from './chrome-storage';

/**
 * chrome.storage.session: en memoria, se vacía al cerrar el navegador o recargar la extensión.
 * Solo lo leen las páginas de la extensión, no los content scripts.
 */
export class ChromeSessionStore<T> implements SessionStorePort<T> {
  constructor(
    private readonly key: string,
    private readonly version: number,
    private readonly area: KeyValueArea = chrome.storage.session,
  ) {}

  async load(): Promise<T | null> {
    const stored = (await this.area.get(this.key))[this.key] as { version?: unknown; value?: T } | undefined;
    return stored?.version === this.version && stored.value !== undefined ? stored.value : null;
  }

  async save(value: T): Promise<void> {
    await this.area.set({ [this.key]: { version: this.version, value } });
  }

  async clear(): Promise<void> {
    await this.area.remove(this.key);
  }
}
