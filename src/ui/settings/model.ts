import type { AnswersPort, ApiKeyPort, DebuggerModePort, LlmEngine, LlmEnginePort, StoragePort } from '../../application/ports';
import type { SavedAnswer } from '../../domain/form/model';
import type { MasterProfile } from '../../domain/model';

export interface SettingsDeps {
  storage: Pick<StoragePort, 'loadProfile' | 'saveProfile'> & ApiKeyPort & LlmEnginePort & Pick<AnswersPort, 'loadAnswers' | 'deleteAnswer'>;
  /** Lanza ProfileError si el archivo no es válido. */
  parseProfileJson(json: string): MasterProfile;
  /** Solo en la versión con permiso `debugger`. */
  debuggerMode?: DebuggerModePort;
}

export interface SettingsState {
  loading: boolean;
  llmEngine: LlmEngine;
  hasApiKey: boolean;
  keyDraft: string;
  keyError: string | null;
  profileSummary: string | null;
  profileIssues: string[];
  answers: SavedAnswer[];
  answersError: string | null;
  debuggerMode: boolean;
  /** Cambia en cada importación para vaciar el selector: permite reelegir el mismo archivo. */
  importCount: number;
}

export const initialState: SettingsState = {
  loading: true,
  llmEngine: 'cli',
  hasApiKey: false,
  keyDraft: '',
  keyError: null,
  profileSummary: null,
  profileIssues: [],
  answers: [],
  answersError: null,
  debuggerMode: false,
  importCount: 0,
};

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function summarize(profile: MasterProfile): string {
  const bullets = profile.experiences.reduce((n, e) => n + e.bullets.length, 0);
  const experiences = count(profile.experiences.length, 'experiencia', 'experiencias');
  return `${profile.name}: ${experiences}, ${count(bullets, 'bullet', 'bullets')}.`;
}
