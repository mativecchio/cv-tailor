// @vitest-environment jsdom
import { DomPageReader, type TabSnapshot } from '../src/adapters/page/dom-page-reader';
import { PageReadError } from '../src/application/ports';

const filler = 'You will build mobile features with product and design, and own them from idea to production. '.repeat(6);
const html = `<html><head><title>Job</title><style>.x{color:red}</style></head><body>
  <nav><a href="/">Home</a><a href="/jobs">All jobs</a></nav>
  <main><h1>Senior Mobile Engineer</h1><p>${filler}</p>
    <h2>Requirements</h2><ul><li>React-Native</li><li>TypeScript</li></ul>
    <p>${filler}</p><script>track("x")</script></main>
  <footer>Cookie policy</footer></body></html>`;

const reader = (snapshot: Partial<TabSnapshot>) =>
  new DomPageReader(async () => ({ url: 'https://acme.com/jobs/1', title: 'Job', html, ...snapshot }));

describe('DomPageReader', () => {
  it('devuelve url, título y el texto principal, sin nav, footer ni scripts', async () => {
    const page = await reader({}).readCurrentPage();
    expect(page).toMatchObject({ url: 'https://acme.com/jobs/1', title: 'Job' });
    expect(page.text).toContain('Requirements');
    expect(page.text).not.toMatch(/All jobs|Cookie policy|track\(|color:red/);
  });

  it('no pega elementos contiguos: cada bloque va en su línea', async () => {
    const { text } = await reader({}).readCurrentPage();
    expect(text.split('\n')).toEqual(expect.arrayContaining(['React-Native', 'TypeScript']));
  });

  it('si Readability no encuentra artículo, usa el body limpio', async () => {
    const short = '<body><nav>Home</nav><div>React dev</div><div>Acme</div><footer>Legal</footer></body>';
    expect((await reader({ html: short }).readCurrentPage()).text).toBe('React dev\nAcme');
  });

  it('página sin texto → PageReadError "empty"', async () => {
    const error = await reader({ html: '<body><nav>Home</nav></body>' }).readCurrentPage().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PageReadError);
    expect(error).toMatchObject({ kind: 'empty' });
  });

  it('quita los avisos de cookies y los diálogos cerrados (Teamtailor)', async () => {
    const page = `<body><dialog aria-label="This website uses cookies" open><p>Accept all cookies</p></dialog>
      <dialog aria-label="Select which cookies you accept"><p>Strictly necessary</p></dialog>
      <main><h1>React Developer</h1><p>${filler}</p></main></body>`;
    const { text } = await reader({ html: page }).readCurrentPage();
    expect(text).toContain('React Developer');
    expect(text).not.toMatch(/cookies|Strictly necessary/);
  });

  it('pestaña sin acceso → PageReadError "no-access"', async () => {
    const blocked = new DomPageReader(async () => {
      throw new Error('Cannot access a chrome:// URL');
    });
    await expect(blocked.readCurrentPage()).rejects.toMatchObject({ name: 'PageReadError', kind: 'no-access' });
  });
});
