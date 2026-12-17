import { ChromeSessionStore } from '../src/adapters/storage/chrome-session-store';
import type { KeyValueArea } from '../src/adapters/storage/chrome-storage';

const memoryArea = (data: Record<string, unknown> = {}): KeyValueArea & { data: typeof data } => ({
  data,
  get: async (key) => (key in data ? { [key]: data[key] } : {}),
  set: async (items) => void Object.assign(data, items),
  remove: async (key) => void delete data[key],
});

describe('ChromeSessionStore', () => {
  it('guarda, recupera y borra', async () => {
    const area = memoryArea();
    const store = new ChromeSessionStore<{ a: number }>('work', 1, area);
    expect(await store.load()).toBeNull();
    await store.save({ a: 1 });
    expect(await store.load()).toEqual({ a: 1 });
    await store.clear();
    expect(await store.load()).toBeNull();
  });

  it('ignora lo guardado por otra versión del formato', async () => {
    const area = memoryArea();
    await new ChromeSessionStore('work', 1, area).save({ a: 1 });
    expect(await new ChromeSessionStore('work', 2, area).load()).toBeNull();
  });
});
