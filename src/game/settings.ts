export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GameSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  engineVolume: number;
  musicEnabled: boolean;
  mouseSensitivity: number;
  invertY: boolean;
  graphicsQuality: GraphicsQuality;
}

const STORAGE_KEY = 'signalzero.settings.v1';

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.85,
  musicVolume: 0.7,
  sfxVolume: 0.85,
  engineVolume: 0.75,
  musicEnabled: true,
  mouseSensitivity: 1.0,
  invertY: false,
  graphicsQuality: 'high',
};

const clamp01 = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(0, Math.min(1, n));
};

const clampSens = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(0.3, Math.min(2.5, n));
};

const parseQuality = (v: unknown): GraphicsQuality => {
  if (v === 'low' || v === 'medium' || v === 'high') return v;
  return DEFAULT_SETTINGS.graphicsQuality;
};

let currentSettings: GameSettings = { ...DEFAULT_SETTINGS };

try {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    currentSettings = {
      masterVolume: clamp01(parsed.masterVolume, DEFAULT_SETTINGS.masterVolume),
      musicVolume: clamp01(parsed.musicVolume, DEFAULT_SETTINGS.musicVolume),
      sfxVolume: clamp01(parsed.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
      engineVolume: clamp01(parsed.engineVolume, DEFAULT_SETTINGS.engineVolume),
      musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : DEFAULT_SETTINGS.musicEnabled,
      mouseSensitivity: clampSens(parsed.mouseSensitivity, DEFAULT_SETTINGS.mouseSensitivity),
      invertY: typeof parsed.invertY === 'boolean' ? parsed.invertY : DEFAULT_SETTINGS.invertY,
      graphicsQuality: parseQuality(parsed.graphicsQuality),
    };
  }
} catch {
  // ignore storage errors
}

export function getSettings(): GameSettings {
  return { ...currentSettings };
}

export function updateSettings(patch: Partial<GameSettings>): GameSettings {
  currentSettings = {
    masterVolume: patch.masterVolume !== undefined ? clamp01(patch.masterVolume, currentSettings.masterVolume) : currentSettings.masterVolume,
    musicVolume: patch.musicVolume !== undefined ? clamp01(patch.musicVolume, currentSettings.musicVolume) : currentSettings.musicVolume,
    sfxVolume: patch.sfxVolume !== undefined ? clamp01(patch.sfxVolume, currentSettings.sfxVolume) : currentSettings.sfxVolume,
    engineVolume: patch.engineVolume !== undefined ? clamp01(patch.engineVolume, currentSettings.engineVolume) : currentSettings.engineVolume,
    musicEnabled: patch.musicEnabled !== undefined ? Boolean(patch.musicEnabled) : currentSettings.musicEnabled,
    mouseSensitivity: patch.mouseSensitivity !== undefined ? clampSens(patch.mouseSensitivity, currentSettings.mouseSensitivity) : currentSettings.mouseSensitivity,
    invertY: patch.invertY !== undefined ? Boolean(patch.invertY) : currentSettings.invertY,
    graphicsQuality: patch.graphicsQuality !== undefined ? parseQuality(patch.graphicsQuality) : currentSettings.graphicsQuality,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentSettings));
  } catch {
    // ignore storage errors
  }
  return { ...currentSettings };
}
