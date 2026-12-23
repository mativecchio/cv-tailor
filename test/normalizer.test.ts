import { TECH_CATALOG } from '../src/domain/tech/aliases';
import { TechNormalizer } from '../src/domain/tech/normalizer';

const n = new TechNormalizer();
const canon = (t: string) => n.findMentions(t).map((m) => m.canonical);

describe('TechNormalizer.findMentions', () => {
  it.each([
    ['React.js', 'react'],
    ['ReactJS', 'react'],
    ['react js', 'react'],
    ['React-Native', 'reactNative'],
    ['ReactNative', 'reactNative'],
    ['Node.js', 'nodejs'],
    ['CI/CD', 'cicd'],
    ['Ports & Adapters', 'hexagonal'],
    ['Tailwind CSS', 'tailwind'],
    ['TailwindCSS', 'tailwind'],
    ['SASS', 'sass'],
    ['SCSS', 'sass'],
    ['styled-components', 'styledComponents'],
    ['OAuth 2.0', 'oauth'],
    ['version control using Git', 'git'],
  ])('%s → %s', (text, expected) => {
    expect(canon(text)).toEqual([expected]);
  });

  it('prefiere la coincidencia más larga: React Native no cuenta como React', () => {
    expect(canon('Experience with React Native and React')).toEqual(['reactNative', 'react']);
  });

  it('siglas estrictas: solo en mayúsculas y palabra completa', () => {
    expect(canon('Strong TS skills')).toEqual(['typescript']);
    expect(canon('ts files')).toEqual([]);
    expect(canon('TSX components')).toEqual([]);
    expect(canon('the RN app')).toEqual(['reactNative']);
  });

  it('no confunde palabras comunes', () => {
    expect(canon('Next steps: join our solid team at a node of the network')).toEqual([]);
  });

  it('conserva la forma original', () => {
    expect(n.findMentions('We use React-Native')[0]?.form).toBe('React-Native');
  });
});

describe('TechNormalizer.resolve', () => {
  it('resuelve términos sueltos', () => {
    expect(n.resolve('RTK')).toEqual(['reduxToolkit']);
    expect(n.resolve('Redux Toolkit')).toEqual(['reduxToolkit']);
    expect(n.resolve('Kotlin')).toEqual([]);
  });
});

describe('TechNormalizer.formatForCv', () => {
  it('forma de la oferta + preferida entre paréntesis', () => {
    expect(n.formatForCv('reactNative', 'React-Native')).toBe('React-Native (React Native)');
    expect(n.formatForCv('react', 'React.js')).toBe('React.js (React)');
  });

  it('si la oferta usa la preferida, añade la sigla', () => {
    expect(n.formatForCv('reactNative', 'React Native')).toBe('React Native (RN)');
    expect(n.formatForCv('typescript', 'TypeScript')).toBe('TypeScript (TS)');
  });

  it('sigla en la oferta → sigla (nombre completo)', () => {
    expect(n.formatForCv('typescript', 'TS')).toBe('TS (TypeScript)');
  });
});

describe('new technologies', () => {
  it.each([
    ['Vitest', 'vitest'],
    ['Cypress', 'cypress'],
    ['Selenium', 'selenium'],
    ['pytest', 'pytest'],
    ['PostgreSQL', 'postgresql'],
    ['Postgres', 'postgresql'],
    ['MySQL', 'mysql'],
    ['SQL Server', 'sqlServer'],
    ['MSSQL', 'sqlServer'],
    ['SQLite', 'sqlite'],
    ['MariaDB', 'mariadb'],
    ['Oracle Database', 'oracleDatabase'],
    ['API REST', 'rest'],
    ['arquitectura hexagonal', 'hexagonal'],
    ['Puertos y adaptadores', 'hexagonal'],
  ])('%s → %s', (text, expected) => {
    expect(n.resolve(text)).toEqual([expected]);
  });

  it('Oracle alone is a company, not a database', () => {
    expect(canon('Consulting at Oracle')).toEqual([]);
  });
});

