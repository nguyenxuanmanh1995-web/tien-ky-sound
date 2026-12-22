import type { AppDataState, AppSettings } from '../types';

const DB_NAME = 'tien_ky_sound_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const STATE_KEY = 'main_state';
const FALLBACK_LS_KEY = 'tien_ky_sound_state_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  geminiApiKey: '',
  modelName: 'gemini-3.5-flash-lite',
  highMicThreshold: 8,
};

const DEPRECATED_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro']);

function migrateSettings(rawSettings?: Partial<AppSettings>): AppSettings {
  const merged = { ...DEFAULT_SETTINGS, ...(rawSettings || {}) };
  if (DEPRECATED_MODELS.has(merged.modelName)) {
    merged.modelName = DEFAULT_SETTINGS.modelName;
  }
  return merged;
}

export const INITIAL_STATE: AppDataState = {
  projects: [],
  activeProjectId: null,
  schedules: [],
  offTracks: [],
  takeNotes: [],
  settings: DEFAULT_SETTINGS,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadAppState(): Promise<AppDataState> {
  try {
    const db = await openDatabase();
    return await new Promise<AppDataState>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => {
        if (req.result) {
          resolve({
            ...INITIAL_STATE,
            ...req.result,
            settings: migrateSettings(req.result.settings),
          });
        } else {
          resolve(loadFromLocalStorage());
        }
      };
      req.onerror = () => resolve(loadFromLocalStorage());
    });
  } catch {
    return loadFromLocalStorage();
  }
}

export async function saveAppState(state: AppDataState): Promise<void> {
  try {
    localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(state));
  } catch {
    // Ignore localStorage quota errors
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback already saved to localStorage
  }
}

function loadFromLocalStorage(): AppDataState {
  try {
    const raw = localStorage.getItem(FALLBACK_LS_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw);
    return {
      ...INITIAL_STATE,
      ...parsed,
      settings: migrateSettings(parsed.settings),
    };
  } catch {
    return INITIAL_STATE;
  }
}

/** Xuất toàn bộ dữ liệu ra file JSON để lưu lên Google Drive / chuyển máy */
export function exportBackupJson(state: AppDataState): void {
  const payload = {
    app: 'tien-ky-sound',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `TienKySound_Backup_${dateStr}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Đọc file JSON backup để khôi phục dữ liệu */
export async function parseBackupJson(file: File): Promise<AppDataState> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const data = parsed?.data || parsed;
  if (!data || !Array.isArray(data.projects)) {
    throw new Error('File backup không đúng định dạng của Tiền Kỳ Sound.');
  }
  return {
    ...INITIAL_STATE,
    ...data,
    settings: migrateSettings(data.settings),
  };
}
