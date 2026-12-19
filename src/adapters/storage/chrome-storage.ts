import { z } from 'zod';
import { type AnswersPort, type ApiKeyPort, type LlmEngine, type LlmEnginePort, ProfileError, type StoragePort } from '../../application/ports';
import type { SavedAnswer } from '../../domain/form/model';
import { questionKey } from '../../domain/form/propose-fill';
import type { MasterProfile } from '../../domain/model';
import { parseProfile } from './profile-schema';

/** Lo que se usa de chrome.storage.StorageArea. */
export interface KeyValueArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}

const API_KEY = 'apiKey';
const PROFILE_KEY = 'profile';
const APPLICATION_PREFIX = 'application:';
const ANSWERS_KEY = 'answers';
const DEBUGGER_MODE_KEY = 'debuggerMode';
const LLM_ENGINE_KEY = 'llmEngine';
const answersSchema = z.array(z.object({ question: z.string(), answer: z.string(), company: z.string().optional() }));

export class ChromeStorage implements StoragePort, ApiKeyPort, AnswersPort, LlmEnginePort {
  constructor(private readonly area: KeyValueArea = chrome.storage.local) {}

  async loadProfile(): Promise<MasterProfile> {
    const stored = (await this.area.get(PROFILE_KEY))[PROFILE_KEY];
    if (stored === undefined) throw new ProfileError('missing', ['Aún no has importado tu perfil']);
    return parseProfile(stored);
  }

  async saveProfile(profile: MasterProfile): Promise<void> {
    await this.area.set({ [PROFILE_KEY]: parseProfile(profile) });
  }

  async loadApiKey(): Promise<string | null> {
    const key = (await this.area.get(API_KEY))[API_KEY];
    return typeof key === 'string' ? key : null;
  }

  async saveApiKey(key: string): Promise<void> {
    await this.area.set({ [API_KEY]: key });
  }

  async deleteApiKey(): Promise<void> {
    await this.area.remove(API_KEY);
  }

  /** Por defecto la CLI: no necesita API key ni crédito. */
  async loadLlmEngine(): Promise<LlmEngine> {
    return (await this.area.get(LLM_ENGINE_KEY))[LLM_ENGINE_KEY] === 'api' ? 'api' : 'cli';
  }

  async saveLlmEngine(engine: LlmEngine): Promise<void> {
    await this.area.set({ [LLM_ENGINE_KEY]: engine });
  }

  async loadDebuggerMode(): Promise<boolean> {
    return (await this.area.get(DEBUGGER_MODE_KEY))[DEBUGGER_MODE_KEY] === true;
  }

  async saveDebuggerMode(on: boolean): Promise<void> {
    await this.area.set({ [DEBUGGER_MODE_KEY]: on });
  }

  async loadAnswers(): Promise<SavedAnswer[]> {
    const parsed = answersSchema.safeParse((await this.area.get(ANSWERS_KEY))[ANSWERS_KEY] ?? []);
    return parsed.success ? parsed.data : [];
  }

  async saveAnswers(answers: SavedAnswer[]): Promise<void> {
    const replaced = new Set(answers.map((a) => questionKey(a.question)));
    const kept = (await this.loadAnswers()).filter((a) => !replaced.has(questionKey(a.question)));
    await this.area.set({ [ANSWERS_KEY]: [...kept, ...answers] });
  }

  async deleteAnswer(question: string): Promise<void> {
    const key = questionKey(question);
    await this.area.set({ [ANSWERS_KEY]: (await this.loadAnswers()).filter((a) => questionKey(a.question) !== key) });
  }

  /** Una clave por candidatura: añadir a un array común podría perder entradas simultáneas. */
  async saveApplication(entry: Parameters<StoragePort['saveApplication']>[0]): Promise<void> {
    await this.area.set({ [`${APPLICATION_PREFIX}${entry.createdAt}:${entry.posting.url}`]: entry });
  }
}
