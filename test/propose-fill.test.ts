import type { MasterProfile } from '../src/domain/model';
import type { FormField, SavedAnswer } from '../src/domain/form/model';
import { questionKey } from '../src/domain/form/propose-fill';
import { proposeFill, writtenForOtherCompany } from '../src/domain/form/propose-fill';
import { profile } from './fixtures';

const field = (key: string, label: string, extra: Partial<FormField> = {}): FormField => ({
  key, label, kind: 'text', required: false, currentValue: '', ...extra,
});
const fullProfile = {
  ...profile,
  name: 'María José García',
  contact: { ...profile.contact, phone: '+34 600 000 000', linkedin: 'https://linkedin.com/in/mj', github: 'https://github.com/mj' },
};
const proposed = (fields: FormField[], p: MasterProfile = fullProfile, answers: SavedAnswer[] = []) =>
  Object.fromEntries(proposeFill(fields, p, answers).map((x) => [x.field.key, [x.source, x.value]]));

describe('proposeFill', () => {
  it('reconoce los campos de Greenhouse', () => {
    expect(
      proposed([
        field('id:first_name', 'First Name', { autocomplete: 'given-name', required: true }),
        field('id:last_name', 'Last Name', { autocomplete: 'family-name' }),
        field('id:email', 'Email', { autocomplete: 'email' }),
        field('id:phone', 'Phone', { inputType: 'tel' }),
        field('id:resume', 'Resume/CV', { kind: 'file' }),
        field('id:cover_letter', 'Cover Letter', { kind: 'file' }),
        field('id:question_1', 'LinkedIn Profile'),
        field('id:question_2', 'GitHub'),
      ]),
    ).toEqual({
      'id:first_name': ['firstName', 'María'],
      'id:last_name': ['lastName', 'José García'],
      'id:email': ['email', 'mati@example.com'],
      'id:phone': ['phone', '+34 600 000 000'],
      'id:resume': ['resume', ''],
      'id:cover_letter': [null, ''],
      'id:question_1': ['linkedin', 'https://linkedin.com/in/mj'],
      'id:question_2': ['github', 'https://github.com/mj'],
    });
  });

  it('reconoce etiquetas en español y el nombre completo', () => {
    expect(
      proposed([
        field('name:nombre', 'Nombre'),
        field('name:apellidos', 'Apellidos'),
        field('name:full', 'Nombre completo'),
        field('name:mail', 'Correo electrónico'),
        field('name:tel', 'Teléfono móvil'),
        field('name:city', 'Ciudad'),
        field('name:cv', 'Currículum', { kind: 'file' }),
      ]),
    ).toEqual({
      'name:nombre': ['firstName', 'María'],
      'name:apellidos': ['lastName', 'José García'],
      'name:full': ['fullName', 'María José García'],
      'name:mail': ['email', 'mati@example.com'],
      'name:tel': ['phone', '+34 600 000 000'],
      'name:city': ['location', 'Barcelona'],
      'name:cv': ['resume', ''],
    });
  });

  it('no adivina preguntas ni desplegables', () => {
    expect(
      proposed([
        field('id:q1', "What's the name you'd prefer us to use throughout the interview process?"),
        field('id:q2', 'What is the address from which you plan on working?'),
        field('id:q3', 'Why Anthropic?', { kind: 'textarea', required: true }),
        field('id:country', 'Country', { kind: 'custom' }),
        field('id:q4', 'Have you previously worked at or consulted for GitLab?', { kind: 'custom' }),
      ]),
    ).toEqual({ 'id:q1': [null, ''], 'id:q2': [null, ''], 'id:q3': [null, ''], 'id:country': [null, ''], 'id:q4': [null, ''] });
  });

  it('si el perfil no tiene el dato, no propone nada', () => {
    expect(proposed([field('id:phone', 'Phone', { inputType: 'tel' })], profile)).toEqual({ 'id:phone': [null, ''] });
  });
});

