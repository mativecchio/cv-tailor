// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { useState } from 'react';
import { fillFormInPage, scanFormInPage } from '../src/adapters/form/in-page';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

// Estructura copiada de un formulario real de job-boards.greenhouse.io (recortado).
const GREENHOUSE = `
<form id="search"><input type="search" name="q"></form>
<form id="application-form">
  <label for="first_name">First Name<span>*</span></label>
  <input id="first_name" type="text" autocomplete="given-name" aria-required="true">
  <label for="email">Email*</label><input id="email" type="text" autocomplete="email" aria-required="true">
  <fieldset><legend>Phone</legend>
    <label id="country-label" for="country">Country</label><input id="country" role="combobox" aria-labelledby="country-label">
    <input id="iti-0__search-input" type="search" role="combobox">
    <input id="phone" type="tel" aria-label="Phone">
  </fieldset>
  <div role="group" aria-labelledby="upload-label-resume"><div id="upload-label-resume">Resume/CV</div>
    <label for="resume">Attach</label><input id="resume" type="file" accept=".pdf"></div>
  <label for="question_1">LinkedIn Profile</label><input id="question_1" type="text" value="ya puesto">
  <label id="question_2-label" for="question_2">Are you located in the UK?*</label>
  <input id="question_2" role="combobox" aria-labelledby="question_2-label"><input required type="text" tabindex="-1">
  <label for="question_3">Why us?*</label><textarea id="question_3"></textarea>
  <label for="src">How did you hear about us?</label>
  <select id="src" name="source"><option value="">Select…</option><option value="li">LinkedIn</option><option value="ref">Referral</option></select>
  <fieldset><legend>Do you need a visa? *</legend>
    <label><input type="radio" name="visa" value="1"> Yes</label>
    <label><input type="radio" name="visa" value="0" checked> No</label>
  </fieldset>
  <input type="hidden" name="token" value="x">
  <textarea id="g-recaptcha-response-1" name="g-recaptcha-response"></textarea>
  <button type="submit">Submit</button>
</form>`;

describe('scanFormInPage', () => {
  it('lista los campos del formulario de candidatura con su etiqueta', () => {
    document.body.innerHTML = GREENHOUSE;
    expect(scanFormInPage()).toEqual([
      { key: 'id:first_name', label: 'First Name', kind: 'text', required: true, currentValue: '', autocomplete: 'given-name', inputType: 'text' },
      { key: 'id:email', label: 'Email', kind: 'text', required: true, currentValue: '', autocomplete: 'email', inputType: 'text' },
      { key: 'id:country', label: 'Country', kind: 'custom', required: false, currentValue: '' },
      { key: 'id:phone', label: 'Phone', kind: 'text', required: false, currentValue: '', inputType: 'tel' },
      { key: 'id:resume', label: 'Resume/CV', kind: 'file', required: false, currentValue: '' },
      { key: 'id:question_1', label: 'LinkedIn Profile', kind: 'text', required: false, currentValue: 'ya puesto', inputType: 'text' },
      { key: 'id:question_2', label: 'Are you located in the UK?', kind: 'custom', required: true, currentValue: '' },
      { key: 'id:question_3', label: 'Why us?', kind: 'textarea', required: true, currentValue: '' },
      { key: 'id:src', label: 'How did you hear about us?', kind: 'select', required: false, currentValue: '', options: ['LinkedIn', 'Referral'] },
      { key: 'name:visa', label: 'Do you need a visa?', kind: 'select', required: true, currentValue: 'No', options: ['Yes', 'No'] },
    ]);
  });

  it('sin formulario devuelve una lista vacía', () => {
    document.body.innerHTML = '<p>Oferta</p>';
    expect(scanFormInPage()).toEqual([]);
  });

  it('ignora las preferencias de cookies: antes de pulsar «Apply» no hay formulario (Teamtailor)', () => {
    document.body.innerHTML = `<dialog aria-label="This website uses cookies" open><button>Accept all cookies</button></dialog>
      <dialog aria-label="Select which cookies you accept"><input type="checkbox" id="analytics"><label for="analytics">Analytics</label></dialog>
      <p>Oferta</p>`;
    expect(scanFormInPage()).toEqual([]);
  });

  it('quita la marca de obligatorio del texto de cada opción', () => {
    document.body.innerHTML = `<form><input type="checkbox" value="1" name="consent" id="consent">
      <label for="consent">I have read and accept the Privacy Policy.<sup>*</sup></label></form>`;
    expect(scanFormInPage()[0]).toMatchObject({ options: ['I have read and accept the Privacy Policy.'] });
  });
});

