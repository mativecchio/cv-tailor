import type { Analysis } from '../../application/tailor-cv-for-posting';
import type { Rejection } from '../../domain/cv/tailored-cv-guard';
import type { MasterProfile, RequirementMatch } from '../../domain/model';
import { AnalysisTabs } from './AnalysisTabs';
import {
  type CvForm,
  describeRejection,
  type Draft,
  evidence,
  requirementsByPriority,
  scoreHint,
} from './model';
import type { TailorViewModel } from './useTailorViewModel';

export function TailorView({ vm, onOpenSettings }: { vm: TailorViewModel; onOpenSettings: () => void }) {
  const { restoring, busy } = vm.state;
  const { error, analysis, draft, downloaded } = vm.current;
  if (restoring) return <p>Cargando…</p>;
  return (
    <>
      <AnalysisTabs vm={vm} />
      <fieldset className="plain" disabled={busy !== null}>
        <button
          key={vm.refocus?.id === null ? `refocus-${vm.refocus.n}` : 'analyze'}
          type="button"
          className={analysis ? undefined : 'primary'}
          autoFocus={vm.refocus?.id === null && !vm.refocus.used}
          onFocus={vm.refocus?.id === null && !vm.refocus.used ? vm.focused : undefined}
          onClick={() => void vm.analyze()}
        >
          Analizar oferta
        </button>
        {analysis && (
          <p className="hint">
            Analiza la pestaña activa: otra oferta se abre en un análisis nuevo; esta misma se vuelve a analizar
            {draft ? ' y se descarta este CV' : ''}.
          </p>
        )}
        {!analysis && !busy && <p className="hint">Abre una oferta, pulsa el icono de CV Tailor y analízala.</p>}

        {analysis && <AnalysisSection analysis={analysis} />}
        {vm.canGenerate && (
          <>
            <button type="button" className={draft ? undefined : 'primary'} onClick={() => void vm.generate()}>
              {draft ? 'Volver a generar' : 'Generar CV'}
            </button>
            {draft && <p className="hint">Al volver a generar se pierden tus cambios.</p>}
          </>
        )}

        {analysis && draft && (
          <>
            <RejectionList title="Descartado" hint="No está respaldado por tu perfil, así que no aparece en el CV." items={draft.rejected} profile={analysis.profile} />
            <CvEditor form={draft.form} profile={analysis.profile} vm={vm} />
            <ScoreSection draft={draft} stale={vm.scoreIsStale} profile={analysis.profile} onUpdate={() => void vm.updateScore()} />
            <button type="button" className="primary" onClick={() => void vm.download()}>
              Descargar PDF
            </button>
          </>
        )}

        <div className="feedback">
          {vm.busyLabel && <p role="status">{vm.busyLabel}</p>}
          {downloaded && (
            <p role="status">
              {downloaded.historySaved
                ? 'CV descargado y guardado en el historial.'
                : 'CV descargado, pero no se pudo guardar en el historial.'}
            </p>
          )}
          {error && (
            <div role="alert">
              <p>{error.message}</p>
              {error.opensSettings && (
                <button type="button" onClick={onOpenSettings}>
                  Abrir Ajustes
                </button>
              )}
            </div>
          )}
        </div>
      </fieldset>
    </>
  );
}

function AnalysisSection({ analysis: { posting, matches, profile } }: { analysis: Analysis }) {
  return (
    <section>
      <h2>{posting.title}</h2>
      <p>{posting.company}</p>
      {matches.length === 0 && <p>No he encontrado requisitos en esta página. ¿Seguro que es una oferta?</p>}
      <Requirements title="Imprescindibles" matches={requirementsByPriority(matches, 'must')} profile={profile} />
      <Requirements title="Deseables" matches={requirementsByPriority(matches, 'nice')} profile={profile} />
    </section>
  );
}

function Requirements({ title, matches, profile }: { title: string; matches: RequirementMatch[]; profile: MasterProfile }) {
  if (matches.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul className="requirements" aria-label={title}>
        {matches.map((m) => (
          <li key={m.canonical}>
            <span className={m.inProfile ? 'yes' : 'no'} role="img" aria-label={m.inProfile ? 'Lo tienes' : 'No lo tienes'}>
              {m.inProfile ? '✓' : '✗'}
            </span>
            <div>
              <span>{m.postingForm}</span>
              {evidence(m, profile).map((text) => (
                <p key={text} className="hint">
                  {text}
                </p>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function RejectionList({ title, hint, items, profile }: { title: string; hint: string; items: Rejection[]; profile: MasterProfile }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2>{title}</h2>
      <p className="hint">{hint}</p>
      <ul aria-label={title}>
        {items.map((item, i) => {
          const { text, reason } = describeRejection(item, profile);
          return (
            <li key={i}>
              {text}
              <p className="hint">{reason}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function CvEditor({ form, profile, vm }: { form: CvForm; profile: MasterProfile; vm: TailorViewModel }) {
  return (
    <section>
      <h2>Tu CV</h2>
      <label htmlFor="cv-headline">Titular</label>
      <textarea id="cv-headline" value={form.headline} onChange={(e) => vm.editField('headline', e.target.value)} />
      <label htmlFor="cv-summary">Resumen</label>
      <textarea id="cv-summary" value={form.summary} onChange={(e) => vm.editField('summary', e.target.value)} />
      <label htmlFor="cv-skills">Skills</label>
      <textarea id="cv-skills" value={form.skills} onChange={(e) => vm.editField('skills', e.target.value)} />

      {form.experiences.map(({ experienceId, bullets }) => {
        const experience = profile.experiences.find((e) => e.id === experienceId);
        if (!experience) return null;
        const { role, company } = experience;
        return (
          <div key={experienceId} role="group" aria-label={`${role}, ${company}`}>
            <h3>
              {role}, {company}
            </h3>
            {bullets.length === 0 && <p className="hint">Sin bullets: en el CV solo saldrán el puesto y las fechas.</p>}
            {bullets.map((bullet, i) => (
              <div key={i} className="row">
                <textarea
                  aria-label={`Bullet ${i + 1} de ${company}`}
                  value={bullet.text}
                  onChange={(e) => vm.editBullet(experienceId, i, e.target.value)}
                />
                <button
                  type="button"
                  aria-label={`Quitar bullet ${i + 1} de ${company}`}
                  onClick={() => vm.removeBullet(experienceId, i)}
                >
                  Quitar
                </button>
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
}

function ScoreSection({ draft, stale, profile, onUpdate }: { draft: Draft; stale: boolean; profile: MasterProfile; onUpdate: () => void }) {
  const { must, nice, items } = draft.review.score;
  const hints = items.map(scoreHint).filter((hint) => hint !== null);
  return (
    <>
      <section>
        <h2>Score ATS</h2>
        <p>
          must {must.covered}/{must.total} · nice {nice.covered}/{nice.total}
        </p>
        {hints.length > 0 && (
          <ul aria-label="Sugerencias">
            {hints.map((hint) => (
              <li key={hint}>{hint}</li>
            ))}
          </ul>
        )}
        {stale && (
          <>
            <p className="hint">Este score es anterior a tus cambios.</p>
            <button type="button" onClick={onUpdate}>
              Actualizar score
            </button>
          </>
        )}
      </section>
      <RejectionList title="Avisos" hint="Tu perfil no respalda esto. Déjalo solo si es cierto." items={draft.review.warnings} profile={profile} />
    </>
  );
}
