/**
 * Diccionario de tecnologías.
 *
 * - `preferred`: forma más común; se usa como variante entre paréntesis.
 * - `variants`: formas tolerantes (case-insensitive, palabra completa).
 * - `strictVariants`: siglas ambiguas (TS, RN…) que solo cuentan con
 *   mayúsculas exactas y como palabra completa, para evitar falsos positivos.
 * - `patterns`: regex sources, for forms a plain variant cannot express ("unit" in "unit/integration tests").
 *
 * Accents never count, and a space or a hyphen matches a space, a hyphen or nothing: "back end"
 * covers "back-end" and "backend".
 */
export interface TechEntry {
  canonical: string;
  preferred: string;
  variants: string[];
  strictVariants?: string[];
  patterns?: string[];
  category?: TechCategory;
}

/** Marks a generic term ("testing"), which is not a technology. */
export interface TechCategory {
  /** The only entries that prove it, besides the profile stating it. Never inferred beyond this list. */
  backedBy: string[];
  /** Also names a group of people: "worked with the backend team" does not state backend. */
  discipline?: boolean;
}

const KIND = '(?:unit|integration|e2e|end to end)';
const AND = '\\s{0,4}(?:,\\s{0,4}(?:and|or)\\b|,|/|&|\\band\\b|\\bor\\b)\\s{0,4}';
/** A kind of tests listed before others: "unit" in "unit, integration and e2e tests". */
const listedBefore = (kind: string) => `${kind}(?=(?:${AND}${KIND})+[\\s-]{1,4}test(?:s|ing)?(?![A-Za-z0-9]))`;

const KIND_ES = '(?:unit(?:ari[oa]s?)?|(?:de )?integracion|(?:de )?e2e|(?:de )?extremo a extremo)';
const AND_ES = '\\s{0,4}(?:,|/|&|\\b(?:[yeou]|ni)\\b)\\s{0,4}';
/** A kind of tests listed after others: "integración" in "tests unitarios y de integración". */
const listedAfter = (kind: string) =>
  `(?<=(?<![A-Za-z0-9])(?:tests?|testing|pruebas?) ${KIND_ES}(?:${AND_ES}${KIND_ES})*${AND_ES}(?:de )?)${kind}`;

const FRONT = 'front(?: end)?(?! office)';
const AUTOMATED_ES = '(?:automatizad[oa]s?|automatic[oa]s?)';