describe('fillFormInPage', () => {
  it('escribe en inputs controlados por React y lo comprueba', async () => {
    function Form() {
      const [name, setName] = useState('');
      const [why, setWhy] = useState('');
      return (
        <form>
          <input id="first_name" value={name} onChange={(e) => setName(e.target.value)} />
          <textarea id="why" value={why} onChange={(e) => setWhy(e.target.value)} />
          <output>{`${name}|${why}`}</output>
        </form>
      );
    }
    render(<Form />);
    let results;
    await act(async () => {
      results = await fillFormInPage([
        { key: 'id:first_name', value: 'Ada' },
        { key: 'id:why', value: 'Porque sí' },
        { key: 'id:missing', value: 'x' },
      ], null);
    });
    expect(results).toEqual([
      { key: 'id:first_name', status: 'filled' },
      { key: 'id:why', status: 'filled' },
      { key: 'id:missing', status: 'not-found' },
    ]);
    expect(document.querySelector('output')?.textContent).toBe('Ada|Porque sí');
  });

  it('nunca envía el formulario', async () => {
    document.body.innerHTML = GREENHOUSE;
    const submit = vi.fn((e: Event) => e.preventDefault());
    document.getElementById('application-form')!.addEventListener('submit', submit);
    const click = vi.spyOn(HTMLButtonElement.prototype, 'click');
    await fillFormInPage([{ key: 'id:first_name', value: 'Ada' }], null);
    expect(submit).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
  });
});

describe('fillFormInPage: opciones', () => {
  it('elige en selects y botones de opción controlados por React, sin distinguir mayúsculas ni acentos', async () => {
    function Form() {
      const [source, setSource] = useState('');
      const [visa, setVisa] = useState('');
      return (
        <form>
          <select id="source" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">Select…</option>
            <option value="li">LinkedIn</option>
            <option value="ref">Recomendación</option>
          </select>
          <label><input type="radio" name="visa" value="y" checked={visa === 'y'} onChange={() => setVisa('y')} /> Yes</label>
          <label><input type="radio" name="visa" value="n" checked={visa === 'n'} onChange={() => setVisa('n')} /> No</label>
          <output>{`${source}|${visa}`}</output>
        </form>
      );
    }
    render(<Form />);
    let results;
    await act(async () => {
      results = await fillFormInPage([
        { key: 'id:source', value: 'recomendacion' },
        { key: 'name:visa', value: 'No' },
        { key: 'id:source', value: 'Otra' },
      ], null);
    });
    expect(results).toEqual([
      { key: 'id:source', status: 'filled' },
      { key: 'name:visa', status: 'filled' },
      { key: 'id:source', status: 'rejected' },
    ]);
    expect(document.querySelector('output')?.textContent).toBe('ref|n');
  });
});

