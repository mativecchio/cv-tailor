import type { MasterProfile } from './model';
import { words } from './text';

type Cefr = 'a1' | 'a2' | 'b1' | 'b2' | 'c1' | 'c2';

/** `words`: a level with no CEFR value ("fluent", "alto"). null: no level asked for. */
export interface LanguageRequirement {
  id: string;
  level: Cefr | 'native' | 'words' | null;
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
const rank = (level: Cefr | 'native') => (level === 'native' ? CEFR.length : CEFR.indexOf(level));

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
/** What may stand between a language and its level in a sentence. No "and": "B2 English and C1 Spanish". */
const LINKS = set('level nivel at of de a an un is');
/** The profile does not have the level these words introduce ("preparing for C1") or close ("C1 pending"). */
const NOT_YET_BEFORE = set('preparing studying learning towards toward not no almost near preparando estudiando cursando hacia casi');
const NOT_YET_AFTER = set('not yet pending pendiente todavia');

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
export function profileLevel(level: string): Cefr | 'native' | null {
  const overall = words(level.replace(/\([^)]*\)/g, ' '));
  const isNative = (w: string) => NATIVE.has(w) || FILLER.has(w) || /^(?:bilingual|bilingue|proficiency)$/.test(w);
  if (overall.some((w) => NATIVE.has(w)) && overall.every(isNative)) return 'native';
  const reached = (_: string, i: number, tokens: string[]) =>
    !tokens.slice(Math.max(0, i - 2), i).some((w) => NOT_YET_BEFORE.has(w)) && !NOT_YET_AFTER.has(tokens[i + 1] ?? '');
  const lowest = (tokens: string[]) => tokens.filter(reached).filter(isCefr).sort((a, b) => rank(a) - rank(b))[0];
  return lowest(overall) ?? lowest(words(level)) ?? null;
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

/** The levels the text gives to the language, next to its name. Levels in words ("fluent") are not detected. */
function claimedLevels(text: string, id: string): Array<Cefr | 'native'> {
  const tokens = words(text);
  const from = (start: number, step: 1 | -1) => {
    const found: Array<Cefr | 'native'> = [];
    for (let i = start + step; i >= 0 && i < tokens.length; i += step) {
      const word = tokens[i]!;
      if (isCefr(word)) found.push(word);
      else if (NATIVE.has(word) && tokens[i - 1] !== 'react') found.push('native');
      else if (!LINKS.has(word)) break;
    }
    return found;
  };
  return tokens.flatMap((w, i) => (ID_BY_NAME.get(w) === id ? [...from(i, 1), ...from(i, -1)] : []));
}

/** Whether the profile or the sources back what the text says of the language: that it is spoken, and how well. */
export function backsLanguageClaims(text: string, id: string, sources: string[], languages: MasterProfile['languages']): boolean {
  if (!names(text, id)) return true;
  if (languageBacking({ id, level: null }, languages).length === 0 && !sources.some((s) => names(s, id))) return false;
  return claimedLevels(text, id).every(
    (level) =>
      languageBacking({ id, level }, languages).length > 0 ||
      sources.some((s) => claimedLevels(s, id).some((l) => rank(l) >= rank(level))),
  );
}

export const languageSourceId = (name: string) => `language:${name}`;
