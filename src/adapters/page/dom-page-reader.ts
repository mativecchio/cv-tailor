import { PageReadError, type PageReaderPort } from '../../application/ports';
import { runInActiveTab } from './active-tab';
import { extractMainText } from './extract-main-text';

export interface TabSnapshot {
  url: string;
  title: string;
  html: string;
}

/** Copia del DOM de la pestaña activa. */
export const snapshotActiveTab = (): Promise<TabSnapshot> =>
  // Se ejecuta en la página: no puede usar nada de este módulo.
  runInActiveTab(() => ({ url: location.href, title: document.title, html: document.documentElement.outerHTML }), []);

export class DomPageReader implements PageReaderPort {
  constructor(private readonly snapshot: () => Promise<TabSnapshot> = snapshotActiveTab) {}

  async readCurrentPage() {
    const { url, title, html } = await this.snapshot().catch((cause: unknown) => {
      throw new PageReadError('no-access', 'No se puede leer esta pestaña', { cause });
    });
    const text = extractMainText(new DOMParser().parseFromString(html, 'text/html'));
    if (!text) throw new PageReadError('empty', 'La página no tiene texto legible');
    return { url, title, text };
  }
}
