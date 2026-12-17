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
  <select name="source"><option>LinkedIn</option></select>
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
      { key: 'id:country', label: 'Country', kind: 'choice', required: false, currentValue: '' },
      { key: 'id:phone', label: 'Phone', kind: 'text', required: false, currentValue: '', inputType: 'tel' },
      { key: 'id:resume', label: 'Resume/CV', kind: 'file', required: false, currentValue: '' },
      { key: 'id:question_1', label: 'LinkedIn Profile', kind: 'text', required: false, currentValue: 'ya puesto', inputType: 'text' },
      { key: 'id:question_2', label: 'Are you located in the UK?', kind: 'choice', required: true, currentValue: '' },
      { key: 'id:question_3', label: 'Why us?', kind: 'textarea', required: true, currentValue: '' },
      { key: 'name:source', label: 'source', kind: 'choice', required: false, currentValue: 'LinkedIn' },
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
