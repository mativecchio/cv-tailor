import type { MasterProfile } from './model';
import { words } from './text';

type Cefr = 'a1' | 'a2' | 'b1' | 'b2' | 'c1' | 'c2';
type Level = Cefr | 'native';

/** `words`: a level with no CEFR value ("fluent", "alto"). null: no level asked for. */
export interface LanguageRequirement {
  id: string;
  level: Level | 'words' | null;
}

/** Names in English and Spanish, as `words` returns them. */
const NAMES: Record<string, string[]> = {
  english: ['english', 'ingles'],
  spanish: ['spanish', 'espanol', 'castilian', 'castellano'],
  catalan: ['catalan'],
  valencian: ['valencian', 'valenciano'],
  galician: ['galician', 'gallego'],
  basque: ['basque', 'euskera', 'vasco'],
  french: ['french', 'frances'],
  german: ['german', 'aleman'],
  italian: ['italian', 'italiano'],
  portuguese: ['portuguese', 'portugues'],
  dutch: ['dutch', 'neerlandes', 'holandes'],
  polish: ['polish', 'polaco'],
  romanian: ['romanian', 'rumano'],
  russian: ['russian', 'ruso'],
  ukrainian: ['ukrainian', 'ucraniano'],
  swedish: ['swedish', 'sueco'],
  danish: ['danish', 'danes'],
  norwegian: ['norwegian', 'noruego'],
  finnish: ['finnish', 'finlandes', 'fines'],
  greek: ['greek', 'griego'],
  turkish: ['turkish', 'turco'],
  arabic: ['arabic', 'arabe'],
  hebrew: ['hebrew', 'hebreo'],
  hindi: ['hindi'],
  czech: ['czech', 'checo'],
  chinese: ['chinese', 'chino', 'mandarin'],
  japanese: ['japanese', 'japones'],
  korean: ['korean', 'coreano'],
};
const ID_BY_NAME = new Map(Object.entries(NAMES).flatMap(([id, names]) => names.map((name) => [name, id] as const)));

const CEFR: readonly string[] = ['a1', 'a2', 'b1', 'b2', 'c1', 'c2'] satisfies Cefr[];
const isCefr = (word: string): word is Cefr => CEFR.includes(word);
const rank = (level: Level) => (level === 'native' ? CEFR.length : CEFR.indexOf(level));

const set = (list: string) => new Set(list.split(' '));
const NATIVE = set('native nativo nativa mother tongue materna');
const LEVEL_WORDS = set(
  'fluent fluency fluido fluida advanced avanzado alto high good buen bueno strong excellent professional profesional ' +
    'proficient proficiency intermediate intermedio medio basic basico conversational bilingual bilingue',
);
const FILLER = set(
  'level nivel minimum minimo min at least al menos or o higher above superior mas plus language idioma lengua speaker ' +
    'hablante spoken written hablado escrito ' +
    'conocimiento conocimientos dominio manejo knowledge command in en de del of with con a an un the el and y required imprescindible',
);
/** What may stand between a language and its level in a text. */
const LINKS = new Set([...LEVEL_WORDS, ...'level nivel at of de a an un is'.split(' ')]);
/** "native" before these is about software, not about a language. */
const SOFTWARE = set('android ios mobile movil app apps application applications module modules development desktop code ui');
/** In the same clause as a level, they say the user does not have it (yet): "not yet C1", "studying for C1". */
const NOT_HELD = set(
  'not no yet aun todavia pending pendiente almost near casi preparing preparando studying estudiando learning aprendiendo ' +
    'cursando towards toward hacia',
);

const idsIn = (tokens: string[]) => [...new Set(tokens.flatMap((w) => ID_BY_NAME.get(w) ?? []))];

/** Reads a posting term as a language requirement; null if it says anything else ("English documentation"). */
export function parseLanguage(term: string): LanguageRequirement | null {
  const tokens = words(term);
  const [id, ...others] = idsIn(tokens);
  if (id === undefined || others.length > 0) return null;
  const rest = tokens.filter((w) => !ID_BY_NAME.has(w));
  if (!rest.every((w) => isCefr(w) || NATIVE.has(w) || LEVEL_WORDS.has(w) || FILLER.has(w))) return null;

  // A CEFR level wins over words. "B1/B2" asks for the higher one.
  const level = rest.filter(isCefr).sort((a, b) => rank(b) - rank(a))[0];
  if (level) return { id, level };
  if (rest.some((w) => NATIVE.has(w))) return { id, level: 'native' };
  return { id, level: rest.some((w) => LEVEL_WORDS.has(w)) ? 'words' : null };
}