describe('generic terms, in English and Spanish', () => {
  it.each([
    ['testing', ['testing']],
    ['testeo', ['testing']],
    ['automated tests', ['testing']],
    ['pruebas automatizadas', ['testing']],
    ['tests automáticos', ['testing']],
    ['unit tests', ['unitTests']],
    ['pruebas unitarias', ['unitTests']],
    ['integration testing', ['integrationTests']],
    ['pruebas de integración', ['integrationTests']],
    ['e2e tests', ['e2eTests']],
    ['end-to-end testing', ['e2eTests']],
    ['pruebas de extremo a extremo', ['e2eTests']],
    ['front-end tests', ['frontTests']],
    ['automated frontend testing', ['frontTests']],
    ['pruebas automatizadas de front', ['frontTests']],
    ['testing de frontend', ['frontTests']],
    ['code reviews', ['codeReview']],
    ['Revisiones de código', ['codeReview']],
    ['fullstack', ['fullStack']],
    ['Full-Stack', ['fullStack']],
    ['back-end', ['backend']],
    ['desarrollo backend', ['backend']],
    ['Desarrollo de back', ['backend']],
    ['desarrollo de back-end', ['backend']],
    ['Scrum', ['scrum']],
    ['Agile', ['agile']],
    ['metodologías ágiles', ['agile']],
    ['teamwork', ['teamwork']],
    ['Trabajo en equipo', ['teamwork']],
    ['best practices', ['bestPractices']],
    ['buenas prácticas', ['bestPractices']],
    ['relational databases', ['relationalDatabases']],
    ['bases de datos relacionales', ['relationalDatabases']],
    ['DB relacionales', ['relationalDatabases']],
    ['unit/integration tests', ['integrationTests', 'unitTests']],
    ['unit, integration and e2e tests', ['e2eTests', 'integrationTests', 'unitTests']],
    ['tests unitarios y de integración', ['integrationTests', 'unitTests']],
    ['pruebas unit/integración', ['integrationTests', 'unitTests']],
  ])('%s → %j', (term, expected) => {
    expect(n.resolve(term)).toEqual(expected);
  });

  it('does not steal from longer technologies', () => {
    expect(canon('React Testing Library')).toEqual(['rtl']);
    expect(canon('Frontend Testing Library')).toEqual(['rtl']);
    expect(canon('Test-Driven Development')).toEqual(['tdd']);
    expect(canon('Continuous Integration tests')).toEqual(['cicd', 'testing']);
  });

  it('ignores common phrases', () => {
    expect(canon('Rolled the release back and called back')).toEqual([]);
    expect(canon('Owned features end to end, sent test builds and ran the rest of the pruebas de concepto')).toEqual([]);
  });

  it('every variant resolves to its own entry, whatever its accents, hyphens and spaces', () => {
    for (const entry of TECH_CATALOG) {
      for (const v of [...entry.variants, ...(entry.strictVariants ?? [])]) {
        const forms = [v, v.normalize('NFD'), v.normalize('NFD').replace(/\p{M}/gu, ''), v.replace(/ /g, '  '), v.replace(/-/g, '\u2011')];
        for (const form of forms) expect([form, n.resolve(form)]).toEqual([form, [entry.canonical]]);
      }
    }
  });
});

describe('TechNormalizer.resolve: what is left around the technology', () => {
  it.each([
    ['APIs REST', ['rest']],
    ['experience with React', ['react']],
    ['conocimientos de Docker', ['docker']],
    ['React / Redux', ['react', 'redux']],
    ['Redux and React', ['react', 'redux']],
    ['React & unit tests', ['react', 'unitTests']],
  ])('%s → %j', (term, expected) => {
    expect(n.resolve(term)).toEqual(expected);
  });

  it.each([
    'Java with Docker',
    'React 18+',
    'JavaScript frameworks',
    'advanced React',
    'backend tests',
    'React testing',
    'REST API testing',
    'API testing',
    'testing de APIs',
    'non-relational databases',
  ])('%s stays unresolved', (term) => {
    expect(n.resolve(term)).toEqual([]);
  });
});

describe('TechNormalizer.backedBy', () => {
  const backs = (text: string) => [...n.backedBy(text)].sort();

  it.each([
    ['Jest', ['jest', 'testing', 'unitTests']],
    ['Cypress', ['cypress', 'e2eTests', 'frontTests', 'testing']],
    ['pytest', ['pytest', 'testing', 'unitTests']],
    ['TDD', ['tdd', 'testing']],
    ['React Testing Library', ['frontTests', 'rtl', 'testing']],
    ['MySQL', ['mysql', 'relationalDatabases']],
    ['Unit tests', ['testing', 'unitTests']],
    ['testing', ['testing']],
    ['relational databases', ['relationalDatabases']],
    ['Node.js', ['nodejs']],
    ['Clean Code', []],
  ])('%s proves %j', (text, expected) => {
    expect(backs(text)).toEqual(expected);
  });

  it.each([
    'No back-end experience',
    'Used non-relational databases',
    'Delivered without testing',
    'Sin backend propio',
    'Worked with the backend team',
    'Coordinado con el equipo de backend',
  ])('"%s" states nothing', (text) => {
    expect(backs(text)).toEqual([]);
  });

  it('an agile team is a way of working, not somebody else', () => {
    expect(backs('Worked in an agile team')).toEqual(['agile']);
  });
});

describe('TechNormalizer.formatForCv with longer terms', () => {
  it('compares the alternative with the technology inside the term', () => {
    expect(n.formatForCv('docker', 'conocimientos de Docker')).toBe('conocimientos de Docker');
  });

  it('leaves generic and compound terms as the posting wrote them', () => {
    expect(n.formatForCv('testing', 'pruebas automatizadas')).toBe('pruebas automatizadas');
    expect(n.formatForCv('react+redux', 'React / Redux')).toBe('React / Redux');
  });
});
