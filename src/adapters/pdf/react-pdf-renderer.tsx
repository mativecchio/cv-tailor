import { Document, Font, Page, pdf, StyleSheet, Text } from '@react-pdf/renderer';
import type { PdfRendererPort } from '../../application/ports';
import type { MasterProfile, TailoredCV } from '../../domain/model';
import { cvLines, type LineKind } from './cv-lines';

// Sin partir palabras: "Type-Script" no lo encuentra ningún ATS.
Font.registerHyphenationCallback((word) => [word]);

const page = { paddingVertical: 40, paddingHorizontal: 48, fontFamily: 'Helvetica' };
// lineHeight y fontSize van siempre juntos: react-pdf calcula el interlineado con el
// fontSize del mismo estilo, no con el heredado.
const font = (fontSize: number) => ({ fontSize, lineHeight: 1.4 });
const bold = { fontFamily: 'Helvetica-Bold' };
const styles = StyleSheet.create({
  name: { ...font(18), ...bold },
  headline: font(12),
  contact: font(9),
  section: { ...font(12), ...bold, marginTop: 12, marginBottom: 2 },
  role: { ...font(10), ...bold, marginTop: 6 },
  dates: { ...font(9), marginBottom: 2 },
  text: font(10),
  bullet: { ...font(10), marginLeft: 8, marginBottom: 2 },
} satisfies Record<LineKind, object>);

// Un título no se queda solo al final de la página.
const KEEP_WITH_NEXT: Partial<Record<LineKind, number>> = { section: 60, role: 45, dates: 30 };

/** Plantilla ATS-safe: una columna, sin tablas ni iconos, con texto seleccionable. */
export class ReactPdfRenderer implements PdfRendererPort {
  async render(cv: TailoredCV, profile: MasterProfile): Promise<{ pdf: Blob; text: string }> {
    const lines = cvLines(cv, profile);
    const blob = await pdf(
      <Document title={`CV ${profile.name}`} author={profile.name}>
        <Page size="A4" style={page}>
          {lines.map((line, i) => (
            <Text key={i} style={styles[line.kind]} minPresenceAhead={KEEP_WITH_NEXT[line.kind]}>
              {line.text}
            </Text>
          ))}
        </Page>
      </Document>,
    ).toBlob();
    return { pdf: blob, text: lines.map((l) => l.text).join('\n') };
  }
}
