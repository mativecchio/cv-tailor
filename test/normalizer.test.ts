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
    expect(n.resolve('RTK')).toBe('reduxToolkit');
    expect(n.resolve('Redux Toolkit')).toBe('reduxToolkit');
    expect(n.resolve('Kotlin')).toBeNull();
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
