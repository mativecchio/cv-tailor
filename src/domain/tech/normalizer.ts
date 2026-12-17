import { TECH_CATALOG, type TechEntry } from './aliases';

export interface TechMention {
  canonical: string;
  /** Texto exacto tal como aparece en la fuente. */
  form: string;
  index: number;
}

interface Pattern {
  canonical: string;
  regex: RegExp;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
// Límites de palabra que no rompen con "Node.js", "CI/CD" o "C#".
const wrap = (body: string) => `(?<![A-Za-z0-9])${body}(?![A-Za-z0-9])`;

export class TechNormalizer {
  private readonly byCanonical = new Map<string, TechEntry>();
  private readonly patterns: Pattern[] = [];

  constructor(catalog: TechEntry[] = TECH_CATALOG) {
    for (const entry of catalog) {
      this.byCanonical.set(entry.canonical, entry);
      for (const v of entry.variants) {
        // Espacios/guiones intercambiables: "React Native" ≈ "React-Native"
        const body = escape(v).replace(/(\\-| )/g, '[\\s\\-]?');
        this.patterns.push({ canonical: entry.canonical, regex: new RegExp(wrap(body), 'gi') });
      }
      for (const v of entry.strictVariants ?? []) {
        this.patterns.push({ canonical: entry.canonical, regex: new RegExp(wrap(escape(v)), 'g') });
      }
    }
  }

  entry(canonical: string): TechEntry | undefined {
    return this.byCanonical.get(canonical);
  }

  /** Todas las variantes conocidas de una tecnología. */
  variantsOf(canonical: string): string[] {
    const e = this.byCanonical.get(canonical);
    return e ? [...e.variants, ...(e.strictVariants ?? [])] : [];
  }

  /**
   * Encuentra tecnologías en un texto. Gana la coincidencia más larga
   * ("React Native" no cuenta también como "React").
   */
  findMentions(text: string): TechMention[] {
    const raw: TechMention[] = [];
    for (const { canonical, regex } of this.patterns) {
      regex.lastIndex = 0;
      for (const m of text.matchAll(regex)) {
        raw.push({ canonical, form: m[0], index: m.index ?? 0 });
      }
    }
    raw.sort((a, b) => b.form.length - a.form.length || a.index - b.index);
    const taken: Array<[number, number]> = [];
    const result: TechMention[] = [];
    for (const m of raw) {
      const end = m.index + m.form.length;
      if (taken.some(([s, e]) => m.index < e && end > s)) continue;
      taken.push([m.index, end]);
      result.push(m);
    }
    return result.sort((a, b) => a.index - b.index);
  }

  /** Resuelve un término suelto ("ReactJS") a su canónico, o null si no se conoce. */
  resolve(term: string): string | null {
    const found = this.findMentions(term.trim());
    return found.length === 1 && found[0]!.form.length === term.trim().length ? found[0]!.canonical : null;
  }

  /** ¿Aparece la forma exacta `form` en el texto? (matching "tonto" de ATS) */
  containsLiteral(text: string, form: string): boolean {
    return new RegExp(wrap(escape(form)), 'i').test(text);
  }

  /**
   * Formatea una skill para el CV: la forma de la oferta + una alternativa
   * entre paréntesis. "React-Native" → "React-Native (React Native)",
   * "React Native" → "React Native (RN)".
   */
  formatForCv(canonical: string, postingForm: string): string {
    const e = this.byCanonical.get(canonical);
    if (!e) return postingForm;
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    const alt = !same(postingForm, e.preferred)
      ? e.preferred
      : (e.strictVariants ?? []).concat(e.variants).find((v) => !same(v, postingForm));
    return alt ? `${postingForm} (${alt})` : postingForm;
  }
}
