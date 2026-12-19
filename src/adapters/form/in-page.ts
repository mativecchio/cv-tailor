import type { FillEntry, FillResult, FormField } from '../../domain/form/model';

/*
 * Estas funciones se ejecutan DENTRO de la página con chrome.scripting.executeScript,
 * que las serializa como texto: no pueden usar nada de fuera de su propio cuerpo.
 */

/** Campos del formulario con más campos de la página (el de candidatura). */
export function scanFormInPage(): FormField[] {
  const CONTROLS = 'input, textarea, select, [role="combobox"]';
  const SKIP_TYPES = ['hidden', 'search', 'submit', 'button', 'reset', 'image', 'password'];
  /** Texto sin los iconos: Workable mete "SVGs not supported by this browser." en cada <svg>. */
  const text = (node: Element | null | undefined) => {
    if (!node) return '';
    const copy = node.cloneNode(true) as Element;
    copy.querySelectorAll('svg').forEach((svg) => svg.remove());
    // Teamtailor: "*" visible y "Required" solo para lectores de pantalla. Queda el "*".
    copy.querySelectorAll('.sr-only, .visually-hidden').forEach((e) => /^\s*required\.?\s*$/i.test(e.textContent ?? '') && e.remove());
    return copy.textContent ?? '';
  };
  // Un botón ("Choose file") no es parte de la etiqueta
  const textOf = (ids: string | null) =>
    (ids ?? '').split(/\s+/).map((id) => document.getElementById(id)).filter((e) => e?.getAttribute('role') !== 'button').map(text).join(' ');
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
  const optionText = (o: HTMLOptionElement) => clean(o.textContent ?? '');
  // Al final (Greenhouse, Lever) o al principio (Workable)
  const REQUIRED_MARK = /^\s*[*✱]\s*|\s*[*✱]\s*$/;
  const choiceText = (r: HTMLInputElement) => clean(r.labels?.[0] ? text(r.labels[0]) : r.value).replace(REQUIRED_MARK, '');

  const usable = (el: Element): el is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement => {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return false;
    if (el instanceof HTMLInputElement && SKIP_TYPES.includes(el.type)) return false;
    if (el.disabled || el.name.startsWith('g-recaptcha')) return false;
    // Preferencias de cookies: un diálogo cerrado o un aviso (Teamtailor, antes de pulsar «Apply»)
    if (el.closest('dialog:not([open]), [aria-label*="cookie" i]')) return false;
    // Campos de texto ocultos que rellena la propia página (Workable: city, postcode…).
    // Los botones de opción con aria-hidden sí cuentan: se dibujan con otro elemento encima.
    const choice = el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox');
    if (!choice && el.getAttribute('aria-hidden') === 'true') return false;
    // Ashby deja algún campo sin id ni name: se encuentra por su contenedor
    return Boolean(el.id || el.name || el.closest('[data-field-path]'));
  };
  const isBox = (el: Element): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === 'checkbox';
  /** Botones Sí/No con una casilla oculta debajo (Ashby). */
  const toggles = (el: Element) =>
    isBox(el) ? [...(el.parentElement?.querySelectorAll<HTMLButtonElement>(':scope > button[aria-pressed]') ?? [])] : [];
  /** Casillas de la misma pregunta: mismo name (Lever) o mismo fieldset (Ashby, cada una con su name). */
  const boxGroup = (el: HTMLInputElement, root: ParentNode) => {
    const byName = el.name ? [...root.querySelectorAll('input[type="checkbox"]')].filter((c) => isBox(c) && c.name === el.name) : [];
    if (byName.length > 1) return byName as HTMLInputElement[];
    const set = el.closest('fieldset');
    const inSet = set ? [...set.querySelectorAll('input[type="checkbox"]')].filter(isBox) : [];
    return inSet.length > 1 ? inSet : [el];
  };

  // Ashby no usa <form>: entonces vale la página entera.
  const forms = [...document.querySelectorAll('form')];
  const count = (f: ParentNode) => [...f.querySelectorAll(CONTROLS)].filter(usable).length;
  const form: ParentNode | undefined = forms.sort((a, b) => count(b) - count(a)).find((f) => count(f) > 0) ?? (count(document.body) > 0 ? document.body : undefined);
  if (!form) return [];

  // Tecnoempleo: «(Obligatorio)» en el título de una sección vale para lo que hay debajo
  const headings = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')];
  const REQUIRED_SECTION = /\((obligatorio|required)\)/i;

  const fields: FormField[] = [];
  const seen = new Set<Element>();
  for (const el of form.querySelectorAll(CONTROLS)) {
    if (!usable(el) || seen.has(el)) continue;
    const isRadio = el instanceof HTMLInputElement && el.type === 'radio';
    const yesNo = toggles(el);
    const boxes = isBox(el) && yesNo.length === 0 ? boxGroup(el, form) : [];
    const radios = isRadio
      ? [...form.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter((r) => r.name === el.name)
      : [];
    [el, ...radios, ...boxes].forEach((e) => seen.add(e));
    // Los botones de opción y las casillas de una pregunta son un solo campo
    const grouped = (isRadio && el.name !== '') || boxes.length > 1 || yesNo.length > 0;
    const sharedName = el.name !== '' && (isRadio || yesNo.length > 0 || (boxes.length > 1 && boxes.every((b) => b.name === el.name)));
    const key = sharedName
      ? `name:${el.name}`
      : el.id
        ? `id:${el.id}`
        : el.name
          ? `name:${el.name}`
          : `field:${el.closest('[data-field-path]')?.getAttribute('data-field-path')}`;

    const isInput = el instanceof HTMLInputElement;
    const isFile = isInput && el.type === 'file';
    const isSelect = el instanceof HTMLSelectElement || isRadio || yesNo.length > 0;
    const isMulti = boxes.length > 0;
    const isCustom = !isSelect && !isMulti && el.getAttribute('role') === 'combobox';
    const isChoice = isSelect || isMulti || isCustom;

    // Elemento con el texto de la pregunta: <legend>, grupo ARIA, el <label> del fieldset o del
    // contenedor del campo (Ashby) o, en Lever, .application-label
    const questionEl = (): Element | null =>
      el.closest('fieldset')?.querySelector(':scope > legend, :scope > label') ??
      el.closest('[data-field-path]')?.querySelector(':scope > label') ??
      el.closest('.application-question')?.querySelector('.application-label') ??
      null;
    const question = () =>
      text(questionEl()) ||
      textOf(el.closest('[role="group"][aria-labelledby], [role="radiogroup"][aria-labelledby]')?.getAttribute('aria-labelledby') ?? null) ||
      '';
    // Tecnoempleo: la pregunta es el texto de antes de las opciones (<b>, <p>…), sin fieldset ni grupo
    // ARIA. Se salta los <br> y las opciones de este grupo; otro control delante es el grupo anterior.
    const before = (): string => {
      const isOption = (c: Element) => c instanceof HTMLInputElement && c.type === 'radio' && c.name === el.name;
      let node: Node | null = el.labels?.[0] ?? el;
      while (node && node !== form) {
        for (let prev = node.previousSibling; prev; prev = prev.previousSibling) {
          if (prev instanceof Element) {
            const controls = [...(prev.matches(CONTROLS) ? [prev] : []), ...prev.querySelectorAll(CONTROLS)].filter(
              (c) => !(c instanceof HTMLInputElement && c.type === 'hidden'),
            );
            if (controls.some((c) => !isOption(c))) return '';
            if (controls.length === 0 && clean(text(prev))) return clean(text(prev)).replace(/^\d+\s*-\s+/, '');
          } else if (prev.nodeType === Node.TEXT_NODE && clean(prev.textContent ?? '')) {
            return clean(prev.textContent ?? '').replace(/^\d+\s*-\s+/, '');
          }
        }
        node = node.parentNode;
      }
      return '';
    };
    // Tecnoempleo: un campo de texto sin etiqueta propia, justo después de un <label> que lo explica
    const adjacent = () => {
      const prev = el.previousElementSibling;
      return prev instanceof HTMLLabelElement && !prev.htmlFor ? text(prev) : '';
    };
    // En los adjuntos el <label> suele decir "Attach", y en los botones de opción cada
    // <label> es una respuesta: ahí manda la pregunta.
    const own = () =>
      text(el.labels?.[0]) || textOf(el.getAttribute('aria-labelledby')) || el.getAttribute('aria-label') || '';
    // Lever mete dentro del <label> el campo y sus mensajes ocultos: su .application-label es más fiable
    const lever = text(el.closest('.application-question')?.querySelector('.application-label'));
    const raw = clean(
      lever ||
        (isFile || grouped ? question() || (isRadio ? before() : '') || own() : own() || question()) ||
        el.getAttribute('placeholder') ||
        (isFile || isChoice ? '' : adjacent()) ||
        el.name ||
        el.id,
    );
    const OPTIONAL_MARK = /^\s*\((optional|opcional)\)\s*|\s*\((optional|opcional)\)\s*$/i;
    // Ashby marca los obligatorios con una clase en la etiqueta de la pregunta
    const requiredClass = grouped && /(^|[\s_-])required/i.test(questionEl()?.className ?? '');
    // Teamtailor lo dice solo a los lectores de pantalla
    const requiredHidden = [el.labels?.[0], questionEl()].some((n) =>
      [...(n?.querySelectorAll('.sr-only, .visually-hidden') ?? [])].some((e) => /^\s*required\.?\s*$/i.test(e.textContent ?? '')),
    );
    const heading = headings.filter((h) => h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
    const requiredSection = REQUIRED_SECTION.test(text(heading));
    const field: FormField = {
      key,
      label: raw.replace(OPTIONAL_MARK, '').replace(REQUIRED_MARK, '').replace(OPTIONAL_MARK, ''),
      kind: isFile ? 'file' : isSelect ? 'select' : isMulti ? 'multi' : isCustom ? 'custom' : el instanceof HTMLTextAreaElement ? 'textarea' : 'text',
      required: el.required || el.getAttribute('aria-required') === 'true' || REQUIRED_MARK.test(raw) || requiredClass || requiredHidden || requiredSection,
      currentValue: isFile || isChoice ? '' : el.value,
    };
    if (el instanceof HTMLSelectElement) {
      field.currentValue = el.value === '' ? '' : optionText(el.selectedOptions[0]!);
      field.options = [...el.options].filter((o) => o.value !== '').map(optionText);
    }
    if (isRadio) {
      field.currentValue = radios.some((r) => r.checked) ? choiceText(radios.find((r) => r.checked)!) : '';
      field.options = radios.map(choiceText);
    }
    if (yesNo.length > 0) {
      field.currentValue = clean(yesNo.find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent ?? '');
      field.options = yesNo.map((b) => clean(b.textContent ?? ''));
    }
    if (isMulti) {
      // Una opción por línea, como en las respuestas
      field.currentValue = boxes.filter((b) => b.checked).map(choiceText).join('\n');
      // Hay ATS con la misma opción dos veces (Teamtailor): en el panel sale una
      field.options = [...new Set(boxes.map(choiceText))];
    }
    const autocomplete = el.getAttribute('autocomplete');
    if (autocomplete && autocomplete !== 'off' && !isChoice) field.autocomplete = autocomplete;
    if (isInput && !isFile && !isChoice) field.inputType = el.type;
    // Solo un número entero positivo: lo demás (vacío, "abc", 0) es como no tenerlo
    const maxLength = Number(el.getAttribute('maxlength'));
    if (!isFile && !isChoice && el.hasAttribute('maxlength') && Number.isInteger(maxLength) && maxLength > 0) field.maxLength = maxLength;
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
    if (kind === 'field') return document.querySelector(`[data-field-path="${value.replace(/["\\]/g, '\\$&')}"] input`);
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
    } else if (el instanceof HTMLInputElement && el.type === 'checkbox' && el.parentElement?.querySelector(':scope > button[aria-pressed]')) {
      // Sí/No con botones: solo se pulsan si no pueden enviar un formulario
      const buttons = [...el.parentElement.querySelectorAll<HTMLButtonElement>(':scope > button[aria-pressed]')];
      const button = buttons.find((b) => same(b.textContent ?? '', value));
      const safe = button !== undefined && (button.form === null || button.type === 'button');
      if (safe && button.getAttribute('aria-pressed') !== 'true') button.click();
      check(() => safe && button.getAttribute('aria-pressed') === 'true');
    } else if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      // Casillas de una pregunta: mismo name o mismo fieldset. Se marcan las elegidas y se desmarcan las demás.
      const all = [...document.querySelectorAll('input[type="checkbox"]')].filter((c): c is HTMLInputElement => c instanceof HTMLInputElement);
      const byName = el.name ? all.filter((c) => c.name === el.name) : [];
      const inSet = [...(el.closest('fieldset')?.querySelectorAll('input[type="checkbox"]') ?? [])].filter((c): c is HTMLInputElement => c instanceof HTMLInputElement);
      const boxes = byName.length > 1 ? byName : inSet.length > 1 ? inSet : [el];
      const text = (c: HTMLInputElement) => c.labels?.[0]?.textContent ?? c.value;
      const chosen = value.split('\n').map((v) => v.trim()).filter(Boolean);
      const known = chosen.every((v) => boxes.some((c) => same(text(c), v)));
      const wanted = (c: HTMLInputElement) => chosen.some((v) => same(text(c), v));
      // Teamtailor esconde las casillas y muestra un menú propio: se pulsa su opción, que
      // actualiza las dos cosas. Solo si es un botón que no envía nada.
      const visible = (c: HTMLInputElement) => {
        let node: Element | null = c;
        for (let i = 0; i < 8 && node; i++, node = node.parentElement) {
          const option = [...node.querySelectorAll<HTMLButtonElement>('button[role="menuitemcheckbox"]')].find((o) => o.dataset.value === c.value);
          if (option) return option.type === 'button' ? option : null;
        }
        return null;
      };
      // click() es lo que hace el navegador al pulsarla: cambia la casilla y lanza input/change
      if (known) boxes.forEach((c) => c.checked !== wanted(c) && (visible(c) ?? c).click());
      check(() => known && boxes.every((c) => c.checked === wanted(c)));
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
  const el =
    kind === 'field'
      ? document.querySelector(`[data-field-path="${name.replace(/["\\]/g, '\\$&')}"] input`)
      : kind === 'id'
        ? document.getElementById(name)
        : document.getElementsByName(name)[0];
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
  const el =
    kind === 'field'
      ? document.querySelector(`[data-field-path="${name.replace(/["\\]/g, '\\$&')}"] input`)
      : kind === 'id'
        ? document.getElementById(name)
        : document.getElementsByName(name)[0];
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
  const el =
    kind === 'field'
      ? document.querySelector(`[data-field-path="${name.replace(/["\\]/g, '\\$&')}"] input`)
      : kind === 'id'
        ? document.getElementById(name)
        : document.getElementsByName(name)[0];
  const control = el?.closest('.select__control, [class*="control"]') ?? el?.parentElement;
  return (control?.textContent ?? '').replace(/\s+/g, ' ').trim();
}
