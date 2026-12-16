import type {
  ClickActionType,
  ClickLogEntry,
  MatchResult,
  TargetDetection,
  TargetTemplate,
  TargetValidationErrors,
} from './types';

export interface CandidateMatch {
  target: TargetTemplate;
  match: MatchResult;
}

/**
 * Evaluates detected targets in priority order, checking per-target cooldowns
 * so at most one click action triggers per scan cycle (highest priority ready target).
 */
export function evaluateDetections(
  candidates: CandidateMatch[],
  lastClickedByTargetId: Record<string, number>,
  nowMs: number
): {
  detections: TargetDetection[];
  winner: TargetDetection | null;
} {
  const ordered = [...candidates].sort((a, b) => a.target.priority - b.target.priority);
  const detections: TargetDetection[] = [];
  let winner: TargetDetection | null = null;

  for (const item of ordered) {
    if (!item.target.enabled || !item.match.found) {
      continue;
    }

    const lastAt = lastClickedByTargetId[item.target.id] ?? -Infinity;
    const elapsed = nowMs - lastAt;
    const blockedByCooldown = elapsed < item.target.cooldownMs;

    const triggeredClick = !blockedByCooldown && winner === null;
    const detection: TargetDetection = {
      targetId: item.target.id,
      targetName: item.target.name,
      match: item.match,
      clickType: item.target.clickType,
      triggeredClick,
      blockedByCooldown,
    };

    detections.push(detection);
    if (triggeredClick) {
      winner = detection;
    }
  }

  return { detections, winner };
}

export function validateTargetInput(input: {
  name: string;
  thresholdPercent: number;
  cooldownMs: number;
  dataUrl: string;
}): TargetValidationErrors {
  const errors: TargetValidationErrors = {};

  if (!input.name.trim()) {
    errors.name = 'Vui lòng nhập tên cho ảnh mẫu.';
  } else if (input.name.trim().length > 60) {
    errors.name = 'Tên ảnh mẫu tối đa 60 ký tự.';
  }

  if (Number.isNaN(input.thresholdPercent) || input.thresholdPercent < 50 || input.thresholdPercent > 99) {
    errors.threshold = 'Độ chính xác phải từ 50% đến 99%.';
  }

  if (Number.isNaN(input.cooldownMs) || input.cooldownMs < 100 || input.cooldownMs > 60000) {
    errors.cooldownMs = 'Thời gian chờ phải từ 100ms đến 60.000ms.';
  }

  if (!input.dataUrl || !input.dataUrl.startsWith('data:image/')) {
    errors.dataUrl = 'Vui lòng tải lên hoặc cắt một hình ảnh mẫu hợp lệ.';
  }

  return errors;
}

export function formatClickTypeLabel(clickType: ClickActionType): string {
  switch (clickType) {
    case 'left':
      return 'Click trái';
    case 'double':
      return 'Click đúp';
    case 'right':
      return 'Click phải';
  }
}

export function exportLogsToCsv(logs: ClickLogEntry[]): string {
  const header = ['Thời gian', 'Tên mẫu', 'Độ khớp (%)', 'Tọa độ X', 'Tọa độ Y', 'Hành động', 'Nguồn', 'Thời gian quét (ms)'];
  const rows = logs.map((entry) => [
    entry.timestamp,
    `"${entry.targetName.replace(/"/g, '""')}"`,
    (entry.score * 100).toFixed(1),
    String(entry.x),
    String(entry.y),
    formatClickTypeLabel(entry.clickType),
    entry.source === 'screen' ? 'Màn hình thật' : 'Màn hình giả lập',
    entry.elapsedMs.toFixed(1),
  ]);
  return [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
