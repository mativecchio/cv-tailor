import { ChromeForm } from '../../adapters/form/chrome-form';
import { BrowserDownloader } from '../../adapters/download/browser-downloader';
import { StoredKeyLLM } from '../../adapters/llm/stored-key-llm';
import { DomPageReader } from '../../adapters/page/dom-page-reader';
import { ChromeSessionStore } from '../../adapters/storage/chrome-session-store';
import { ChromeStorage } from '../../adapters/storage/chrome-storage';
import { parseProfileJson } from '../../adapters/storage/profile-schema';
import type { PdfRendererPort } from '../../application/ports';
import { FillApplicationForm } from '../../application/fill-application-form';
import { TailorCvForPosting } from '../../application/tailor-cv-for-posting';
import { SAVED_WORK_VERSION, type SavedWork } from '../tailor/model';

const storage = new ChromeStorage();

/** El motor de PDF pesa más de 1 MB: se carga la primera vez que hace falta. */
const pdf: PdfRendererPort = {
  async render(cv, profile) {
    const { ReactPdfRenderer } = await import('../../adapters/pdf/react-pdf-renderer');
    return new ReactPdfRenderer().render(cv, profile);
  },
};

/** Único punto de la UI que conoce los adapters. */
export const dependencies = {
  storage,
  parseProfileJson,
  tailor: new TailorCvForPosting({
    page: new DomPageReader(),
    llm: new StoredKeyLLM(storage),
    pdf,
    storage,
    downloads: new BrowserDownloader(),
  }),
  apply: new FillApplicationForm({ form: new ChromeForm(), pdf, answers: storage }),
  session: new ChromeSessionStore<SavedWork>('work', SAVED_WORK_VERSION),
};
