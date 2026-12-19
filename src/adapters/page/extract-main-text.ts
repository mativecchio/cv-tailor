import { Readability } from '@mozilla/readability';

const NOISE = 'script, style, noscript, template, svg, nav, footer, [role="navigation"], [role="contentinfo"], [hidden], dialog:not([open]), [aria-label*="cookie" i]';
const BLOCKS = 'address, article, aside, blockquote, dd, div, dl, dt, h1, h2, h3, h4, h5, h6, header, li, main, ol, p, pre, section, table, td, th, tr, ul';

/** Texto principal de una página. Modifica `doc`: pásale una copia. */
export function extractMainText(doc: Document): string {
  doc.querySelectorAll(NOISE).forEach((e) => e.remove());
  const article = new Readability(doc.cloneNode(true) as Document, { serializer: (node) => node }).parse();
  const fromArticle = article?.content ? blockText(article.content as Element) : '';
  return fromArticle || blockText(doc.body);
}

/** Como textContent, pero con un salto por bloque: evita "ReactTypeScript" en listas sin espacios. */
function blockText(root: Element): string {
  root.querySelectorAll('br').forEach((e) => e.replaceWith('\n'));
  root.querySelectorAll(BLOCKS).forEach((e) => {
    e.before('\n');
    e.append('\n');
  });
  return (root.textContent ?? '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}
