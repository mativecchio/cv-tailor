import { cvFileName } from '../src/domain/cv/cv-file-name';

describe('cvFileName', () => {
  it.each([
    ['Ada Ejemplo', 'Acme', 'CV_Ada_Ejemplo_Acme.pdf'],
    ['José Núñez', 'L’Oréal S.A.', 'CV_Jose_Nunez_L_Oreal_S_A.pdf'],
    ['Ada', 'A/B: "Test"', 'CV_Ada_A_B_Test.pdf'],
    ['Ada', '  ', 'CV_Ada.pdf'],
    ['Ada', '楽天', 'CV_Ada_楽天.pdf'],
  ])('%s + %s → %s', (name, company, expected) => expect(cvFileName(name, company)).toBe(expected));
});
