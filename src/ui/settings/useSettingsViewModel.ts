import { useEffect, useState } from 'react';
import { ProfileError } from '../../application/ports';
import { initialState, type SettingsDeps, type SettingsState, summarize } from './model';

const profileIssues = (e: unknown, fallback: string) => (e instanceof ProfileError ? e.issues : [fallback]);

export function useSettingsViewModel({ storage, parseProfileJson }: SettingsDeps) {
  const [state, setState] = useState(initialState);
  const patch = (changes: Partial<SettingsState>) => setState((s) => ({ ...s, ...changes }));

  useEffect(() => {
    let active = true;
    const loadKey = storage.loadApiKey().then(
      (key): Partial<SettingsState> => ({ hasApiKey: key !== null }),
      (): Partial<SettingsState> => ({ keyError: 'No se pudo leer la API key.' }),
    );
    const loadProfile = storage.loadProfile().then(
      (profile): Partial<SettingsState> => ({ profileSummary: summarize(profile) }),
      (e: unknown): Partial<SettingsState> =>
        e instanceof ProfileError && e.kind === 'missing'
          ? {}
          : { profileIssues: profileIssues(e, 'No se pudo leer el perfil.') },
    );
    void Promise.all([loadKey, loadProfile]).then(([key, profile]) => {
      if (active) patch({ ...key, ...profile, loading: false });
    });
    return () => {
      active = false;
    };
  }, [storage]);

  return {
    state,
    canSaveKey: state.keyDraft.trim() !== '',
    editKey: (keyDraft: string) => patch({ keyDraft }),

    async saveKey() {
      try {
        await storage.saveApiKey(state.keyDraft.trim());
        patch({ hasApiKey: true, keyDraft: '', keyError: null });
      } catch {
        patch({ keyError: 'No se pudo guardar la API key.' });
      }
    },

    async deleteKey() {
      try {
        await storage.deleteApiKey();
        patch({ hasApiKey: false, keyError: null });
      } catch {
        patch({ keyError: 'No se pudo borrar la API key.' });
      }
    },

    async importProfile(file: Pick<File, 'text'>) {
      let result: Partial<SettingsState>;
      try {
        const profile = parseProfileJson(await file.text());
        await storage.saveProfile(profile);
        result = { profileSummary: summarize(profile), profileIssues: [] };
      } catch (e) {
        result = { profileIssues: profileIssues(e, 'No se pudo guardar el perfil.') };
      }
      setState((s) => ({ ...s, ...result, importCount: s.importCount + 1 }));
    },
  };
}
