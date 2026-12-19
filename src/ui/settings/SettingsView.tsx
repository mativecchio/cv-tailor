import { splitChoices } from '../../domain/form/model';
import type { SettingsDeps } from './model';
import { useSettingsViewModel } from './useSettingsViewModel';

type SettingsViewModel = ReturnType<typeof useSettingsViewModel>;

export function SettingsView({ deps }: { deps: SettingsDeps }) {
  const vm = useSettingsViewModel(deps);
  const { state } = vm;
  if (state.loading) return <p>Cargando…</p>;

  return (
    <>
      <section>
        <h2>Motor</h2>
        <fieldset className="plain">
          <legend className="hint">Quién adapta el CV.</legend>
          <label className="check">
            <input type="radio" name="engine" checked={state.llmEngine === 'cli'} onChange={() => void vm.setEngine('cli')} />
            <span>CLI en este ordenador (Claude Code u otra)</span>
          </label>
          <label className="check">
            <input type="radio" name="engine" checked={state.llmEngine === 'api'} onChange={() => void vm.setEngine('api')} />
            <span>API de Claude con API key (en construcción: sin probar con una oferta real)</span>
          </label>
        </fieldset>
        {state.llmEngine === 'cli' && (
          <p className="hint">
            Usa tu sesión de Claude Code (o la CLI que elijas), sin API key: gasta del plan de esa herramienta. Necesita el
            conector: en la carpeta del proyecto ejecuta <code>npm run install-host</code> una vez.
          </p>
        )}
      </section>

      {state.llmEngine === 'api' && <ApiKeySection vm={vm} />}
      <OtherSettings vm={vm} />
    </>
  );
}

function ApiKeySection({ vm }: { vm: SettingsViewModel }) {
  const { state } = vm;
  return (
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
  );
}

function OtherSettings({ vm }: { vm: SettingsViewModel }) {
  const { state } = vm;
  return (
    <>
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

      <section>
        <h2>Respuestas guardadas</h2>
        <p className="hint">Se proponen cuando otra oferta hace la misma pregunta. Se guardan desde el formulario de candidatura.</p>
        {state.answers.length === 0 ? (
          <p>No hay respuestas guardadas.</p>
        ) : (
          <ul className="answers" aria-label="Respuestas guardadas">
            {state.answers.map(({ question, answer }) => (
              <li key={question} className="row">
                <div>
                  <p>{question}</p>
                  <p className="hint">{splitChoices(answer).join(', ')}</p>
                </div>
                <button type="button" aria-label={`Borrar respuesta: ${question}`} onClick={() => void vm.deleteAnswer(question)}>
                  Borrar
                </button>
              </li>
            ))}
          </ul>
        )}
        {state.answersError && <p role="alert">{state.answersError}</p>}
      </section>

      {vm.debuggerAvailable && (
        <section>
          <h2>Modo debugger</h2>
          <label className="check">
            <input type="checkbox" checked={state.debuggerMode} onChange={(e) => void vm.setDebuggerMode(e.target.checked)} />
            <span>Modo debugger para elegir en desplegables</span>
          </label>
          <p className="hint">
            Algunos formularios, como Greenhouse, tienen desplegables que solo responden a clics reales: la extensión no
            puede elegir en ellos con su acceso normal. Con este modo se conecta a la pestaña como lo haría una herramienta
            de desarrollo, pulsa la opción que aprobaste y se desconecta. Mientras tanto, Chrome muestra «CV Tailor está
            depurando este navegador». Ese acceso permite leer y cambiar la página, por eso viene apagado y solo se usa al
            pulsar «Rellenar». Apagado, esos desplegables los eliges tú.
          </p>
        </section>
      )}
    </>
  );
}
