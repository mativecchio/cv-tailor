/**
 * Diccionario de tecnologías.
 *
 * - `preferred`: forma más común; se usa como variante entre paréntesis.
 * - `variants`: formas tolerantes (case-insensitive, palabra completa).
 * - `strictVariants`: siglas ambiguas (TS, RN…) que solo cuentan con
 *   mayúsculas exactas y como palabra completa, para evitar falsos positivos.
 */
export interface TechEntry {
  canonical: string;
  preferred: string;
  variants: string[];
  strictVariants?: string[];
}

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
    variants: ['Hexagonal Architecture', 'Ports and Adapters', 'Ports & Adapters', 'Hexagonal'],
  },
  { canonical: 'cleanArchitecture', preferred: 'Clean Architecture', variants: ['Clean Architecture'] },
  { canonical: 'solid', preferred: 'SOLID', variants: ['SOLID principles'], strictVariants: ['SOLID'] },
  { canonical: 'mvvm', preferred: 'MVVM', variants: ['Model-View-ViewModel'], strictVariants: ['MVVM'] },
  { canonical: 'rest', preferred: 'REST APIs', variants: ['REST API', 'REST APIs', 'RESTful', 'RESTful APIs'], strictVariants: ['REST'] },
  { canonical: 'tailwind', preferred: 'Tailwind CSS', variants: ['Tailwind CSS', 'TailwindCSS', 'Tailwind'] },
  { canonical: 'sass', preferred: 'Sass', variants: ['Sass', 'SCSS'] },
  { canonical: 'styledComponents', preferred: 'styled-components', variants: ['styled-components', 'Styled Components'] },
  { canonical: 'oauth', preferred: 'OAuth', variants: ['OAuth', 'OAuth2', 'OAuth 2.0'] },
  { canonical: 'git', preferred: 'Git', variants: ['Git'] },
  { canonical: 'docker', preferred: 'Docker', variants: ['Docker'] },
  { canonical: 'kubernetes', preferred: 'Kubernetes', variants: ['Kubernetes'], strictVariants: ['K8s', 'k8s'] },
  { canonical: 'aws', preferred: 'AWS', variants: ['Amazon Web Services'], strictVariants: ['AWS'] },
];
