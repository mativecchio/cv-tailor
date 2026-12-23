/** Lower case, without accents, with everything else as hyphens. `C++` and `C#` are single words, so they are not "C". */
export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/(?<![a-z0-9])c(?:\+\+|[\s-]plus[\s-]plus(?![a-z0-9]))/g, '-cplusplus-')
    .replace(/(?<![a-z0-9])c(?:#|[\s-]sharp(?![a-z0-9]))/g, '-csharp-')
    .replace(/\+/g, '-plus-')
    .replace(/#/g, '-sharp-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const words = (s: string): string[] => slug(s).split('-').filter(Boolean);

/** Does the text mention this term? Whole words, whatever the case, accents or hyphens. */
export const mentionsTerm = (text: string, term: string) => `-${slug(text)}-`.includes(`-${slug(term)}-`);
