export type ClickActionType = 'left' | 'double' | 'right';

export type MonitorSourceType = 'sandbox' | 'screen';

export interface NormalizedROI {
  /** Normalized 0..1 coordinates relative to frame dimensions */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface TargetTemplate {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  /** Confidence threshold from 0.50 to 0.99 */
  threshold: number;
  clickType: ClickActionType;
  /** Offset in pixels from center of matched bounding box */
  offsetX: number;
  offsetY: number;
  /** Minimum delay in ms before clicking the same target again */
  cooldownMs: number;
  enabled: boolean;
  priority: number;
  createdAt: string;
  source: 'builtin' | 'upload' | 'snip';
}

export interface MatchResult {
  found: boolean;
  score: number;
  x: number;
  y: number;
  width: number;
  height: number;
  clickX: number;
  clickY: number;
  elapsedMs: number;
}

export interface TargetDetection {
  targetId: string;
  targetName: string;
  match: MatchResult;
  clickType: ClickActionType;
  triggeredClick: boolean;
  blockedByCooldown: boolean;
}

export interface ClickLogEntry {
  id: string;
  timestamp: string;
  targetId: string;
  targetName: string;
  score: number;
  x: number;
  y: number;
  clickType: ClickActionType;
  source: MonitorSourceType;
  elapsedMs: number;
}

export interface ScannerSettings {
  scanIntervalMs: number;
  soundEnabled: boolean;
  stopAfterClicks: number; // 0 = unlimited
  roi: NormalizedROI | null;
  failsafeCorner: boolean;
}

export interface TargetValidationErrors {
  name?: string;
  threshold?: string;
  cooldownMs?: string;
  dataUrl?: string;
}