describe('proposeFill con respuestas guardadas', () => {
  const answers: SavedAnswer[] = [
    { question: 'Will you require visa sponsorship?', answer: 'No' },
    { question: 'When can you start?', answer: 'In 1 month' },
    { question: 'Gender', answer: 'Decline to self identify' },
  ];

  it('las usa si la pregunta es la misma, aunque cambien mayúsculas, signos o el asterisco', () => {
    expect(
      proposed(
        [
          field('id:q1', 'Will you require visa sponsorship', { kind: 'custom' }),
          field('id:q2', 'WHEN can you start?'),
          field('id:q3', 'Gender', { kind: 'select', options: ['Male', 'Female', 'Decline To Self-Identify'] }),
        ],
        fullProfile,
        answers,
      ),
    ).toEqual({
      'id:q1': ['saved', 'No'],
      'id:q2': ['saved', 'In 1 month'],
      'id:q3': ['saved', 'Decline To Self-Identify'],
    });
  });

  it('en un select solo propone una respuesta que esté entre las opciones', () => {
    expect(proposed([field('id:q', 'Gender', { kind: 'select', options: ['Male', 'Female'] })], fullProfile, answers)).toEqual({ 'id:q': [null, ''] });
  });

  it('en unas casillas propone las opciones guardadas que existen, con su texto exacto', () => {
    const languages = field('id:l', 'Language Skill(s)', { kind: 'multi', options: ['English', 'Español'] });
    expect(proposed([languages], fullProfile, [{ question: 'Language skill(s)', answer: 'english\nEspanol' }])).toEqual({
      'id:l': ['saved', 'English\nEspañol'],
    });
    // Si una de las guardadas no está en esta pregunta, no propone nada: la respuesta sería otra
    expect(proposed([languages], fullProfile, [{ question: 'Language Skill(s)', answer: 'English\nFrench' }])).toEqual({ 'id:l': [null, ''] });
  });

  it('nunca propone una aceptación legal, aunque esté guardada', () => {
    const read = field('id:r', 'I confirm I have read the above.', { kind: 'multi', options: ['I confirm I have read the above.'] });
    const notes = field('id:n', 'We may use AI notetakers', { kind: 'select', options: ['Yes, I consent', 'No, I do not consent'] });
    const saved = [
      { question: read.label, answer: 'I confirm I have read the above.' },
      { question: notes.label, answer: 'Yes, I consent' },
    ];
    expect(proposed([read, notes], fullProfile, saved)).toEqual({ 'id:r': [null, ''], 'id:n': [null, ''] });
  });

  it('reconoce aceptaciones en español, alemán, GDPR y firmas en campos de texto, aunque estén guardadas', () => {
    const legal = [
      field('id:es', '¿Aceptas la política de privacidad?', { kind: 'select', options: ['Sí', 'No'] }),
      field('id:terms', 'He leído y acepto los términos', { kind: 'select', options: ['Sí', 'No'] }),
      field('id:gdpr', 'GDPR', { kind: 'select', options: ['I accept', 'I do not accept'] }),
      field('id:de', 'Datenschutz', { kind: 'select', options: ['Ja', 'Nein'] }),
      field('id:data', 'Talent pool', { kind: 'select', options: ['You may keep my data for future data processing', 'No'] }),
      field('id:sign', 'Electronic signature: type your full name', { kind: 'text' }),
      field('id:firma', 'Firma', { kind: 'text' }),
      field('id:agree', 'Type I AGREE if you accept the terms above', { kind: 'textarea' }),
    ];
    const saved = legal.map((f) => ({ question: f.label, answer: f.options?.[0] ?? 'María José García' }));
    expect(proposed(legal, fullProfile, saved)).toEqual(Object.fromEntries(legal.map((f) => [f.key, [null, '']])));
  });

  it('las preguntas normales con palabras parecidas no son aceptaciones legales', () => {
    const normal = [
      field('id:remote', '¿Aceptarías trabajar en remoto?', { kind: 'select', options: ['Sí', 'No'] }),
      field('id:hybrid', 'Would you accept a hybrid role?', { kind: 'select', options: ['Yes', 'No'] }),
      field('id:why', 'Why do you want to join us?', { kind: 'textarea' }),
    ];
    const saved = normal.map((f) => ({ question: f.label, answer: f.options?.[0] ?? 'Because.' }));
    expect(proposed(normal, fullProfile, saved)).toEqual({ 'id:remote': ['saved', 'Sí'], 'id:hybrid': ['saved', 'Yes'], 'id:why': ['saved', 'Because.'] });
  });

  it('una pregunta normal con "authorized" no es una aceptación legal', () => {
    const work = field('id:w', 'Are you authorized to work in the country?', { kind: 'select', options: ['Yes', 'No'] });
    expect(proposed([work], fullProfile, [{ question: work.label, answer: 'Yes' }])).toEqual({ 'id:w': ['saved', 'Yes'] });
  });

  it('propone la ubicación del perfil en un desplegable propio, para elegirla en la página', () => {
    const p = { ...fullProfile, contact: { ...fullProfile.contact, location: 'Barcelona' } };
    expect(proposed([field('field:_systemfield_location', 'Location', { kind: 'custom' })], p)).toEqual({ 'field:_systemfield_location': ['location', 'Barcelona'] });
  });

  it('el perfil manda sobre una respuesta guardada', () => {
    expect(proposed([field('id:e', 'Email', { autocomplete: 'email' })], fullProfile, [{ question: 'Email', answer: 'otro@x.com' }])).toEqual({ 'id:e': ['email', 'mati@example.com'] });
  });

  it('questionKey ignora mayúsculas, acentos, signos y espacios', () => {
    expect(questionKey('  ¿Necesitas VISADO? * ')).toBe(questionKey('necesitas visado'));
  });
});

describe('empresa de una respuesta guardada', () => {
  const why = field('id:why', 'Why do you want to join us?', { kind: 'textarea' });

  it('la propuesta guardada lleva la empresa para la que se escribió', () => {
    const [p] = proposeFill([why], fullProfile, [{ question: why.label, answer: 'I love Acme.', company: 'Acme' }]);
    expect(p).toMatchObject({ source: 'saved', value: 'I love Acme.', savedFor: 'Acme' });
  });

  it('sin empresa guardada (respuestas antiguas) no hay savedFor', () => {
    const [p] = proposeFill([why], fullProfile, [{ question: why.label, answer: 'Because.' }]);
    expect(p).not.toHaveProperty('savedFor');
  });

  it.each([
    ['otra empresa y la nombra', 'Acme', 'I love Acme.', 'Globex', 'Acme'],
    ['la misma empresa (sin acentos ni mayúsculas)', 'Acmé', 'I love Acme.', 'ACME', null],
    ['otra empresa, pero no la nombra', 'Acme', 'I love the product.', 'Globex', null],
    ['sin empresa guardada', undefined, 'I love Acme.', 'Globex', null],
    ['sin análisis, y la nombra', 'Acme', 'I love Acme.', null, 'Acme'],
    ['sin análisis, y no la nombra', 'Acme', 'I love it.', null, null],
  ])('aviso: %s', (_, savedFor, value, company, expected) => {
    expect(writtenForOtherCompany(savedFor, value, company)).toBe(expected);
  });
});
