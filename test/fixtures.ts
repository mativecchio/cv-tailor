import type { JobPosting, MasterProfile } from '../src/domain/model';

export const profile: MasterProfile = {
  name: 'Mati',
  headline: 'Senior React / React Native Developer',
  contact: { email: 'mati@example.com', location: 'Barcelona' },
  summary: '',
  experiences: [
    {
      id: 'initech',
      company: 'Initech',
      role: 'Frontend Developer',
      start: '01/2024',
      bullets: [
        { id: 'initech-1', text: 'Built booking flows in ReactJS and TypeScript for a travel booking platform' },
        { id: 'initech-2', text: 'Set up CI/CD with GitHub Actions and enforced TDD with Jest' },
      ],
    },
    {
      id: 'globex',
      company: 'Globex',
      role: 'Frontend Architect',
      start: '03/2023',
      bullets: [
        { id: 'globex-1', text: 'Defined MVVM-per-feature architecture for React Native apps' },
        { id: 'globex-2', text: 'Applied Ports and Adapters to decouple API clients; mentoring of 4 devs' },
      ],
    },
  ],
  extraSkills: ['RTK', 'Expo'],
  languages: [{ name: 'English', level: 'B2' }],
  education: [],
};

export const posting: JobPosting = {
  url: 'https://boards.greenhouse.io/acme/jobs/1',
  title: 'Senior Mobile Engineer',
  company: 'Acme',
  language: 'en',
  rawText: '',
  requirements: [
    { term: 'React-Native', priority: 'must' },
    { term: 'React.js', priority: 'must' },
    { term: 'TS', priority: 'must' },
    { term: 'Redux Toolkit', priority: 'must' },
    { term: 'Hexagonal Architecture', priority: 'nice' },
    { term: 'Kotlin', priority: 'nice' },
    { term: 'Mentoring', priority: 'nice' },
  ],
};