// Estructura copiada de un formulario real de jobs.lever.co (recortado).
const LEVER = `
<form id="application-form">
  <ul>
    <li class="application-question resume"><div class="application-label">Resume/CV<span class="required">✱</span></div>
      <div class="application-field"><a>ATTACH RESUME/CV</a><input type="file" name="resume" id="resume-upload-input"></div></li>
    <li class="application-question"><label><div class="application-label">Full name<span class="required">✱</span></div>
      <div class="application-field"><input type="text" name="name" required></div></label></li>
    <li class="application-question"><label><div class="application-label">Current location<span class="required">✱</span></div>
      <div class="application-field"><input type="text" name="location" id="location-input" required>
      <div class="dropdown-results" style="display:none">No location found. Try entering a different location</div></div></label></li>
    <li class="application-question"><label><div class="application-label">LinkedIn URL</div>
      <div class="application-field"><input type="text" name="urls[LinkedIn]"></div></label></li>
    <li class="application-question custom-question"><div class="application-label"><div class="text">Are you legally authorized to work in Spain?<span class="required">✱</span></div></div>
      <div class="application-field"><ul>
        <li><label><input type="radio" name="cards[a][field0]" value="Yes" required><span>Yes</span></label></li>
        <li><label><input type="radio" name="cards[a][field0]" value="No" required><span>No</span></label></li>
      </ul></div></li>
    <li class="application-question custom-question"><div class="application-label"><div class="text">Language Skill(s)<span class="required">✱</span></div></div>
      <div class="application-field"><ul>
        <li><label><input type="checkbox" name="cards[b][field0]" value="English" required><span>English</span></label></li>
        <li><label><input type="checkbox" name="cards[b][field0]" value="Spanish" required><span>Spanish</span></label></li>
      </ul></div></li>
    <li class="application-question custom-question"><div class="application-label"><div class="text">Which university?<span class="required">✱</span></div></div>
      <div class="application-field"><select name="cards[c][field0]" required><option value="">Click Here</option><option value="Other">Other</option></select></div></li>
  </ul>
</form>`;

it('scanFormInPage entiende las preguntas de Lever', () => {
  document.body.innerHTML = LEVER;
  expect(scanFormInPage().map(({ key, label, kind, required, options }) => ({ key, label, kind, required, options }))).toEqual([
    { key: 'id:resume-upload-input', label: 'Resume/CV', kind: 'file', required: true, options: undefined },
    { key: 'name:name', label: 'Full name', kind: 'text', required: true, options: undefined },
    { key: 'id:location-input', label: 'Current location', kind: 'text', required: true, options: undefined },
    { key: 'name:urls[LinkedIn]', label: 'LinkedIn URL', kind: 'text', required: false, options: undefined },
    { key: 'name:cards[a][field0]', label: 'Are you legally authorized to work in Spain?', kind: 'select', required: true, options: ['Yes', 'No'] },
    { key: 'name:cards[b][field0]', label: 'Language Skill(s)', kind: 'multi', required: true, options: ['English', 'Spanish'] },
    { key: 'name:cards[c][field0]', label: 'Which university?', kind: 'select', required: true, options: ['Other'] },
  ]);
});

it('fillFormInPage marca las casillas elegidas de Lever y desmarca las demás', async () => {
  document.body.innerHTML = LEVER;
  const [english, spanish] = [...document.getElementsByName('cards[b][field0]')] as HTMLInputElement[];
  english!.checked = true;
  const results = await fillFormInPage([{ key: 'name:cards[b][field0]', value: 'Spanish' }], null);
  expect([english!.checked, spanish!.checked]).toEqual([false, true]);
  expect(results).toEqual([{ key: 'name:cards[b][field0]', status: 'filled' }]);
});

it('fillFormInPage no toca las casillas si alguna opción no existe', async () => {
  document.body.innerHTML = LEVER;
  const results = await fillFormInPage([{ key: 'name:cards[b][field0]', value: 'English\nKlingon' }], null);
  expect([...document.getElementsByName('cards[b][field0]')].map((c) => (c as HTMLInputElement).checked)).toEqual([false, false]);
  expect(results).toEqual([{ key: 'name:cards[b][field0]', status: 'rejected' }]);
});

