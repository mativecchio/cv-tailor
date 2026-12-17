import { PageReadError, type PageReaderPort } from '../../application/ports';
import { extractMainText } from './extract-main-text';

export interface TabSnapshot {
  url: string;
  title: string;
  html: string;
}

/** Copia del DOM de la pestaña activa. Requiere `activeTab` (clic en el icono) y `scripting`. */
export async function snapshotActiveTab(): Promise<TabSnapshot> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('No hay pestaña activa');
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    // Se ejecuta en la página: no puede usar nada de este módulo.
    func: () => ({ url: location.href, title: document.title, html: document.documentElement.outerHTML }),
  });
  if (!injection?.result) throw new Error('La página no devolvió contenido');
  return injection.result;
}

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
