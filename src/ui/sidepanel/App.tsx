import { useState } from 'react';
import { ApplyView } from '../apply/ApplyView';
import type { ApplyDeps } from '../apply/model';
import type { SettingsDeps } from '../settings/model';
import { SettingsView } from '../settings/SettingsView';
import { type TailorDeps, toCv } from '../tailor/model';
import { TailorView } from '../tailor/TailorView';
import { useTailorViewModel } from '../tailor/useTailorViewModel';

/** Raíz del sidepanel. El estado del CV vive aquí para no perderse al abrir Ajustes. */
export function App({ deps }: { deps: SettingsDeps & TailorDeps & ApplyDeps }) {
  const [inSettings, setInSettings] = useState(false);
  const tailor = useTailorViewModel(deps);

  const { analysis, draft } = tailor.current;
  const closeSettings = () => {
    setInSettings(false);
    void tailor.refreshProfile();
  };

  return (
    <main>
      <header className="row">
        <h1>CV Tailor</h1>
        <button
          type="button"
          disabled={tailor.state.busy !== null}
          onClick={inSettings ? closeSettings : () => setInSettings(true)}
        >
          {inSettings ? 'Volver' : 'Ajustes'}
        </button>
      </header>
      {inSettings ? (
        <SettingsView deps={deps} />
      ) : (
        <>
          <TailorView vm={tailor} onOpenSettings={() => setInSettings(true)} />
          {/* Keyed by the analysis: switching offers never carries the rows read for another one. */}
          {!tailor.state.restoring && (
            <ApplyView
              key={tailor.selectedId ?? 'none'}
              deps={deps}
              context={{ analysis, cv: draft && toCv(draft.base, draft.form) }}
            />
          )}
        </>
      )}
    </main>
  );
}
