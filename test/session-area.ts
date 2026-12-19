import type { SessionArea } from '../src/adapters/storage/chrome-session-store';

type Listener = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>) => void;

/**
 * In-memory `chrome.storage.session` shared by several panels. As in Chrome, every write
 * notifies every listener, the writer's included, asynchronously and in the order applied.
 */
export function sessionArea(data: Record<string, unknown> = {}) {
  const listeners = new Set<Listener>();
  let delivery = Promise.resolve();
  const notify = (changes: Parameters<Listener>[0]) => {
    if (Object.keys(changes).length === 0) return;
    delivery = delivery.then(() => new Promise((done) => setTimeout(done))).then(() => listeners.forEach((l) => l(changes)));
  };
  const area: SessionArea & { data: typeof data; delivered: () => Promise<void> } = {
    data,
    delivered: () => delivery,
    get: async () => ({ ...data }),
    set: async (items) => {
      const changes = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { oldValue: data[k], newValue: v }]));
      Object.assign(data, items);
      notify(changes);
    },
    remove: async (key) => {
      if (!(key in data)) return;
      const oldValue = data[key];
      delete data[key];
      notify({ [key]: { oldValue } });
    },
    onChanged: { addListener: (l) => void listeners.add(l), removeListener: (l) => void listeners.delete(l) },
  };
  return area;
}
