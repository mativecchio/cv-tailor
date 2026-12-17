import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { ReactPdfRenderer } from '../src/adapters/pdf/react-pdf-renderer';
import type { TailoredCV } from '../src/domain/model';
import { posting, profile } from './fixtures';

const cv: TailoredCV = {
  postingUrl: posting.url,
  language: 'en',
  headline: 'Senior Mobile Engineer',
  summary: 'I aim for simple, tested code.',
  skills: ['React-Native (React Native)', 'TS (TypeScript)'],
  experiences: [
    { experienceId: 'globex', bullets: [{ sourceId: 'globex-1', text: 'Defined React-Native architecture' }] },
    { experienceId: 'initech', bullets: [{ sourceId: 'initech-1', text: 'Built booking flows in React.js' }] },
  ],
};
const renderer = new ReactPdfRenderer();

/** Texto tal como lo extraería un ATS del PDF. */
async function readPdf(pdf: Blob) {
  const doc = await getDocument({ data: new Uint8Array(await pdf.arrayBuffer()), verbosity: 0 }).promise;
  let text = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent();
    for (const item of items) if ('str' in item) text += item.str + (item.hasEOL ? ' ' : '');
  }
  return { text, pages: doc.numPages };
}
const squash = (s: string) => s.replace(/\s+/g, '');
const words = (s: string) => s.replace(/\s+/g, ' ').trim();

describe('ReactPdfRenderer', () => {
  it('el texto plano es el mismo que se extrae del PDF, en el mismo orden', async () => {
    const { pdf, text } = await renderer.render(cv, profile);
    expect(pdf.type).toBe('application/pdf');
    expect(words((await readPdf(pdf)).text)).toBe(words(text));
  });

  it('secciones estándar en el idioma de la oferta', async () => {
    const lines = async (language: TailoredCV['language']) =>
      (await renderer.render({ ...cv, language }, profile)).text.split('\n');
    expect(await lines('en')).toEqual(expect.arrayContaining(['Summary', 'Skills', 'Experience', 'Languages']));
    expect(await lines('es')).toEqual(
      expect.arrayContaining(['Resumen', 'Habilidades', 'Experiencia', 'Idiomas', '01/2024 - Actualidad']),
    );
  });

  it('experiencias en el orden del perfil, aunque el LLM las cambie', async () => {
    const { text } = await renderer.render(cv, profile);
    expect(text.indexOf('Initech')).toBeLessThan(text.indexOf('Globex'));
  });

  it('una experiencia sin bullets sigue apareciendo: no deja huecos en el CV', async () => {
    const { text } = await renderer.render({ ...cv, experiences: [] }, profile);
    expect(text).toContain('Initech');
    expect(text).toContain('Globex');
  });

  it('omite las secciones vacías', async () => {
    const { text } = await renderer.render({ ...cv, summary: '', skills: [] }, { ...profile, languages: [] });
    expect(text).not.toMatch(/Summary|Skills|Education|Languages/);
  });

  it('texto largo: no parte palabras con guiones y pasa de página sin perder nada', async () => {
    const long = 'Internationalization responsibilities, TypeScript and Kubernetes infrastructure. '.repeat(8).trim();
    const bullets = Array.from({ length: 12 }, () => ({ sourceId: 'initech-1', text: long }));
    const { pdf, text } = await renderer.render({ ...cv, experiences: [{ experienceId: 'initech', bullets }] }, profile);
    const read = await readPdf(pdf);
    expect(read.pages).toBeGreaterThan(1);
    expect(squash(read.text)).toBe(squash(text));
  });

  it('acentos y signos tipográficos llegan bien al PDF', async () => {
    const summary = 'Diseño “simple” – código limpio… año 2024, 30 €; React‑Native → móvil';
    const { pdf, text } = await renderer.render({ ...cv, summary }, profile);
    expect(text).toContain('React-Native -> móvil'); // sin guion de no separación, que rompe el matching literal
    expect(words((await readPdf(pdf)).text)).toBe(words(text));
  });

  it('interlineado proporcional al tamaño de letra en todas las líneas', async () => {
    const summary = 'I aim for simple, tested code that other people can change safely. '.repeat(4);
    const { pdf } = await renderer.render({ ...cv, summary }, profile);
    const doc = await getDocument({ data: new Uint8Array(await pdf.arrayBuffer()), verbosity: 0 }).promise;
    const { items } = await (await doc.getPage(1)).getTextContent();
    const ys = items.flatMap((i) => ('str' in i && i.str.trim() ? [i.transform[5] as number] : []));
    const start = items.filter((i) => 'str' in i && i.str.trim()).findIndex((i) => 'str' in i && i.str.startsWith('I aim'));
    expect(ys[start]! - ys[start + 1]!).toBeCloseTo(14, 0); // 10 pt × 1.4
  });
});
