import { useState } from 'react';
import type { TailorViewModel } from './useTailorViewModel';

/**
 * One button per open analysis, the selected one marked with `aria-current`, and its ✕ beside it.
 * Selecting stays possible while an operation runs; closing does not.
 */
export function AnalysisTabs({ vm }: { vm: TailorViewModel }) {
  // Closing removes the focused ✕: the tabs are mounted again and the selected one takes the focus.
  const [closes, setCloses] = useState(0);
  if (vm.tabs.length === 0) return null;
  return (
    <nav aria-label="Análisis abiertos">
      <ul className="analysis-tabs">
        {vm.tabs.map(({ id, label, selected }) => (
          <li key={id} className={selected ? 'selected' : undefined}>
            <button
              key={closes}
              type="button"
              aria-current={selected ? 'true' : undefined}
              autoFocus={closes > 0 && selected}
              onClick={() => vm.select(id)}
            >
              {label}
            </button>
            <button
              type="button"
              className="close"
              aria-label={`Cerrar el análisis de ${label}`}
              disabled={vm.state.busy !== null}
              onClick={() => {
                vm.close(id);
                setCloses((n) => n + 1);
              }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
