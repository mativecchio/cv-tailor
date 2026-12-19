import type { TailorViewModel } from './useTailorViewModel';

/**
 * One button per open analysis, the selected one marked with `aria-current`, and its ✕ beside it.
 * Selecting stays possible while an operation runs; closing does not.
 */
export function AnalysisTabs({ vm }: { vm: TailorViewModel }) {
  if (vm.tabs.length === 0) return null;
  return (
    <nav aria-label="Análisis abiertos">
      <ul className="analysis-tabs">
        {vm.tabs.map(({ id, label, selected }) => (
          <li key={id} className={selected ? 'selected' : undefined}>
            <button type="button" aria-current={selected ? 'true' : undefined} onClick={() => vm.select(id)}>
              {label}
            </button>
            <button
              type="button"
              className="close"
              aria-label={`Cerrar el análisis de ${label}`}
              disabled={vm.state.busy !== null}
              onClick={() => vm.close(id)}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
