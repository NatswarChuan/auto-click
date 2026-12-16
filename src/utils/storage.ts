import type { ClickLogEntry, ScannerSettings, TargetTemplate } from '../engine/types';
import { createStarterTemplates } from './canvasHelpers';

const STORAGE_KEYS = {
  targets: 'visionclick_targets_v1',
  settings: 'visionclick_settings_v1',
  logs: 'visionclick_logs_v1',
} as const;

export const DEFAULT_SETTINGS: ScannerSettings = {
  scanIntervalMs: 300,
  soundEnabled: false,
  stopAfterClicks: 0,
  roi: null,
  failsafeCorner: true,
};

export function loadStoredTargets(): TargetTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.targets);
    if (!raw) {
      const starters = createStarterTemplates();
      saveStoredTargets(starters);
      return starters;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const starters = createStarterTemplates();
      saveStoredTargets(starters);
      return starters;
    }
    return parsed as TargetTemplate[];
  } catch {
    return createStarterTemplates();
  }
}

export function saveStoredTargets(targets: TargetTemplate[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.targets, JSON.stringify(targets));
  } catch {
    // Ignore storage quota issues silently
  }
}

export function loadStoredSettings(): ScannerSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveStoredSettings(settings: ScannerSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export function loadStoredLogs(): ClickLogEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.logs);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ClickLogEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredLogs(logs: ClickLogEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(logs.slice(0, 200)));
  } catch {
    // Ignore
  }
}
