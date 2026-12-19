import { type FormPort, PageReadError } from '../../application/ports';
import { runInTab, ScannedTab, scannedTab } from '../page/active-tab';
import { fillFormInPage, scanFormInPage } from './in-page';

export type RunInTab = typeof runInTab;

async function toBase64(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  // Por trozos: String.fromCharCode con millones de argumentos desborda la pila.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export class ChromeForm implements FormPort {
  constructor(
    private readonly run: RunInTab = runInTab,
    private readonly tab: ScannedTab = scannedTab,
  ) {}

  scan() {
    return this.inTab(async () => this.run(await this.tab.remember(), scanFormInPage, []));
  }

  async fill(entries: Parameters<FormPort['fill']>[0], resume: Parameters<FormPort['fill']>[1]) {
    const tabId = await this.tab.get();
    const file = resume && { key: resume.key, name: resume.name, base64: await toBase64(resume.file) };
    return this.inTab(() => this.run(tabId, fillFormInPage, [entries, file]));
  }

  private inTab<T>(operation: () => Promise<T>): Promise<T> {
    return operation().catch((cause: unknown) => {
      throw new PageReadError('no-access', 'No se puede acceder al formulario de esta pestaña', { cause });
    });
  }
}
