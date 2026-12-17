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
    { key: 'name:cards[b][field0]', label: 'Language Skill(s)', kind: 'custom', required: true, options: undefined },
    { key: 'name:cards[c][field0]', label: 'Which university?', kind: 'select', required: true, options: ['Other'] },
  ]);
});
