import type { KeyedSessionStorePort } from '../../application/ports';

type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;

/** What the store needs from `chrome.storage.session`: read everything and hear every change. */
export interface SessionArea {
  get(keys: null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
  onChanged: { addListener(listener: (changes: Changes) => void): void; removeListener(listener: (changes: Changes) => void): void };
}

interface StoredRecord {
  version: number;
  /** The panel that wrote it, and its write number: tells this panel's own echoes apart. */
  writer: string;
  seq: number;
  value: unknown;
}

const asRecord = (raw: unknown): StoredRecord | null =>
  typeof raw === 'object' && raw !== null && 'value' in raw && 'version' in raw ? (raw as StoredRecord) : null;

/**
 * chrome.storage.session, one key per entry (`<prefix><id>`): in memory, emptied when the browser
 * closes or the extension reloads. Only extension pages read it, never content scripts.
 *
 * Panels of other windows write the same keys with nothing ordering them: the last write wins.
 * Change events arrive in the order storage applied the writes, so while one of this panel's
 * writes to an entry has not come back as an event, any other change to that entry was applied
 * before it and is superseded by it: it is not reported, or the panel would show an older value.
 */
export class ChromeSessionStore<T> implements KeyedSessionStorePort<T> {
  private seq = 0;
  /** Per id, this panel's writes whose change event has not arrived yet. */
  private readonly unconfirmed = new Map<string, Set<number>>();

  constructor(
    private readonly prefix: string,
    private readonly version: number,
    private readonly area: SessionArea = chrome.storage.session,
    private readonly writer: string = crypto.randomUUID(),
  ) {}

  async loadAll(): Promise<Record<string, T>> {
    const all = await this.area.get(null);
    const entries: Record<string, T> = {};
    for (const [key, raw] of Object.entries(all)) {
      const value = this.valueOf(key, raw);
      if (value !== undefined) entries[key.slice(this.prefix.length)] = value;
    }
    return entries;
  }

  async save(id: string, value: T): Promise<void> {
    const seq = ++this.seq;
    this.unconfirmed.set(id, (this.unconfirmed.get(id) ?? new Set()).add(seq));
    const record: StoredRecord = { version: this.version, writer: this.writer, seq, value };
    await this.area.set({ [this.prefix + id]: record }).catch((e: unknown) => {
      // A failed write sends no event: stop waiting for it, but not for earlier ones still on their way.
      this.confirm(id, (s) => s === seq);
      throw e;
    });
  }

  async remove(id: string): Promise<void> {
    this.unconfirmed.delete(id);
    await this.area.remove(this.prefix + id);
  }

  watch(onChange: (id: string, value: T | null) => void): () => void {
    const listener = (changes: Changes) => {
      for (const [key, { newValue }] of Object.entries(changes)) {
        if (!key.startsWith(this.prefix)) continue;
        const id = key.slice(this.prefix.length);
        const record = asRecord(newValue);
        if (record?.writer === this.writer) {
          // Events arrive in write order: this one confirms every earlier write too.
          this.confirm(id, (s) => s <= record.seq);
          continue;
        }
        if (this.unconfirmed.has(id)) continue;
        if (newValue === undefined) onChange(id, null);
        else {
          // Another format (an older version of the extension) is ignored, as on load.
          const value = this.valueOf(key, newValue);
          if (value !== undefined) onChange(id, value);
        }
      }
    };
    this.area.onChanged.addListener(listener);
    return () => this.area.onChanged.removeListener(listener);
  }

  private confirm(id: string, confirmed: (seq: number) => boolean) {
    const pending = this.unconfirmed.get(id);
    if (!pending) return;
    for (const seq of pending) if (confirmed(seq)) pending.delete(seq);
    if (pending.size === 0) this.unconfirmed.delete(id);
  }

  private valueOf(key: string, raw: unknown): T | undefined {
    const record = asRecord(raw);
    return key.startsWith(this.prefix) && record?.version === this.version ? (record.value as T) : undefined;
  }
}
