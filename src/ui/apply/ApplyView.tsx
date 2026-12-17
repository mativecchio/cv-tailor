import { cvFileName } from '../../domain/cv/cv-file-name';
import { type ApplyContext, type ApplyDeps, isEditable, isResume, RESULT_LABEL, type Row } from './model';
import { useApplyViewModel } from './useApplyViewModel';

export function ApplyView({ deps, context }: { deps: ApplyDeps; context: ApplyContext }) {
  const vm = useApplyViewModel(deps, context);
  const { busy, error, rows, results } = vm.state;
  const { profile, posting } = context.analysis;
  const fileName = cvFileName(profile.name, posting.company);
  const count = vm.toFill.length;

  return (
    <section>
      <h2>Formulario de candidatura</h2>
      <p className="hint">Abre el formulario en esta pestaña. Rellena solo lo que marques y nunca lo envía.</p>
      <fieldset className="plain" disabled={busy !== null}>
        <button type="button" onClick={() => void vm.read()}>
          {rows ? 'Volver a leer el formulario' : 'Leer formulario'}
        </button>
        {rows?.length === 0 && <p>No encuentro un formulario en esta pestaña.</p>}

        {rows && rows.length > 0 && (
          <>
            {rows.filter((r) => isEditable(r) || isResume(r)).map((row) => (
              <FieldRow key={row.proposal.field.key} row={row} vm={vm} fileName={fileName} result={results?.[row.proposal.field.key]} />
            ))}
            {vm.manual.length > 0 && (
              <>
                <h3>Rellénalos tú en el formulario</h3>
                <ul aria-label="Rellénalos tú en el formulario">
                  {vm.manual.map((r) => (
                    <li key={r.proposal.field.key}>
                      {r.proposal.field.label}
                      {r.proposal.field.required && ' *'}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <button type="button" className="primary" disabled={count === 0} onClick={() => void vm.fill()}>
              Rellenar {count} {count === 1 ? 'campo' : 'campos'}
            </button>
          </>
        )}
      </fieldset>
      <div className="feedback">
        {busy && <p role="status">{busy === 'reading' ? 'Leyendo el formulario…' : 'Rellenando…'}</p>}
        {results && <p role="status">Revisa el formulario y envíalo tú: CV Tailor nunca lo envía.</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </section>
  );
}

function FieldRow({ row, vm, fileName, result }: { row: Row; vm: ReturnType<typeof useApplyViewModel>; fileName: string; result: string | undefined }) {
  const { key, label, required, kind } = row.proposal.field;
  const id = `fill-${key}`;
  const disabled = isResume(row) && !vm.canAttach;
  return (
    <div role="group" aria-label={label} className="fill-row">
      <label className="check">
        <input type="checkbox" aria-label={`Rellenar ${label}`} checked={row.selected && !disabled} disabled={disabled} onChange={(e) => vm.toggle(key, e.target.checked)} />
        <span>
          {label}
          {required && ' *'}
        </span>
      </label>
      {isResume(row) ? (
        <p className="hint">
          {vm.canAttach
            ? `Adjunta tu CV adaptado: ${fileName}. Algunos formularios lo suben en cuanto se adjunta, antes de enviar.`
            : 'Genera el CV para adjuntarlo.'}
        </p>
      ) : kind === 'textarea' ? (
        <textarea id={id} aria-label={label} value={row.value} onChange={(e) => vm.edit(key, e.target.value)} />
      ) : (
        <input id={id} aria-label={label} value={row.value} onChange={(e) => vm.edit(key, e.target.value)} />
      )}
      {row.proposal.field.currentValue && !isResume(row) && <p className="hint">En la página ya pone: {row.proposal.field.currentValue}</p>}
      {result && <p className={result === 'filled' ? 'hint' : 'warning'}>{RESULT_LABEL[result as keyof typeof RESULT_LABEL]}</p>}
    </div>
  );
}
