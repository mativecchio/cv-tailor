import { words } from '../text';
import { FILLER_WORDS, TECH_CATALOG, type TechEntry } from './aliases';

export interface TechMention {
  canonical: string;
  /** Texto exacto tal como aparece en la fuente (en NFC). */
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

/** Without accents and with plain hyphens. Keeps the length of an NFC text, so positions stay valid. */
const fold = (nfc: string) =>
  nfc.replace(/[^\x00-\x7f]/g, (char) => {
    if (/[\u2010-\u2013]/.test(char)) return '-';
    if (/[\u2014\u2015]/.test(char)) return ','; // a long dash separates clauses, not words
    const base = char.normalize('NFD').replace(/\p{M}/gu, '');
    return base.length === 1 ? base : char;
  });
/** What a space in the catalogue matches in the text: also "back-" at the end of a line, but not "release back - end users". */
const SEPARATOR = '(?:\\s+|[_\\u00ad-]\\s{0,2})?';

/** Joins two requirements in one term. "backend tests" has none: it is a single requirement. */
const COORDINATION = /[/,&+()]|\b(?:and|or|plus|y|e|o|u)\b/i;
const LINK = '(?:\\s*(?:,|/|&|\\b(?:and|or|y|e|o|u)\\b)\\s*)';
const DISCIPLINE =
  '(?:front-?end|back-?end|full-?stack|testing|qa|design|diseno|mobile|movil|web|android|ios|product|producto|data|datos|devops|' +
  'platform|plataforma|infrastructure|infraestructura|ux|ui)';
/** "equipo de backend", "equipos de diseño y backend". */
const PEOPLE_BEFORE = new RegExp(
  `\\b(?:equipos?|departamentos?|desarrollador(?:es|as)|ingenier[oa]s) (?:de |del )?(?:${DISCIPLINE}${LINK}){0,3}$`,
  'i',
);
/** "backend team", "backend and design teams". Only the plural for roles: "Backend developer" is one's own. */
const PEOPLE_AFTER = new RegExp(`^(?:${LINK}${DISCIPLINE}){0,3}[\\s-]+(?:teams?|squads?|departments?|developers|engineers|devs)\\b`, 'i');

/** The only words that may stand between a denial and what it denies. */
const DENIED_WORDS =
  '(?:any|had|have|has|did|do|write|written|with|in|of|formal|prior|previous|experience|knowledge|' +
  'tengo|tenia|hay|habia|hice|hago|hicimos|escribi|escribo|ningun|ninguna|de|en|con|experiencia|conocimientos?|and|or|nor|y|e|o|u|ni|' +
  'unit|integration|e2e|tests?|testing|pruebas?|unitari[oa]s?|integracion|back-?end|front-?end)';
const denial = (between: string) => new RegExp(`\\b(?:no|not|non|without|never|sin|ningun|ninguna|nunca)(?:\\s+|-)(?:${DENIED_WORDS}${between}){0,8}$`, 'i');
const DENIED_BEFORE = denial('(?:\\s+|-|\\s*[/&]\\s*)');
const DENIED_LIST_BEFORE = denial('(?:\\s+|-|\\s*[/&,]\\s*)');
/** A comma carries the denial only inside a list with "or": "no frontend, backend only" does state backend. */
const LIST_ENDS_BEFORE = /\b(?:or|nor|o|u|ni)\s+(?:de\s+)?$/i;
const LIST_GOES_ON = /^(?:\s+(?:tests?|testing))?(?:\s*,\s*[\w-]+){0,3}\s*,?\s+(?:or|nor|o|u|ni)\b/i;
const NI_BEFORE = /\bni\s+(?:(?:de|en|con|siquiera)\s+)?$/i;

const isDenied = (before: string, after: string) =>
  NI_BEFORE.test(before) ||
  DENIED_BEFORE.test(before) ||
  (DENIED_LIST_BEFORE.test(before) && (LIST_ENDS_BEFORE.test(before) || LIST_GOES_ON.test(after)));

const flexible = (source: string) => source.replace(/ /g, SEPARATOR);

export class TechNormalizer {
  private readonly byCanonical = new Map<string, TechEntry>();
  private readonly patterns: Pattern[] = [];

