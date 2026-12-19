import { ChromeForm } from '../../adapters/form/chrome-form';
import { DebuggerChooser } from '../../adapters/form/debugger-chooser';
import { BrowserDownloader } from '../../adapters/download/browser-downloader';
import { CliLLM } from '../../adapters/llm/cli-llm';
import { SelectedLLM } from '../../adapters/llm/selected-llm';
import { StoredKeyLLM } from '../../adapters/llm/stored-key-llm';
import { ChromeActiveTab } from '../../adapters/page/active-tab-watcher';
import { DomPageReader } from '../../adapters/page/dom-page-reader';
import { ChromeSessionStore } from '../../adapters/storage/chrome-session-store';
import { ChromeStorage } from '../../adapters/storage/chrome-storage';
import { parseProfileJson } from '../../adapters/storage/profile-schema';
import type { PdfRendererPort } from '../../application/ports';
import { DraftOpenAnswers } from '../../application/draft-open-answers';
import { FillApplicationForm } from '../../application/fill-application-form';
import { TailorCvForPosting } from '../../application/tailor-cv-for-posting';
import { SAVED_ANALYSIS_VERSION, type SavedAnalysis } from '../tailor/analyses';

const storage = new ChromeStorage();

/** Solo la versión `npm run build:debugger` declara el permiso: la normal no ofrece el modo. */
const debuggerBuild = chrome.runtime.getManifest().permissions?.includes('debugger') ?? false;
const debuggerMode = debuggerBuild
  ? { load: () => storage.loadDebuggerMode(), save: (on: boolean) => storage.saveDebuggerMode(on) }
  : undefined;

/** El motor de PDF pesa más de 1 MB: se carga la primera vez que hace falta. */
const pdf: PdfRendererPort = {
  async render(cv, profile) {
    const { ReactPdfRenderer } = await import('../../adapters/pdf/react-pdf-renderer');
    return new ReactPdfRenderer().render(cv, profile);
  },
};

const llm = new SelectedLLM(storage, { cli: new CliLLM(), api: new StoredKeyLLM(storage) });

/** Único punto de la UI que conoce los adapters. */
export const dependencies = {
  storage,
  parseProfileJson,
  tailor: new TailorCvForPosting({
    page: new DomPageReader(),
    llm,
    pdf,
    storage,
    downloads: new BrowserDownloader(),
  }),
  apply: new FillApplicationForm({
    form: new ChromeForm(),
    pdf,
    answers: storage,
    storage,
    ...(debuggerMode && { custom: new DebuggerChooser(), debuggerMode }),
  }),
  drafts: new DraftOpenAnswers({ llm }),
  ...(debuggerMode && { debuggerMode }),
  analyses: new ChromeSessionStore<SavedAnalysis>('analysis:', SAVED_ANALYSIS_VERSION),
  activeTab: new ChromeActiveTab(),
};
