import type { DownloadPort } from '../../application/ports';

/** Descarga con un enlace temporal: no necesita el permiso `downloads`. */
export class BrowserDownloader implements DownloadPort {
  save(file: Blob, fileName: string): void {
    const url = URL.createObjectURL(file);
    const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
    link.click();
    // El navegador lee el blob después del clic: revocarlo ya podría cancelar la descarga.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
