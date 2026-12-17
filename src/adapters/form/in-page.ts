import type { FillEntry, FillResult, FormField } from '../../domain/form/model';

/*
 * Estas funciones se ejecutan DENTRO de la página con chrome.scripting.executeScript,
 * que las serializa como texto: no pueden usar nada de fuera de su propio cuerpo.
 */

/** Campos del formulario con más campos de la página (el de candidatura). */
export function scanFormInPage(): FormField[] {
  const CONTROLS = 'input, textarea, select, [role="combobox"]';
  const SKIP_TYPES = ['hidden', 'search', 'submit', 'button', 'reset', 'image', 'password'];
  const textOf = (ids: string | null) =>
    (ids ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

  const usable = (el: Element): el is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement => {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return false;
    if (el instanceof HTMLInputElement && SKIP_TYPES.includes(el.type)) return false;
    if (el.disabled || el.name.startsWith('g-recaptcha')) return false;
    return Boolean(el.id || el.name);
  };

  const forms = [...document.querySelectorAll('form')];
  const count = (f: HTMLFormElement) => [...f.querySelectorAll(CONTROLS)].filter(usable).length;
  const form = forms.sort((a, b) => count(b) - count(a)).find((f) => count(f) > 0);
  if (!form) return [];

  const fields: FormField[] = [];
  const seen = new Set<string>();
  for (const el of form.querySelectorAll(CONTROLS)) {
    if (!usable(el)) continue;
    const key = el.id ? `id:${el.id}` : `name:${el.name}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const isInput = el instanceof HTMLInputElement;
    const isFile = isInput && el.type === 'file';
    const isChoice =
      el instanceof HTMLSelectElement || el.getAttribute('role') === 'combobox' || (isInput && ['radio', 'checkbox'].includes(el.type));
    // En los adjuntos el <label> suele decir "Attach": la etiqueta útil es la del grupo.
    const group = isFile ? el.closest('[role="group"][aria-labelledby]') : null;
    const raw = clean(
      (group && textOf(group.getAttribute('aria-labelledby'))) ||
        el.labels?.[0]?.textContent ||
        textOf(el.getAttribute('aria-labelledby')) ||
        el.getAttribute('aria-label') ||
        el.getAttribute('placeholder') ||
        el.name ||
        el.id,
    );
    const field: FormField = {
      key,
      label: raw.replace(/\s*\*\s*$/, ''),
      kind: isFile ? 'file' : isChoice ? 'choice' : el instanceof HTMLTextAreaElement ? 'textarea' : 'text',
      required: el.required || el.getAttribute('aria-required') === 'true' || /\*\s*$/.test(raw),
      currentValue: isFile ? '' : el.value,
    };
    const autocomplete = el.getAttribute('autocomplete');
    if (autocomplete && autocomplete !== 'off' && !isChoice) field.autocomplete = autocomplete;
    if (isInput && !isFile && !isChoice) field.inputType = el.type;
    fields.push(field);
  }
  return fields;
}

/**
 * Escribe los valores aprobados y adjunta el CV. Nunca envía el formulario.
 * Usa el setter nativo y lanza input/change para que React, Vue, etc. se enteren.
 */
export async function fillFormInPage(
  entries: FillEntry[],
  file: { key: string; name: string; base64: string } | null,
): Promise<FillResult[]> {
  const find = (key: string) => {
    const [kind, value = ''] = key.split(/:(.*)/s);
    return kind === 'id' ? document.getElementById(value) : document.getElementsByName(value)[0] ?? null;
  };
  const notify = (el: Element) => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur'));
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  };

  const written: Array<{ key: string; el: HTMLInputElement | HTMLTextAreaElement | null; value: string }> = [];
  for (const { key, value } of entries) {
    const el = find(key);
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
      written.push({ key, el: null, value });
      continue;
    }
    const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    el.focus();
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
    notify(el);
    written.push({ key, el, value });
  }

  let attached: boolean | null = null;
  if (file) {
    const el = find(file.key);
    if (el instanceof HTMLInputElement && el.type === 'file') {
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], file.name, { type: 'application/pdf' }));
      el.files = transfer.files;
      notify(el);
      attached = el.files?.[0]?.name === file.name;
    } else attached = false;
  }

  // La página puede reformatear o deshacer el valor al reaccionar: se comprueba después.
  await new Promise((resolve) => setTimeout(resolve, 100));
  const fileResult = (): FillResult[] => {
    if (!file) return [];
    if (attached === false) return [{ key: file.key, status: find(file.key) ? 'rejected' : 'not-found' }];
    // Muchos ATS cambian el campo por el nombre del archivo o una barra de progreso.
    const el = find(file.key);
    const kept = el instanceof HTMLInputElement && el.files?.[0]?.name === file.name;
    return [{ key: file.key, status: kept || document.body.textContent?.includes(file.name) ? 'filled' : 'unverified' }];
  };
  return [
    ...written.map(({ key, el, value }): FillResult => ({
      key,
      status: !el ? 'not-found' : el.value.trim() !== '' && (el.value === value || el.value.replace(/\D/g, '') === value.replace(/\D/g, '')) ? 'filled' : 'rejected',
    })),
    ...fileResult(),
  ];
}
