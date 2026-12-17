/** Ejecuta `func` dentro de la pestaña activa. Requiere `activeTab` (clic en el icono) y `scripting`. */
export async function runInActiveTab<A extends unknown[], R>(func: (...args: A) => R, args: A): Promise<Awaited<R>> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('No hay pestaña activa');
  const [injection] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args });
  if (!injection || injection.result === undefined) throw new Error('La página no devolvió nada');
  return injection.result as Awaited<R>;
}
