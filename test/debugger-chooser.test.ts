// @vitest-environment jsdom
import { type DebuggerSession, DebuggerChooser } from '../src/adapters/form/debugger-chooser';
import { chosenValueInPage, findOptionInPage, locateInPage } from '../src/adapters/form/in-page';

// Estructura de un desplegable de Greenhouse (react-select) con el menú abierto.
const COMBO = `
<div class="select__control"><div class="select__value-container"><div class="select__single-value">No</div>
  <input id="q1" role="combobox" aria-controls="react-select-q1-listbox"></div></div>
<div id="react-select-q1-listbox" role="listbox">
  <div id="react-select-q1-option-0">Yes</div><div id="react-select-q1-option-1">No</div><div id="react-select-q1-option-2">No, but soon</div>
</div>`;

describe('funciones del modo debugger en la página', () => {
  beforeEach(() => void (document.body.innerHTML = COMBO));

  it('encuentran el desplegable, la opción exacta y lo que quedó elegido', () => {
    expect(locateInPage('id:q1')).toEqual({ x: 0, y: 0 });
    expect(locateInPage('id:nope')).toBeNull();
    expect(findOptionInPage('id:q1', 'no')).toEqual({ x: 0, y: 0 });
    expect(findOptionInPage('id:q1', 'Maybe')).toBeNull();
    expect(chosenValueInPage('id:q1')).toBe('No');
  });
});

function fakeSession(script: { locate?: unknown; option?: unknown; chosen?: string; failOn?: string }) {
  const calls: string[] = [];
  const session: DebuggerSession = {
    async send(method, params) {
      const expression = (params as { expression?: string } | undefined)?.expression ?? '';
      const tag = expression.includes('locate') ? 'locate' : expression.includes('findOption') ? 'option' : expression.includes('chosen') ? 'chosen' : '';
      calls.push(tag ? `${method}:${tag}` : method === 'Input.dispatchMouseEvent' ? `${method}:${(params as { type: string }).type}` : method);
      if (script.failOn === method) throw new Error('Detached');
      const value = tag === 'locate' ? script.locate : tag === 'option' ? script.option : tag === 'chosen' ? script.chosen : undefined;
      return { result: { value } };
    },
    detach: vi.fn(async () => {}),
  };
  return { calls, session };
}

describe('DebuggerChooser', () => {
  const point = { x: 10, y: 20 };

  it('abre el desplegable con un clic real, escribe, elige la opción y se desconecta', async () => {
    const { calls, session } = fakeSession({ locate: point, option: point, chosen: 'No' });
    const chooser = new DebuggerChooser(async () => session, 0);
    expect(await chooser.choose([{ key: 'id:q1', value: 'No' }])).toEqual([{ key: 'id:q1', status: 'filled' }]);
    expect(calls).toEqual([
      'Runtime.evaluate:locate',
      'Input.dispatchMouseEvent:mousePressed',
      'Input.dispatchMouseEvent:mouseReleased',
      'Input.insertText',
      'Runtime.evaluate:option',
      'Input.dispatchMouseEvent:mousePressed',
      'Input.dispatchMouseEvent:mouseReleased',
      'Runtime.evaluate:chosen',
    ]);
    expect(session.detach).toHaveBeenCalled();
  });

  it('si la opción no existe, cierra el menú sin elegir nada', async () => {
    const { calls, session } = fakeSession({ locate: point, option: null });
    const chooser = new DebuggerChooser(async () => session, 0);
    expect(await chooser.choose([{ key: 'id:q1', value: 'Quizás' }])).toEqual([{ key: 'id:q1', status: 'rejected' }]);
    expect(calls).toContain('Input.dispatchKeyEvent');
    expect(calls.filter((c) => c.endsWith('mousePressed'))).toHaveLength(1);
  });

  it('si el campo no está o se corta la conexión, lo indica y se desconecta igual', async () => {
    const missing = fakeSession({ locate: null });
    expect(await new DebuggerChooser(async () => missing.session, 0).choose([{ key: 'id:x', value: 'No' }])).toEqual([{ key: 'id:x', status: 'not-found' }]);
    const cut = fakeSession({ locate: point, failOn: 'Input.insertText' });
    expect(await new DebuggerChooser(async () => cut.session, 0).choose([{ key: 'id:q1', value: 'No' }])).toEqual([{ key: 'id:q1', status: 'rejected' }]);
    expect(cut.session.detach).toHaveBeenCalled();
  });
});
