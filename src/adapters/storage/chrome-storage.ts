import { type ApiKeyPort, ProfileError, type StoragePort } from '../../application/ports';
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

export class ChromeStorage implements StoragePort, ApiKeyPort {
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

  /** Una clave por candidatura: añadir a un array común podría perder entradas simultáneas. */
  async saveApplication(entry: Parameters<StoragePort['saveApplication']>[0]): Promise<void> {
    await this.area.set({ [`${APPLICATION_PREFIX}${entry.createdAt}:${entry.posting.url}`]: entry });
  }
}
