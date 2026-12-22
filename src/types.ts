export type OffTrackType =
  | 'OFF_SCREEN'
  | 'PHONE_CALL'
  | 'READING_TEXT'
  | 'MONOLOGUE_VO'
  | 'AMBIENCE_SFX';

export type OffTrackStatus = 'pending' | 'recorded_on_set' | 'record_later';

export interface OffTrackItem {
  id: string;
  projectId: string;
  sceneNumber: string;
  character: string;
  type: OffTrackType;
  lineOrDescription: string;
  note: string;
  status: OffTrackStatus;
  isManual?: boolean;
  createdAt: number;
}

export interface Scene {
  id: string;
  sceneNumber: string;
  heading: string;
  locationType: 'NỘI' | 'NGOẠI' | 'NỘI/NGOẠI';
  timeOfDay: string;
  summary: string;
  characters: string[];
  estimatedMics: number;
  micNotes: string;
  soundWarnings: string[];
  hasHighMicCount: boolean;
}

export interface ScriptProject {
  id: string;
  title: string;
  episodeName: string;
  fileName: string;
  summary: string;
  overallSoundNotes: string[];
  scenes: Scene[];
  rawTextPreview?: string;
  createdAt: number;
}

export interface ScheduleSceneEntry {
  sceneNumber: string;
  timeSlot: string;
  location: string;
  cast: string[];
  castCount: number;
  estimatedMics: number;
  notes: string;
}

export interface ScheduleDay {
  id: string;
  projectId: string;
  dateLabel: string;
  dayTitle: string;
  totalCastCount: number;
  maxMicsNeeded: number;
  highMicAlert: boolean;
  alertMessage: string;
  aiDailySummary: string;
  entries: ScheduleSceneEntry[];
  sourceType: 'image' | 'excel';
  createdAt: number;
}

export type TakeStatus = 'ok' | 'noisy' | 'need_off' | 'mic_issue';

export interface TakeNote {
  id: string;
  projectId: string;
  sceneNumber: string;
  takeNumber: string;
  fileNumber: string;
  status: TakeStatus;
  note: string;
  timestamp: number;
}

export interface AppSettings {
  geminiApiKey: string;
  modelName: string;
  highMicThreshold: number;
}

export interface AppDataState {
  projects: ScriptProject[];
  activeProjectId: string | null;
  schedules: ScheduleDay[];
  offTracks: OffTrackItem[];
  takeNotes: TakeNote[];
  settings: AppSettings;
}