export const TECH_CATALOG: TechEntry[] = [
  { canonical: 'react', preferred: 'React', variants: ['React', 'React.js', 'ReactJS', 'React JS'] },
  {
    canonical: 'reactNative',
    preferred: 'React Native',
    variants: ['React Native', 'React-Native', 'ReactNative'],
    strictVariants: ['RN'],
  },
  { canonical: 'typescript', preferred: 'TypeScript', variants: ['TypeScript', 'Type Script'], strictVariants: ['TS'] },
  { canonical: 'javascript', preferred: 'JavaScript', variants: ['JavaScript', 'ECMAScript'], strictVariants: ['JS', 'ES6'] },
  { canonical: 'nextjs', preferred: 'Next.js', variants: ['Next.js', 'NextJS', 'Next JS'] },
  { canonical: 'nodejs', preferred: 'Node.js', variants: ['Node.js', 'NodeJS', 'Node JS'], strictVariants: ['Node'] },
  { canonical: 'expo', preferred: 'Expo', variants: ['Expo', 'Expo SDK', 'EAS'] },
  { canonical: 'redux', preferred: 'Redux', variants: ['Redux'] },
  { canonical: 'reduxToolkit', preferred: 'Redux Toolkit', variants: ['Redux Toolkit', 'Redux-Toolkit'], strictVariants: ['RTK'] },
  { canonical: 'reactQuery', preferred: 'TanStack Query', variants: ['TanStack Query', 'React Query', 'React-Query'] },
  { canonical: 'graphql', preferred: 'GraphQL', variants: ['GraphQL', 'Graph QL'], strictVariants: ['GQL'] },
  { canonical: 'jest', preferred: 'Jest', variants: ['Jest'] },
  { canonical: 'rtl', preferred: 'React Testing Library', variants: ['React Testing Library', 'Testing Library'], strictVariants: ['RTL'] },
  { canonical: 'detox', preferred: 'Detox', variants: ['Detox'] },
  { canonical: 'cicd', preferred: 'CI/CD', variants: ['CI/CD', 'CI-CD', 'CICD', 'Continuous Integration', 'Continuous Delivery'] },
  { canonical: 'githubActions', preferred: 'GitHub Actions', variants: ['GitHub Actions', 'Github Actions', 'GH Actions'] },
  { canonical: 'tdd', preferred: 'TDD', variants: ['Test-Driven Development', 'Test Driven Development'], strictVariants: ['TDD'] },
  {
    canonical: 'hexagonal',
    preferred: 'Hexagonal Architecture',
    variants: ['Hexagonal Architecture', 'Ports and Adapters', 'Ports & Adapters', 'Hexagonal', 'Arquitectura hexagonal', 'Puertos y adaptadores'],
  },
  { canonical: 'cleanArchitecture', preferred: 'Clean Architecture', variants: ['Clean Architecture'] },
  { canonical: 'solid', preferred: 'SOLID', variants: ['SOLID principles'], strictVariants: ['SOLID'] },
  { canonical: 'mvvm', preferred: 'MVVM', variants: ['Model-View-ViewModel'], strictVariants: ['MVVM'] },
  { canonical: 'rest', preferred: 'REST APIs', variants: ['REST API', 'REST APIs', 'RESTful', 'RESTful APIs', 'API REST', 'APIs REST'], strictVariants: ['REST'] },
  { canonical: 'tailwind', preferred: 'Tailwind CSS', variants: ['Tailwind CSS', 'TailwindCSS', 'Tailwind'] },
  { canonical: 'sass', preferred: 'Sass', variants: ['Sass', 'SCSS'] },
  { canonical: 'styledComponents', preferred: 'styled-components', variants: ['styled-components', 'Styled Components'] },
  { canonical: 'oauth', preferred: 'OAuth', variants: ['OAuth', 'OAuth2', 'OAuth 2.0'] },
  { canonical: 'git', preferred: 'Git', variants: ['Git'] },
  { canonical: 'docker', preferred: 'Docker', variants: ['Docker'] },
  { canonical: 'kubernetes', preferred: 'Kubernetes', variants: ['Kubernetes'], strictVariants: ['K8s', 'k8s'] },
  { canonical: 'aws', preferred: 'AWS', variants: ['Amazon Web Services'], strictVariants: ['AWS'] },
  { canonical: 'vitest', preferred: 'Vitest', variants: ['Vitest'] },
  { canonical: 'cypress', preferred: 'Cypress', variants: ['Cypress', 'Cypress.io'] },
  { canonical: 'selenium', preferred: 'Selenium', variants: ['Selenium'] },
  { canonical: 'pytest', preferred: 'pytest', variants: ['pytest'] },
  { canonical: 'postgresql', preferred: 'PostgreSQL', variants: ['PostgreSQL', 'Postgres'] },
  { canonical: 'mysql', preferred: 'MySQL', variants: ['MySQL'] },
  { canonical: 'sqlServer', preferred: 'SQL Server', variants: ['SQL Server', 'Microsoft SQL Server', 'MS SQL Server', 'MSSQL', 'MS SQL'] },
  { canonical: 'sqlite', preferred: 'SQLite', variants: ['SQLite'] },
  { canonical: 'mariadb', preferred: 'MariaDB', variants: ['MariaDB'] },
  { canonical: 'oracleDatabase', preferred: 'Oracle Database', variants: ['Oracle Database', 'Oracle DB'] }, // "Oracle" alone is a company

  // ---------- Generic terms ----------
  {
    canonical: 'testing',
    preferred: 'Testing',
    variants: ['Testing', 'Tests', 'Testeo', 'Test suite', 'Test suites', 'Automated tests', 'Automated testing', 'Test automation', 'Pruebas de software'],
    patterns: [`(?:tests?|testing|pruebas?) ${AUTOMATED_ES}`],
    category: {
      backedBy: [
        'jest', 'vitest', 'cypress', 'detox', 'selenium', 'pytest', 'rtl', 'tdd',
        'unitTests', 'integrationTests', 'e2eTests', 'frontTests',
      ],
      discipline: true,
    },
  },
  {
    canonical: 'unitTests',
    preferred: 'Unit tests',
    variants: ['Unit tests', 'Unit test', 'Unit testing', 'Pruebas unitarias', 'Prueba unitaria', 'Tests unitarios', 'Test unitario', 'Testing unitario', 'Pruebas unit'],
    patterns: [listedBefore('unit'), listedAfter('unit(?:ari[oa]s?)?')],
    category: { backedBy: ['jest', 'vitest', 'pytest'] },
  },
  {
    canonical: 'integrationTests',
    preferred: 'Integration tests',
    variants: ['Integration tests', 'Integration test', 'Integration testing', 'Pruebas de integración', 'Prueba de integración', 'Tests de integración', 'Test de integración', 'Testing de integración'],
    patterns: [listedBefore('integration'), listedAfter('integracion')],
    category: { backedBy: [] },
  },
  {
    canonical: 'e2eTests',
    preferred: 'E2E tests',
    variants: ['E2E tests', 'E2E test', 'E2E testing', 'End to end tests', 'End to end test', 'End to end testing'],
    patterns: [
      '(?:tests?|testing|pruebas?) (?:de )?(?:e2e|end to end|extremo a extremo)',
      listedBefore('(?:e2e|end to end)'),
      listedAfter('(?:e2e|extremo a extremo)'),
    ],
    category: { backedBy: ['cypress', 'detox', 'selenium'] },
  },
  {
    canonical: 'frontTests',
    preferred: 'Frontend tests',
    variants: ['Frontend tests', 'Front tests'],
    patterns: [
      `(?:automated )?${FRONT} (?:automated )?test(?:s|ing)(?! library)`,
      `automated test(?:s|ing) (?:for|of) (?:the )?${FRONT}`,
      `(?:tests?|testing|pruebas?) (?:${AUTOMATED_ES} )?(?:de|del|en) (?:el )?${FRONT}`,
    ],
    category: { backedBy: ['cypress', 'rtl', 'detox', 'selenium'] },
  },
  {
    canonical: 'codeReview',
    preferred: 'Code review',
    variants: ['Code review', 'Code reviews', 'Code reviewing', 'Revisión de código', 'Revisiones de código'],
    category: { backedBy: [] },
  },
  { canonical: 'fullStack', preferred: 'Full stack', variants: ['Full stack'], patterns: ['full\\s-\\sstack'], category: { backedBy: [], discipline: true } },
  {
    canonical: 'backend',
    preferred: 'Backend',
    variants: ['Back end'],
    patterns: [
      'desarrollo (?:de |en )?back(?: end)?(?! (?:office|up|to)(?![a-z]))', // "back" alone is a common word
      'back\\s-\\send(?!\\s(?:users?|customers?|clients?|of|to)(?![a-z]))', // not "rolled back - end users"
    ],
    category: { backedBy: [], discipline: true },
  },
  { canonical: 'scrum', preferred: 'Scrum', variants: ['Scrum'], category: { backedBy: [] } },
  {
    canonical: 'agile',
    preferred: 'Agile',
    variants: ['Agile', 'Metodología ágil', 'Metodologías ágiles', 'Entorno ágil', 'Entornos ágiles', 'Desarrollo ágil'],
    category: { backedBy: [] },
  },
  {
    canonical: 'teamwork',
    preferred: 'Teamwork',
    variants: ['Teamwork', 'Trabajo en equipo'],
    // Not the verb: "helped the team work faster"
    patterns: [
      '(?<!\\b(?:help(?:ed|ing|s)?|lets?|makes?|made|making|keeps?|kept|gets?|got|enabl(?:e|ed|es|ing)) (?:(?:the|our|my|a|their|your|whole|entire) ){1,2}(?:\\w+ )?)team work',
    ],
    category: { backedBy: [] },
  },
  {
    canonical: 'bestPractices',
    preferred: 'Best practices',
    variants: ['Best practices', 'Best practice', 'Buenas prácticas', 'Mejores prácticas'],
    category: { backedBy: [] },
  },
  {
    canonical: 'relationalDatabases',
    preferred: 'Relational databases',
    variants: ['Relational databases', 'Relational database', 'Bases de datos relacionales', 'Base de datos relacional', 'DB relacionales', 'BBDD relacionales'],
    strictVariants: ['RDBMS'],
    category: { backedBy: ['postgresql', 'mysql', 'sqlServer', 'sqlite', 'mariadb', 'oracleDatabase'] },
  },
];

/**
 * Words around a technology that do not change what the posting asks for ("experience with React").
 * Levels, versions, "frameworks", "libraries", "tools" and "API" are left out on purpose: they do.
 */
export const FILLER_WORDS: ReadonlySet<string> = new Set(
  (
    'experience knowledge understanding familiarity using use working skill skills in with of the and or plus development ' +
    'methodology methodologies principles environment environments ' +
    'experiencia conocimiento conocimientos manejo uso dominio habilidades desarrollo metodologia metodologias principios ' +
    'entorno entornos en con de del la las el los y e o u'
  ).split(' '),
);
