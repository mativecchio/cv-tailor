import type { FillEntry, FillResult } from '../../domain/form/model';
import { chosenValueInPage, findOptionInPage, locateInPage } from './in-page';

export interface DebuggerSession {
  send(method: string, params?: object): Promise<unknown>;
  detach(): Promise<void>;
}

/** Se conecta a la pestaña activa. Chrome muestra "está depurando este navegador" mientras dure. */
export async function attachToActiveTab(): Promise<DebuggerSession> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('No hay pestaña activa');
  const target = { tabId: tab.id };
  await chrome.debugger.attach(target, '1.3');
  return {
    send: (method, params) => chrome.debugger.sendCommand(target, method, params),
    detach: () => chrome.debugger.detach(target).catch(() => {}),
  };
}

type Point = { x: number; y: number };
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Elige opciones en desplegables propios del ATS con eventos reales (Chrome DevTools Protocol).
 * Solo actúa sobre las entradas que el usuario aprobó, y nunca envía el formulario.
 */
export class DebuggerChooser {
  constructor(
    private readonly attach: () => Promise<DebuggerSession> = attachToActiveTab,
    /** Espera a que la página reaccione entre pasos. */
    private readonly delayMs = 250,
  ) {}

  async choose(entries: FillEntry[]): Promise<FillResult[]> {
    if (entries.length === 0) return [];
    const session = await this.attach();
    try {
      const results: FillResult[] = [];
      for (const entry of entries) results.push(await this.chooseOne(session, entry).catch(() => ({ key: entry.key, status: 'rejected' as const })));
      return results;
    } finally {
      await session.detach();
    }
  }

  private async chooseOne(session: DebuggerSession, { key, value }: FillEntry): Promise<FillResult> {
    const run = async <T>(tag: string, fn: (...args: string[]) => T, ...args: string[]): Promise<T> => {
      const expression = `/*${tag}*/(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(',')})`;
      const reply = (await session.send('Runtime.evaluate', { expression, returnByValue: true })) as { result?: { value?: T } };
      return reply.result?.value as T;
    };
    const click = async ({ x, y }: Point) => {
      for (const type of ['mousePressed', 'mouseReleased'])
        await session.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    };
    const wait = () => new Promise((resolve) => setTimeout(resolve, this.delayMs));

    const field = await run('locate', locateInPage, key);
    if (!field) return { key, status: 'not-found' };
    await click(field);
    await wait();
    // Escribir filtra las opciones: la buscada queda a la vista aunque la lista sea larga
    await session.send('Input.insertText', { text: value });
    await wait();
    const option = await run('findOption', findOptionInPage, key, value);
    if (!option) {
      await session.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      return { key, status: 'rejected' };
    }
    await click(option);
    await wait();
    const chosen = await run('chosen', chosenValueInPage, key);
    return { key, status: norm(chosen ?? '').includes(norm(value)) ? 'filled' : 'rejected' };
  }
}