  constructor(catalog: TechEntry[] = TECH_CATALOG) {
    for (const entry of catalog) {
      this.byCanonical.set(entry.canonical, entry);
      for (const v of entry.variants) {
        // Espacios/guiones intercambiables: "React Native" ≈ "React-Native"
        const body = flexible(escape(fold(v.normalize('NFC'))).replace(/-/g, ' '));
        this.patterns.push({ canonical: entry.canonical, regex: new RegExp(wrap(body), 'gi') });
      }
      for (const p of entry.patterns ?? []) {
        this.patterns.push({ canonical: entry.canonical, regex: new RegExp(wrap(`(?:${flexible(p)})`), 'gi') });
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
    const nfc = text.normalize('NFC');
    const folded = fold(nfc);
    const raw: TechMention[] = [];
    for (const { canonical, regex } of this.patterns) {
      regex.lastIndex = 0;
      for (const m of folded.matchAll(regex)) {
        raw.push({ canonical, form: nfc.slice(m.index, m.index + m[0].length), index: m.index });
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

  isCategory(canonical: string): boolean {
    return this.byCanonical.get(canonical)?.category !== undefined;
  }

  /** The entry itself and the generic terms it proves. Never the other way round. */
  backing(canonical: string): string[] {
    const categories = [...this.byCanonical.values()].filter((e) => e.category?.backedBy.includes(canonical));
    return [canonical, ...categories.map((e) => e.canonical)];
  }

  /** Mentions, without the generic terms the text denies ("no backend") or says of others ("the backend team"). */
  findClaims(text: string): TechMention[] {
    const folded = fold(text.normalize('NFC'));
    return this.findMentions(text).filter(({ canonical, form, index }) => {
      const category = this.byCanonical.get(canonical)?.category;
      if (!category) return true;
      const before = folded.slice(0, index);
      const after = folded.slice(index + form.length);
      if (isDenied(before, after)) return false;
      return !(category.discipline && (PEOPLE_BEFORE.test(before) || PEOPLE_AFTER.test(after)));
    });
  }

  /** Everything the text proves. The matcher and the invention guard share this rule. */
  backedBy(text: string): Set<string> {
    return new Set(this.findClaims(text).flatMap((m) => this.backing(m.canonical)));
  }

  /**
   * The catalogue entries a posting term asks for, all of them needed ("React / Redux"). Empty if it
   * says anything else besides them and filler: "Java with Docker" is not Docker.
   */
  resolve(term: string): string[] {
    const folded = fold(term.normalize('NFC'));
    const mentions = this.findMentions(term);
    const generic = mentions.map((m) => this.isCategory(m.canonical));
    const isFiller = (word: string) => FILLER_WORDS.has(word) || (word === 'apis' && !generic.includes(true));

    let end = 0;
    for (const [i, m] of mentions.entries()) {
      const gap = folded.slice(end, m.index);
      if (!words(gap).every(isFiller)) return [];
      if (i > 0 && (generic[i - 1] || generic[i]) && !COORDINATION.test(gap)) return [];
      end = m.index + m.form.length;
    }
    if (!words(folded.slice(end)).every(isFiller)) return [];
    return [...new Set(mentions.map((m) => m.canonical))].sort();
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
    if (!e || e.category) return postingForm;
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    // "conocimientos de Docker" already says Docker
    const form = this.findMentions(postingForm).find((m) => m.canonical === canonical)?.form ?? postingForm;
    const alt = !same(form, e.preferred)
      ? e.preferred
      : (e.strictVariants ?? []).concat(e.variants).find((v) => !same(v, form));
    return alt ? `${postingForm} (${alt})` : postingForm;
  }
}