// Estructura copiada de un formulario real de jobs.ashbyhq.com (recortado, sin <form>).
const ASHBY = `
<div class="ashby-application-form">
  <div data-field-path="_systemfield_name"><label class="_required_f7cvd_91 ashby-application-form-question-title" for="_systemfield_name">Full Name</label>
    <div><input placeholder="Type here..." name="_systemfield_name" required id="_systemfield_name" type="text"></div></div>
  <div data-field-path="_systemfield_location"><label for="_systemfield_location">Location</label>
    <div><input placeholder="Start typing..." role="combobox"></div></div>
  <div data-field-path="pronouns"><fieldset><label class="ashby-application-form-question-title" for="pronouns">What pronouns should we use?</label>
    <div><input type="radio" id="e_pronouns-labeled-radio-0" name="e_pronouns"><label for="e_pronouns-labeled-radio-0">She/Her</label></div>
    <div><input type="radio" id="e_pronouns-labeled-radio-1" name="e_pronouns"><label for="e_pronouns-labeled-radio-1">They/Them</label></div>
  </fieldset></div>
  <div data-field-path="anchor"><label class="_required_f7cvd_91 ashby-application-form-question-title" for="anchor">Can you work from the office on Mondays?</label>
    <div><button type="button" aria-pressed="false" data-option="yes">Yes</button><button type="button" aria-pressed="false" data-option="no">No</button>
    <input type="checkbox" tabindex="-1" name="anchor"></div></div>
  <div data-field-path="heard"><fieldset><label class="_required_f7cvd_91 ashby-application-form-question-title" for="heard">How did you hear about us? (select all that apply)</label>
    <div><span><input type="checkbox" id="e_heard-labeled-checkbox-0" name="LinkedIn"></span><label for="e_heard-labeled-checkbox-0">LinkedIn</label></div>
    <div><span><input type="checkbox" id="e_heard-labeled-checkbox-1" name="Acme Blog"></span><label for="e_heard-labeled-checkbox-1">Acme Blog</label></div>
    <div><span><input type="checkbox" id="e_heard-labeled-checkbox-2" name="Conference or Meetup"></span><label for="e_heard-labeled-checkbox-2">Conference or Meetup</label></div>
  </fieldset></div>
  <textarea id="g-recaptcha-response-100000" name="g-recaptcha-response"></textarea>
</div>`;

