import { cvFileName } from '../../domain/cv/cv-file-name';
import { joinChoices, splitChoices } from '../../domain/form/model';
import {
  type ApplyContext,
  type ApplyDeps,
  canRemember,
  companyWarning,
  isCustom,
  isLegal,
  isRendered,
  isResume,
  lengthWarning,
  noteText,
  RESULT_LABEL,
  type Row,
  rowId,
} from './model';
import { useApplyViewModel } from './useApplyViewModel';

type ApplyViewModel = ReturnType<typeof useApplyViewModel>;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function ApplyView({ deps, context }: { deps: ApplyDeps; context: ApplyContext }) {
  const vm = useApplyViewModel(deps, context);
  const { busy, error, rows, results, savedCount } = vm.state;
  const { analysis } = context;
  const fileName = analysis ? cvFileName(analysis.profile.name, analysis.posting.company) : '';
  const fillCount = vm.toFill.length;

  return (
    <section>
      <h2>Formulario de candidatura</h2>
      <p className="hint">
        Abre el formulario en esta pestaña. Rellena solo lo que marques y nunca lo envía. Algunos formularios guardan cada
        respuesta en cuanto cambia, aunque no lo envíes.
      </p>
      <fieldset className="plain" disabled={busy !== null}>
        <button type="button" onClick={() => void vm.read()}>
          {rows ? 'Volver a leer el formulario' : 'Leer formulario'}
        </button>
        {rows?.length === 0 && (
          <p>
            No encuentro un formulario en esta pestaña. Si la oferta lo abre aparte, pulsa el botón para solicitar («Apply») y
            vuelve a leerlo.
          </p>
        )}

        {rows && rows.length > 0 && (
          <>
            <button type="button" disabled={vm.draftBlocker !== null || vm.drafting} onClick={() => void vm.draft()}>
              Redactar respuestas
            </button>
            {vm.draftBlocker && <p className="hint">{vm.draftBlocker}</p>}
            <AttentionNav vm={vm} />
            {rows.map(
              (row, i) =>
                isRendered(row) && (
                  <FieldRow
                    key={row.proposal.field.key}
                    id={rowId(i)}
                    row={row}
                    vm={vm}
                    fileName={fileName}
                    result={results?.[row.proposal.field.key]}
                  />
                ),
            )}
            {vm.manual.length > 0 && (
              <>
                <h3>Rellénalos tú en el formulario</h3>
                {vm.manual.some(isLegal) && <p className="hint">Las aceptaciones legales las marcas tú, después de leer lo que aceptas.</p>}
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
            <button
              type="button"
              className="primary"
              disabled={vm.drafting || (fillCount === 0 && vm.toRemember.length === 0)}
              onClick={() => void vm.fill()}
            >
              {fillCount > 0 ? `Rellenar ${plural(fillCount, 'campo', 'campos')}` : 'Guardar respuestas'}
            </button>
          </>
        )}
      </fieldset>
      <div className="feedback">
        {busy && <p role="status">{busy === 'reading' ? 'Leyendo el formulario…' : 'Rellenando…'}</p>}
        {vm.drafting && <p role="status">Redactando respuestas. Puede tardar un minuto…</p>}
        {savedCount !== null && savedCount > 0 && (
          <p role="status">{plural(savedCount, 'respuesta guardada', 'respuestas guardadas')} para otras ofertas.</p>
        )}
        {results && <p role="status">Revisa el formulario y envíalo tú: CV Tailor nunca lo envía.</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </section>
  );
}

/** «Necesita atención»: enlaces a la fila; el navegador la desplaza por el fragmento, sin refs. */
function AttentionNav({ vm }: { vm: ApplyViewModel }) {
  const rows = vm.state.rows ?? [];
  if (vm.attention.length === 0) return null;
  const link = (key: string | null, text: string, label: string) => {
    if (key === null) return null;
    const index = rows.findIndex((r) => r.proposal.field.key === key);
    return (
      <a href={`#${rowId(index)}`} aria-label={label} onClick={() => vm.focus(key)}>
        {text}
      </a>
    );
  };
  return (
    <nav className="row" aria-label="Necesita atención">
      <span>Necesita atención ({vm.attention.length})</span>
      {link(vm.previousKey, 'Anterior', 'Campo anterior que necesita atención')}
      {link(vm.nextKey, 'Siguiente', 'Siguiente campo que necesita atención')}
    </nav>
  );
}

function FieldRow({
  id,
  row,
  vm,
  fileName,
  result,
}: {
  id: string;
  row: Row;
  vm: ApplyViewModel;
  fileName: string;
  result: string | undefined;
}) {
  const { key, label, required, kind, options, currentValue } = row.proposal.field;
  const current = vm.state.focusKey === key;
  const note = noteText(row);
  const tooLong = lengthWarning(row);
  const otherCompany = companyWarning(row, vm.company);
  const disabled = isResume(row) && !vm.canAttach;
  const manual = isCustom(row) && !vm.state.customMode;
  const title = (
    <span>
      {label}
      {required && ' *'}
    </span>
  );

  return (
    <div role="group" id={id} aria-label={label} aria-current={current || undefined} className="fill-row">
      {current && <p className="hint">Revisando este campo</p>}
      {manual ? (
        <p className="check">{title}</p>
      ) : (
        <label className="check">
          <input
            type="checkbox"
            aria-label={`Rellenar ${label}`}
            checked={row.selected && !disabled}
            disabled={disabled}
            onChange={(e) => vm.toggle(key, e.target.checked)}
          />
          {title}
        </label>
      )}

      {isResume(row) && (
        <p className="hint">
          {vm.canAttach
            ? `Adjunta tu CV adaptado: ${fileName}. Algunos formularios lo suben en cuanto se adjunta, antes de enviar.`
            : 'Genera el CV para adjuntarlo.'}
        </p>
      )}
      {kind === 'select' && (
        <select aria-label={label} value={row.value} onChange={(e) => vm.edit(key, e.target.value)}>
          <option value="">Elige…</option>
          {options?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      )}
      {kind === 'multi' && (
        <fieldset className="plain choices" aria-label={`Opciones: ${label}`}>
          {options?.map((o) => {
            const chosen = splitChoices(row.value);
            return (
              <label key={o} className="check">
                <input
                  type="checkbox"
                  checked={chosen.includes(o)}
                  onChange={(e) => vm.edit(key, joinChoices(options.filter((x) => (x === o ? e.target.checked : chosen.includes(x)))))}
                />
                <span>{o}</span>
              </label>
            );
          })}
        </fieldset>
      )}
      {kind === 'textarea' && <textarea aria-label={label} value={row.value} onChange={(e) => vm.edit(key, e.target.value)} />}
      {(kind === 'text' || kind === 'custom') && (
        <input
          aria-label={isCustom(row) ? `Tu respuesta: ${label}` : label}
          placeholder={isCustom(row) ? 'Tu respuesta' : undefined}
          value={row.value}
          onChange={(e) => vm.edit(key, e.target.value)}
        />
      )}
      {isCustom(row) && (
        <p className="hint">
          {!manual
            ? 'Se elegirá con el modo debugger: Chrome mostrará un aviso mientras tanto.'
            : row.value.trim()
              ? `Elige en la página: ${row.value.trim()}`
              : 'Elígela tú en la página: este desplegable no se puede rellenar desde la extensión.'}
        </p>
      )}

      {canRemember(row) && (
        <label className="check hint">
          <input type="checkbox" aria-label="Recordar" checked={row.remember} onChange={(e) => vm.toggleRemember(key, e.target.checked)} />
          <span>Recordar para otras ofertas</span>
        </label>
      )}
      {note && <p className={row.note?.kind === 'rejected' ? 'warning' : 'hint'}>{note}</p>}
      {tooLong && <p className="warning">{tooLong}</p>}
      {otherCompany && <p className="warning">{otherCompany}</p>}
      {currentValue && !isResume(row) && <p className="hint">En la página ya pone: {splitChoices(currentValue).join(', ')}</p>}
      {result && <p className={result === 'filled' ? 'hint' : 'warning'}>{RESULT_LABEL[result as keyof typeof RESULT_LABEL]}</p>}
    </div>
  );
}
