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
  const optionText = (o: HTMLOptionElement) => clean(o.textContent ?? '');
  const radioText = (r: HTMLInputElement) => clean(r.labels?.[0]?.textContent ?? r.value);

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
    const isRadio = el instanceof HTMLInputElement && el.type === 'radio';
    const isCheckbox = el instanceof HTMLInputElement && el.type === 'checkbox';
    // Los botones de opción y las casillas de una pregunta comparten name: son un solo campo
    const grouped = (isRadio || isCheckbox) && el.name !== '';
    const key = grouped ? `name:${el.name}` : el.id ? `id:${el.id}` : `name:${el.name}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const isInput = el instanceof HTMLInputElement;
    const isFile = isInput && el.type === 'file';
    const isSelect = el instanceof HTMLSelectElement || isRadio;
    const isCustom = !isSelect && (el.getAttribute('role') === 'combobox' || isCheckbox);
    const isChoice = isSelect || isCustom;
    const radios = isRadio
      ? [...form.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter((r) => r.name === el.name)
      : [];

    // Texto de la pregunta que contiene al campo: <legend>, grupo ARIA o, en Lever, .application-label
    const question = () =>
      el.closest('fieldset')?.querySelector('legend')?.textContent ||
      textOf(el.closest('[role="group"][aria-labelledby], [role="radiogroup"][aria-labelledby]')?.getAttribute('aria-labelledby') ?? null) ||
      el.closest('.application-question')?.querySelector('.application-label')?.textContent ||
      '';
    // En los adjuntos el <label> suele decir "Attach", y en los botones de opción cada
    // <label> es una respuesta: ahí manda la pregunta.
    const own = () =>
      el.labels?.[0]?.textContent || textOf(el.getAttribute('aria-labelledby')) || el.getAttribute('aria-label') || '';
    // Lever mete dentro del <label> el campo y sus mensajes ocultos: su .application-label es más fiable
    const lever = el.closest('.application-question')?.querySelector('.application-label')?.textContent;
    const raw = clean(
      lever ||
        (isFile || grouped ? question() || own() : own() || question()) ||
        el.getAttribute('placeholder') ||
        el.name ||
        el.id,
    );
    const REQUIRED_MARK = /\s*[*✱]\s*$/;
    const field: FormField = {
      key,
      label: raw.replace(REQUIRED_MARK, ''),
      kind: isFile ? 'file' : isSelect ? 'select' : isCustom ? 'custom' : el instanceof HTMLTextAreaElement ? 'textarea' : 'text',
      required: el.required || el.getAttribute('aria-required') === 'true' || REQUIRED_MARK.test(raw),
      currentValue: isFile
        ? ''
        : el instanceof HTMLSelectElement
          ? el.value === '' ? '' : optionText(el.selectedOptions[0]!)
          : isRadio
            ? ''
            : el.value,
    };
    if (isRadio) field.currentValue = radios.some((r) => r.checked) ? radioText(radios.find((r) => r.checked)!) : '';
    if (el instanceof HTMLSelectElement) field.options = [...el.options].filter((o) => o.value !== '').map(optionText);
    if (isRadio) field.options = radios.map(radioText);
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

  const same = (a: string, b: string) => {
    const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    return norm(a) === norm(b);
  };
  /** Una comprobación por entrada, en el mismo orden: se ejecutan cuando la página ha reaccionado. */
  const checks: Array<() => FillResult> = [];
  for (const { key, value } of entries) {
    const el = find(key);
    const check = (ok: () => boolean) => checks.push(() => ({ key, status: ok() ? 'filled' : 'rejected' }));

    if (el instanceof HTMLSelectElement) {
      const option = [...el.options].find((o) => o.value !== '' && same(o.textContent ?? '', value));
      if (option) {
        el.focus();
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(el, option.value);
        notify(el);
      }
      check(() => option !== undefined && el.value === option.value);
    } else if (el instanceof HTMLInputElement && el.type === 'radio') {
      const radios = [...document.getElementsByName(el.name)].filter((r): r is HTMLInputElement => r instanceof HTMLInputElement);
      const radio = radios.find((r) => same(r.labels?.[0]?.textContent ?? r.value, value));
      // click() en un radio es lo que hace el navegador al pulsarlo: marca y lanza input/change
      if (radio && !radio.checked) radio.click();
      check(() => radio?.checked === true);
    } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      el.focus();
      Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
      notify(el);
      // Se acepta que la página reformatee los números (teléfonos)
      check(() => el.value.trim() !== '' && (el.value === value || el.value.replace(/\D/g, '') === value.replace(/\D/g, '')));
    } else checks.push(() => ({ key, status: 'not-found' }));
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
  return [...checks.map((c) => c()), ...fileResult()];
}

/*
 * Modo debugger. Se evalúan en la página con Runtime.evaluate: tampoco pueden usar
 * nada de fuera de su cuerpo. Devuelven coordenadas para que los clics sean reales.
 */

/** Centro del desplegable, tras llevarlo a la vista; null si no está. */
export function locateInPage(key: string): { x: number; y: number } | null {
  const [kind, name = ''] = key.split(/:(.*)/s);
  const el = kind === 'id' ? document.getElementById(name) : document.getElementsByName(name)[0];
  if (!el) return null;
  // El <input> de estos desplegables puede medir 3 px: se pulsa el control entero.
  const target = el.closest('.select__control, [class*="control"]') ?? el;
  // 'instant': con scroll suave, la posición se mediría antes de llegar.
  target.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  const r = target.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Centro de la opción cuyo texto coincide exactamente (sin mayúsculas ni acentos); null si no hay. */
export function findOptionInPage(key: string, value: string): { x: number; y: number } | null {
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const [kind, name = ''] = key.split(/:(.*)/s);
  const el = kind === 'id' ? document.getElementById(name) : document.getElementsByName(name)[0];
  const listbox = el && document.getElementById(el.getAttribute('aria-controls') ?? '');
  if (!listbox) return null;
  const option = [...listbox.querySelectorAll('[role="option"], [id*="-option-"]')].find((o) => norm(o.textContent ?? '') === norm(value));
  if (!option) return null;
  option.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  const r = option.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Texto que muestra el desplegable después de elegir. */
export function chosenValueInPage(key: string): string {
  const [kind, name = ''] = key.split(/:(.*)/s);
  const el = kind === 'id' ? document.getElementById(name) : document.getElementsByName(name)[0];
  const control = el?.closest('.select__control, [class*="control"]') ?? el?.parentElement;
  return (control?.textContent ?? '').replace(/\s+/g, ' ').trim();
}
