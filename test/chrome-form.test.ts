import type { ScannedTab } from '../src/adapters/page/active-tab';
import { ChromeForm, type RunInTab } from '../src/adapters/form/chrome-form';
import { PageReadError } from '../src/application/ports';

describe('ChromeForm', () => {
  it('pasa el CV a la página en base64 y devuelve el resultado', async () => {
    const run = vi.fn(async (_tabId: number, _func: unknown, args: unknown[]) => [{ key: 'id:resume', status: 'filled' }, args]) as unknown as RunInTab;
    const form = new ChromeForm(run, { get: async () => 1 } as unknown as ScannedTab);
    const [result, args] = (await form.fill([{ key: 'id:email', value: 'a@b.c' }], {
      key: 'id:resume',
      name: 'CV.pdf',
      file: new Blob(['%PDF-1']),
    })) as unknown as [unknown, unknown[]];
    expect(result).toEqual({ key: 'id:resume', status: 'filled' });
    expect(args).toEqual([[{ key: 'id:email', value: 'a@b.c' }], { key: 'id:resume', name: 'CV.pdf', base64: btoa('%PDF-1') }]);
  });

  it('si no puede entrar en la pestaña, lanza PageReadError', async () => {
    const tab = { remember: async () => 1 } as unknown as ScannedTab;
    const form = new ChromeForm(() => Promise.reject(new Error('Cannot access contents of url')), tab);
    await expect(form.scan()).rejects.toBeInstanceOf(PageReadError);
  });
});
