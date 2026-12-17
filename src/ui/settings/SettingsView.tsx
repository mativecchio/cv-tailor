import type { SettingsDeps } from './model';
import { useSettingsViewModel } from './useSettingsViewModel';

export function SettingsView({ deps }: { deps: SettingsDeps }) {
  const vm = useSettingsViewModel(deps);
  const { state } = vm;
  if (state.loading) return <p>Cargando…</p>;

  return (
    <>
      <section>
        <h2>API key</h2>
        {state.hasApiKey ? (
          <div className="row">
            <p>API key guardada.</p>
            <button type="button" onClick={() => void vm.deleteKey()}>
              Borrar
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void vm.saveKey();
            }}
          >
            <label htmlFor="api-key">API key de Claude</label>
            <div className="row">
              <input
                id="api-key"
                type="password"
                autoComplete="off"
                value={state.keyDraft}
                onChange={(e) => vm.editKey(e.target.value)}
              />
              <button type="submit" disabled={!vm.canSaveKey}>
                Guardar
              </button>
            </div>
            <p className="hint">Se guarda sin cifrar en este navegador y solo se envía a la API de Claude.</p>
          </form>
        )}
        {state.keyError && <p role="alert">{state.keyError}</p>}
      </section>

      <section>
        <h2>Perfil</h2>
        <p>{state.profileSummary ?? 'Aún no has importado tu perfil.'}</p>
        <label htmlFor="profile-file">Importar perfil (JSON)</label>
        <input
          key={state.importCount}
          id="profile-file"
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void vm.importProfile(file);
          }}
        />
        {state.profileIssues.length > 0 && (
          <div role="alert">
            <p>{state.profileSummary ? 'No se importó el archivo. Se mantiene el perfil anterior:' : 'El perfil no es válido:'}</p>
            <ul>
              {state.profileIssues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}
