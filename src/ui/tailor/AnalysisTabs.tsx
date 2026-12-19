import type { TailorViewModel } from './useTailorViewModel';

/**
 * One button per open analysis, the selected one marked with `aria-current`, and its ✕ beside it.
 * Selecting stays possible while an operation runs; closing does not.
 */
export function AnalysisTabs({ vm }: { vm: TailorViewModel }) {
  const { refocus } = vm;
  if (vm.tabs.length === 0) return null;
  return (
    <nav aria-label="Análisis abiertos">
      <ul className="analysis-tabs">
        {vm.tabs.map(({ id, label, selected }) => (
          <li key={id} className={selected ? 'selected' : undefined}>
            <button
              // Only the tab a close selected takes the focus, once: tabs mounted later do not.
              key={refocus?.id === id ? `refocus-${refocus.n}` : 'tab'}
              type="button"
              aria-current={selected ? 'true' : undefined}
              autoFocus={refocus?.id === id && !refocus.used}
              onFocus={refocus?.id === id && !refocus.used ? vm.focused : undefined}
              onClick={() => vm.select(id)}
            >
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