/** The overall level the profile declares: "B2 (listening C1)" is B2. null if it cannot be compared. */
export function profileLevel(level: string): Level | null {
  const overall = words(level.replace(/\([^)]*\)/g, ' '));
  const isNative = (w: string) => NATIVE.has(w) || FILLER.has(w) || /^(?:bilingual|bilingue|proficiency)$/.test(w);
  if (overall.some((w) => NATIVE.has(w)) && overall.every(isNative)) return 'native';

  const held = (text: string) => {
    const clauses = text.split(/[,;:.()\u2013\u2014]|\s-\s|\s(?:and|y)\s/).map(words).filter((clause) => clause.length > 0);
    // "C1, pending" denies the clause before it
    const isDenial = (clause: string[] = []) => !clause.some(isCefr) && /^(?:not yet|yet|pending|pendiente|aun|todavia)\b/.test(clause.join(' '));
    return clauses.flatMap((clause, i) => (clause.some((w) => NOT_HELD.has(w)) || isDenial(clauses[i + 1]) ? [] : clause.filter(isCefr)));
  };
  const lowest = (levels: Cefr[]) => levels.sort((a, b) => rank(a) - rank(b))[0];
  return lowest(held(level.replace(/\([^)]*\)/g, ' '))) ?? lowest(held(level)) ?? null;
}

/** The languages of the profile that meet the requirement. */
export function languageBacking({ id, level }: LanguageRequirement, languages: MasterProfile['languages']) {
  // No CEFR level is known to mean "fluent": only a native speaker surely is
  const needed = level === 'words' ? 'native' : level;
  return languages.filter((l) => {
    if (!idsIn(words(l.name)).includes(id)) return false;
    if (needed === null) return true;
    const own = profileLevel(l.level);
    return own !== null && rank(own) >= rank(needed);
  });
}

const names = (text: string, id: string) => idsIn(words(text)).includes(id);

/** Punctuation between a level and a language: the weaker it is, the closer they are. "English - C2, Spanish - Native". */
const DISTANCE: Record<string, number> = { '-': 1, ';': 2 };

/** Lower-case words without accents, with a mark from DISTANCE where punctuation or an "and" separates them. */
const tokensOf = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/([abc][12])\s*\/\s*(?=[abc][12])/g, '$1 ') // "B1/B2"
    .replace(/-(?!\s)|(?<!\s)-/g, ' ')
    .replace(/[\u2013\u2014)]/g, ' - ')
    .replace(/[,;.|/\n\u2022\u00b7]|\s(?:and|y|e|&)\s/g, ' ; ')
    .match(/[a-z0-9]+|[;-]/g) ?? [];

/** The language next to position `i` in one direction, and how far its punctuation puts it. */
function neighbour(tokens: string[], i: number, step: 1 | -1): { id: string; distance: number } | null {
  let distance = 0;
  for (let k = i + step; k >= 0 && k < tokens.length; k += step) {
    const word = tokens[k]!;
    const id = ID_BY_NAME.get(word);
    if (id !== undefined) return { id, distance };
    if (word in DISTANCE) distance = Math.max(distance, DISTANCE[word]!);
    else if (!isCefr(word) && !NATIVE.has(word) && !LINKS.has(word)) return null;
  }
  return null;
}

/** "native" as a language level: not in "React Native", "native apps" or "English, native integrations". */
function isNativeLevel(tokens: string[], i: number): boolean {
  const [previous = '', next = ';'] = [tokens[i - 1], tokens[i + 1]];
  if (!NATIVE.has(tokens[i]!) || previous === 'react' || SOFTWARE.has(next)) return false;
  return !(previous in DISTANCE) || next in DISTANCE || isCefr(next) || [NATIVE, LEVEL_WORDS, FILLER, ID_BY_NAME].some((known) => known.has(next));
}

/** The levels a text gives and the language each one belongs to. Levels in words ("fluent") are not detected. */
function claimedLevels(text: string): Array<{ level: Level; id: string }> {
  const tokens = tokensOf(text);
  const levelAt = (word: string, i: number): Level | null => (isCefr(word) ? word : isNativeLevel(tokens, i) ? 'native' : null);
  // As close to both sides: "B2 English C1 French" puts levels first, "English B2 French C1" after
  const levelFirst = tokens.findIndex((w, i) => levelAt(w, i) !== null) < tokens.findIndex((w) => ID_BY_NAME.has(w));

  return tokens.flatMap((word, i) => {
    const level = levelAt(word, i);
    if (level === null) return [];
    const [left, right] = [neighbour(tokens, i, -1), neighbour(tokens, i, 1)];
    const goesRight = right !== null && (left === null || right.distance < left.distance || (right.distance === left.distance && levelFirst));
    const owner = goesRight ? right : left;
    return owner ? [{ level, id: owner.id }] : [];
  });
}

/** Whether the profile or the sources back what the text says of the language: that it is spoken, and how well. */
export function backsLanguageClaims(text: string, id: string, sources: string[], languages: MasterProfile['languages']): boolean {
  if (!names(text, id)) return true;
  if (languageBacking({ id, level: null }, languages).length === 0 && !sources.some((s) => names(s, id))) return false;
  const stated = sources.flatMap(claimedLevels).filter((s) => s.id === id);
  return claimedLevels(text)
    .filter((claim) => claim.id === id)
    .every(({ level }) => languageBacking({ id, level }, languages).length > 0 || stated.some((s) => rank(s.level) >= rank(level)));
}

export const languageSourceId = (name: string) => `language:${name}`;