/** Lo que hace el React de Ashby al pulsar Sí o No. */
function pressable() {
  for (const b of document.querySelectorAll('button[aria-pressed]')) {
    b.addEventListener('click', () => {
      b.parentElement!.querySelectorAll('button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    });
  }
}

it('scanFormInPage lee Ashby aunque no haya <form>', () => {
  document.body.innerHTML = ASHBY;
  expect(scanFormInPage().map(({ key, label, kind, required, options }) => ({ key, label, kind, required, options }))).toEqual([
    { key: 'id:_systemfield_name', label: 'Full Name', kind: 'text', required: true, options: undefined },
    // Sin id ni name: se encuentra por su contenedor
    { key: 'field:_systemfield_location', label: 'Location', kind: 'custom', required: false, options: undefined },
    { key: 'name:e_pronouns', label: 'What pronouns should we use?', kind: 'select', required: false, options: ['She/Her', 'They/Them'] },
    { key: 'name:anchor', label: 'Can you work from the office on Mondays?', kind: 'select', required: true, options: ['Yes', 'No'] },
    {
      key: 'id:e_heard-labeled-checkbox-0',
      label: 'How did you hear about us? (select all that apply)',
      kind: 'multi',
      required: true,
      options: ['LinkedIn', 'Acme Blog', 'Conference or Meetup'],
    },
  ]);
});

it('scanFormInPage da lo que ya está marcado en Ashby', () => {
  document.body.innerHTML = ASHBY;
  document.querySelector('button[data-option="no"]')!.setAttribute('aria-pressed', 'true');
  (document.getElementById('e_heard-labeled-checkbox-1') as HTMLInputElement).checked = true;
  (document.getElementById('e_heard-labeled-checkbox-2') as HTMLInputElement).checked = true;
  const values = Object.fromEntries(scanFormInPage().map((f) => [f.key, f.currentValue]));
  expect(values['name:anchor']).toBe('No');
  expect(values['id:e_heard-labeled-checkbox-0']).toBe('Acme Blog\nConference or Meetup');
});

it('fillFormInPage pulsa Sí/No y marca las casillas de un fieldset en Ashby', async () => {
  document.body.innerHTML = ASHBY;
  pressable();
  const results = await fillFormInPage(
    [
      { key: 'name:anchor', value: 'Yes' },
      { key: 'id:e_heard-labeled-checkbox-0', value: 'LinkedIn\nConference or Meetup' },
    ],
    null,
  );
  expect(document.querySelector('button[data-option="yes"]')!.getAttribute('aria-pressed')).toBe('true');
  expect([0, 1, 2].map((i) => (document.getElementById(`e_heard-labeled-checkbox-${i}`) as HTMLInputElement).checked)).toEqual([true, false, true]);
  expect(results).toEqual([
    { key: 'name:anchor', status: 'filled' },
    { key: 'id:e_heard-labeled-checkbox-0', status: 'filled' },
  ]);
});

it('fillFormInPage nunca pulsa un botón que envíe el formulario', async () => {
  document.body.innerHTML = `<form><div><button aria-pressed="false">Yes</button><button aria-pressed="false">No</button>
    <input type="checkbox" tabindex="-1" name="anchor"></div></form>`;
  const submit = vi.fn((e: Event) => e.preventDefault());
  document.querySelector('form')!.addEventListener('submit', submit);
  const results = await fillFormInPage([{ key: 'name:anchor', value: 'Yes' }], null);
  expect(submit).not.toHaveBeenCalled();
  expect(results).toEqual([{ key: 'name:anchor', status: 'rejected' }]);
});

it('scanFormInPage trata una casilla suelta como pregunta de una opción', () => {
  document.body.innerHTML = `<form><input id="a" type="text"><label><input type="checkbox" id="consent" name="consent"> I agree to the privacy policy</label></form>`;
  expect(scanFormInPage().find((f) => f.key === 'id:consent')).toMatchObject({
    label: 'I agree to the privacy policy',
    kind: 'multi',
    options: ['I agree to the privacy policy'],
  });
});

it('el modo debugger encuentra el campo de Ashby sin id ni name', async () => {
  document.body.innerHTML = ASHBY;
  const { locateInPage } = await import('../src/adapters/form/in-page');
  expect(locateInPage('field:_systemfield_location')).not.toBeNull();
});

// Estructura copiada de un formulario real de apply.workable.com (recortado).
const ICON = '<svg><desc aria-hidden="true"><p>SVGs not supported by this browser.</p></desc><use></use></svg>';
const WORKABLE = `
<form>
  <label><span><span><strong>*</strong></span><span><span id="firstname_label"><strong>First name</strong></span></span></span>
    <div><input aria-required="true" id="firstname" name="firstname" aria-labelledby="firstname_label" required type="text"></div></label>
  <label><span><span id="address_label"><strong>Address</strong></span><span> (Optional)</span><span>${ICON}</span></span>
    <div><input id="address" name="address" aria-labelledby="address_label" type="text" value="Barcelona, Spain"></div></label>
  <div style="position: absolute; width: 1px; height: 1px; overflow: hidden;"><label><input id="city" aria-hidden="true" tabindex="-1" name="city" type="text"></label></div>
  <fieldset><legend>Do you have a valid driver's license?</legend>
    <label><input type="radio" name="QA_1" value="true" aria-hidden="true"><span>YES</span></label>
    <label><input type="radio" name="QA_1" value="false" aria-hidden="true"><span>NO</span></label></fieldset>
  <label for="pref">(Optional) Personal Preferences</label><input id="pref" type="text">
  <span id="resume_label"><strong>Resume</strong></span>
  <div data-role="dropzone"><label for="input_files_input_X">${ICON}</label>
    <label tabindex="0" role="button" for="input_files_input_X" id="description_input_X">Choose file</label>
    <input data-ui="resume" tabindex="-1" id="input_files_input_X" type="file" aria-labelledby="resume_label description_input_X"></div>
</form>`;

it('scanFormInPage limpia las etiquetas de Workable', () => {
  document.body.innerHTML = WORKABLE;
  expect(scanFormInPage().map(({ key, label, kind, required }) => ({ key, label, kind, required }))).toEqual([
    { key: 'id:firstname', label: 'First name', kind: 'text', required: true },
    { key: 'id:address', label: 'Address', kind: 'text', required: false },
    { key: 'name:QA_1', label: "Do you have a valid driver's license?", kind: 'select', required: false },
    { key: 'id:pref', label: 'Personal Preferences', kind: 'text', required: false },
    { key: 'id:input_files_input_X', label: 'Resume', kind: 'file', required: false },
  ]);
});

// Estructura copiada de un formulario real de Teamtailor (recortado).
const TEAMTAILOR = `
<form id="job-application-form">
  <fieldset><legend><span>Are you based in Chicago?<sup data-asterisk="true" aria-hidden="true">*</sup><span class="sr-only">Required</span></span></legend>
    <input id="b-true" type="radio" value="true" name="candidate[answers_attributes][0][boolean]"><label for="b-true">Yes</label>
    <input id="b-false" type="radio" value="false" name="candidate[answers_attributes][0][boolean]"><label for="b-false">No</label></fieldset>
  <label for="candidate_first_name">First name<sup data-asterisk="true" aria-hidden="true">*</sup><span class="sr-only">Required</span></label>
  <input autocomplete="given-name" type="text" name="candidate[first_name]" id="candidate_first_name">
  <fieldset><legend>Which languages do you speak?</legend><div class="hidden">
    <input type="checkbox" value="1" name="candidate[answers_attributes][7][choices][]" id="c_1"><label for="c_1">Spanish</label>
    <input type="checkbox" value="7" name="candidate[answers_attributes][7][choices][]" id="c_7"><label for="c_7">English</label>
    <input type="checkbox" value="14" name="candidate[answers_attributes][7][choices][]" id="c_14"><label for="c_14">English</label></div></fieldset>
  <input name="candidate[consent_given]" type="hidden" value="0"><input type="checkbox" value="1" name="candidate[consent_given]" id="candidate_consent_given">
  <label for="candidate_consent_given"><span class="sr-only">Required.</span><p>By submitting this application, I confirm that I have read the Privacy Policy.</p></label>
</form>`;

it('scanFormInPage entiende Teamtailor: obligatorios con sr-only y opciones repetidas', () => {
  document.body.innerHTML = TEAMTAILOR;
  expect(scanFormInPage().map(({ key, label, kind, required, options }) => ({ key, label, kind, required, options }))).toEqual([
    { key: 'name:candidate[answers_attributes][0][boolean]', label: 'Are you based in Chicago?', kind: 'select', required: true, options: ['Yes', 'No'] },
    { key: 'id:candidate_first_name', label: 'First name', kind: 'text', required: true, options: undefined },
    { key: 'name:candidate[answers_attributes][7][choices][]', label: 'Which languages do you speak?', kind: 'multi', required: false, options: ['Spanish', 'English'] },
    {
      key: 'id:candidate_consent_given',
      label: 'By submitting this application, I confirm that I have read the Privacy Policy.',
      kind: 'multi',
      required: true,
      options: ['By submitting this application, I confirm that I have read the Privacy Policy.'],
    },
  ]);
});

it('fillFormInPage pulsa el menú visible de Teamtailor para que lo marcado se vea', async () => {
  document.body.innerHTML = `<form><fieldset><legend>Languages</legend>
    <div><button type="button" role="menuitemcheckbox" data-value="1" aria-checked="false">Spanish</button>
      <button type="button" role="menuitemcheckbox" data-value="7" aria-checked="false">English</button></div>
    <div class="hidden"><input type="checkbox" value="1" name="langs[]" id="c_1"><label for="c_1">Spanish</label>
      <input type="checkbox" value="7" name="langs[]" id="c_7"><label for="c_7">English</label></div></fieldset></form>`;
  // Lo que hace su controlador al pulsar una opción
  for (const b of document.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]')) {
    b.addEventListener('click', () => {
      const box = document.querySelector<HTMLInputElement>(`input[value="${b.dataset.value}"]`)!;
      box.checked = !box.checked;
      b.setAttribute('aria-checked', String(box.checked));
    });
  }
  const results = await fillFormInPage([{ key: 'name:langs[]', value: 'English' }], null);
  expect(results).toEqual([{ key: 'name:langs[]', status: 'filled' }]);
  expect(document.querySelector('[data-value="7"]')!.getAttribute('aria-checked')).toBe('true');
  expect((document.getElementById('c_1') as HTMLInputElement).checked).toBe(false);
});

it('scanFormInPage lee el maxlength de un campo de texto, si lo hay', () => {
  document.body.innerHTML = `<form>
    <label for="why">Why us?</label><textarea id="why" maxlength="500"></textarea>
    <label for="notes">Notes</label><textarea id="notes"></textarea>
    <label for="bad">Bad</label><textarea id="bad" maxlength="abc"></textarea>
    <label for="site">Website</label><input id="site" type="text" maxlength="80">
  </form>`;
  expect(Object.fromEntries(scanFormInPage().map((f) => [f.key, f.maxLength]))).toEqual({
    'id:why': 500,
    'id:notes': undefined,
    'id:bad': undefined,
    'id:site': 80,
  });
  expect(scanFormInPage().find((f) => f.key === 'id:notes')).not.toHaveProperty('maxLength');
});

// Estructura copiada de un formulario real de Tecnoempleo (enviar.php, recortado).
const TECNOEMPLEO = `<form name="enviar">
  <h3>02. Preguntas valorativas <span>(Obligatorio)</span></h3>
  <b class="fs--17">1 - Do you have at least 7 years of professional software development experience, excluding internships?</b><br>
  <label class="form-radio"><input type="radio" name="respuestas692129" value="1"><i></i> Yes</label><br>
  <label class="form-radio"><input type="radio" name="respuestas692129" value="2"><i></i> No</label><br><br>
  <b class="fs--17">2 - Do you have experience with React Native?</b><br>
  <label class="form-radio"><input type="radio" name="respuestas692130" value="1"><i></i> Yes</label><br>
  <label class="form-radio"><input type="radio" name="respuestas692130" value="2" checked><i></i> No</label><br><br>
  <label class="form-radio"><input type="radio" name="sin_pregunta" value="1"><i></i> Yes</label><br>
  <label class="form-radio"><input type="radio" name="sin_pregunta" value="2"><i></i> No</label><br><br>
  <h3>03. Carta de presentación</h3>
  <textarea id="comentarios" name="comentarios" maxlength="4000" placeholder="Carta de presentación"></textarea>
  <div id="guardar_carta"><label><input type="checkbox" name="check_plant" value="1"><i></i> Guardar como nueva - Título</label>
  <input type="text" name="plantilla_titulo" maxlength="100"></div>
</form>`;

it('scanFormInPage entiende Tecnoempleo: la pregunta antes de los radios, el label de al lado y «(Obligatorio)» en el título', () => {
  document.body.innerHTML = TECNOEMPLEO;
  expect(scanFormInPage().map(({ key, label, required, currentValue }) => ({ key, label, required, currentValue }))).toEqual([
    { key: 'name:respuestas692129', label: 'Do you have at least 7 years of professional software development experience, excluding internships?', required: true, currentValue: '' },
    { key: 'name:respuestas692130', label: 'Do you have experience with React Native?', required: true, currentValue: 'No' },
    // Sin texto antes: no toma la pregunta del grupo anterior
    { key: 'name:sin_pregunta', label: 'Yes', required: true, currentValue: '' },
    { key: 'id:comentarios', label: 'Carta de presentación', required: false, currentValue: '' },
    { key: 'name:check_plant', label: 'Guardar como nueva - Título', required: false, currentValue: '' },
    { key: 'name:plantilla_titulo', label: 'Guardar como nueva - Título', required: false, currentValue: '' },
  ]);
  expect(scanFormInPage()[0]!.options).toEqual(['Yes', 'No']);
});
