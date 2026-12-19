// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChromeStorage, type KeyValueArea } from '../src/adapters/storage/chrome-storage';
import { parseProfileJson } from '../src/adapters/storage/profile-schema';
import { SettingsView } from '../src/ui/settings/SettingsView';
import { profile } from './fixtures';

afterEach(cleanup);

function setup(initial: Record<string, unknown> = {}, overrides: Partial<KeyValueArea> = {}) {
  const data = { ...initial };
  const storage = new ChromeStorage({
    get: async (key) => (key in data ? { [key]: data[key] } : {}),
    set: async (items) => void Object.assign(data, items),
    remove: async (key) => void delete data[key],
    ...overrides,
  });
  render(<SettingsView deps={{ storage, parseProfileJson }} />);
  return { data, user: userEvent.setup() };
}
const jsonFile = (content: string) => new File([content], 'profile.json', { type: 'application/json' });

describe('Ajustes: motor', () => {
  it('por defecto usa la CLI de este ordenador y explica cómo instalar el conector', async () => {
    setup();
    expect(((await screen.findByRole('radio', { name: /CLI en este ordenador/ })) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/npm run install-host/)).not.toBeNull();
    expect(screen.queryByLabelText('API key de Claude')).toBeNull();
  });

  it('la API de Claude sigue disponible, marcada como sin probar', async () => {
    const { data, user } = setup();
    await user.click(await screen.findByRole('radio', { name: /API de Claude.*sin probar/ }));
    expect(data.llmEngine).toBe('api');
    expect(await screen.findByLabelText('API key de Claude')).not.toBeNull();
  });
});

describe('Ajustes: API key', () => {
  it('guarda la key sin espacios y no la vuelve a mostrar', async () => {
    const { data, user } = setup({ llmEngine: 'api' });
    await user.type(await screen.findByLabelText('API key de Claude'), '  sk-ant-123 ');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByText('API key guardada.');
    expect(data.apiKey).toBe('sk-ant-123');
    expect(document.body.innerHTML).not.toContain('sk-ant-123');
  });

  it('no deja guardar una key vacía', async () => {
    setup({ llmEngine: 'api' });
    expect(await screen.findByRole('button', { name: 'Guardar' })).toHaveProperty('disabled', true);
  });

  it('borra la key guardada', async () => {
    const { data, user } = setup({ apiKey: 'sk-ant-123', llmEngine: 'api' });
    await user.click(await screen.findByRole('button', { name: 'Borrar' }));
    await screen.findByLabelText('API key de Claude');
    expect(data).not.toHaveProperty('apiKey');
  });

  it('si falla el guardado, lo dice', async () => {
    const { user } = setup({ llmEngine: 'api' }, { set: async () => Promise.reject(new Error('quota')) });
    await user.type(await screen.findByLabelText('API key de Claude'), 'sk');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo guardar');
  });
});

describe('Ajustes: perfil', () => {
  it('importa un perfil y muestra el resumen', async () => {
    const { data, user } = setup();
    await screen.findByText('Aún no has importado tu perfil.');
    await user.upload(screen.getByLabelText('Importar perfil (JSON)'), jsonFile(JSON.stringify(profile)));
    await screen.findByText('Mati: 2 experiencias, 4 bullets.');
    expect(data.profile).toEqual(profile);
  });

  it('con un archivo inválido muestra cada error y conserva el perfil anterior', async () => {
    const { data, user } = setup({ profile });
    await screen.findByText(/^Mati:/);
    await user.upload(screen.getByLabelText('Importar perfil (JSON)'), jsonFile('{"name":"Otro"}'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Se mantiene el perfil anterior.*headline/);
    expect(screen.queryByText(/^Mati:/)).not.toBeNull();
    expect(data.profile).toEqual(profile);
  });

  it('se puede reintentar con el mismo archivo una vez corregido', async () => {
    const { user } = setup();
    await screen.findByText('Aún no has importado tu perfil.');
    await user.upload(screen.getByLabelText('Importar perfil (JSON)'), jsonFile('{'));
    await screen.findByRole('alert');
    expect((screen.getByLabelText('Importar perfil (JSON)') as HTMLInputElement).files).toHaveLength(0);
    await user.upload(screen.getByLabelText('Importar perfil (JSON)'), jsonFile(JSON.stringify(profile)));
    await screen.findByText(/^Mati:/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('un perfil guardado con formato antiguo pide reimportarlo', async () => {
    setup({ profile: { name: 'Mati' } });
    expect((await screen.findByRole('alert')).textContent).toContain('headline');
  });
});
