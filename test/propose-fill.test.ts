import type { MasterProfile } from '../src/domain/model';
import type { FormField, SavedAnswer } from '../src/domain/form/model';
import { questionKey } from '../src/domain/form/propose-fill';
import { proposeFill } from '../src/domain/form/propose-fill';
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

  it('el perfil manda sobre una respuesta guardada', () => {
    expect(proposed([field('id:e', 'Email', { autocomplete: 'email' })], fullProfile, [{ question: 'Email', answer: 'otro@x.com' }])).toEqual({ 'id:e': ['email', 'mati@example.com'] });
  });

  it('questionKey ignora mayúsculas, acentos, signos y espacios', () => {
    expect(questionKey('  ¿Necesitas VISADO? * ')).toBe(questionKey('necesitas visado'));
  });
});
