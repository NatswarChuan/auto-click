import test from 'node:test';
import assert from 'node:assert/strict';
import { findBestTemplateMatch } from './templateMatcher';
import { evaluateDetections, validateTargetInput, exportLogsToCsv } from './ruleEngine';
import { generateDesktopPythonScript } from './pythonGenerator';
import type { ImageBuffer, TargetTemplate } from './types';

function createBuffer(width: number, height: number, fill: [number, number, number]): ImageBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = fill[0];
    data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2];
    data[i * 4 + 3] = 255;
  }
  return { data, width, height };
}

function drawPatternRect(
  buf: ImageBuffer,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): void {
  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const px = rx + x;
      const py = ry + y;
      if (px < 0 || py < 0 || px >= buf.width || py >= buf.height) continue;
      const idx = (py * buf.width + px) * 4;
      const isBorder = x < 3 || y < 3 || x >= rw - 3 || y >= rh - 3;
      const isStripe = (x + y) % 6 < 3;
      buf.data[idx] = isBorder ? 20 : isStripe ? 37 : 240;
      buf.data[idx + 1] = isBorder ? 90 : isStripe ? 99 : 245;
      buf.data[idx + 2] = isBorder ? 220 : isStripe ? 235 : 255;
      buf.data[idx + 3] = 255;
    }
  }
}

test('findBestTemplateMatch locates exact pattern at correct coordinates', () => {
  const frame = createBuffer(200, 140, [242, 245, 248]);
  const template = createBuffer(32, 24, [0, 0, 0]);
  drawPatternRect(template, 0, 0, 32, 24);
  drawPatternRect(frame, 114, 67, 32, 24);

  const result = findBestTemplateMatch(frame, template, {
    threshold: 0.92,
    offsetX: 4,
    offsetY: -2,
  });

  assert.equal(result.found, true);
  assert.ok(result.score >= 0.99, `Expected score >= 0.99, got ${result.score}`);
  assert.equal(result.x, 114);
  assert.equal(result.y, 67);
  assert.equal(result.clickX, 114 + 16 + 4);
  assert.equal(result.clickY, 67 + 12 - 2);
});

test('findBestTemplateMatch rejects absent template on uniform background', () => {
  const frame = createBuffer(160, 120, [240, 244, 248]);
  const template = createBuffer(28, 20, [0, 0, 0]);
  drawPatternRect(template, 0, 0, 28, 20);

  const result = findBestTemplateMatch(frame, template, { threshold: 0.8 });
  assert.equal(result.found, false);
  assert.ok(result.score < 0.8);
});

test('findBestTemplateMatch respects normalized ROI boundaries', () => {
  const frame = createBuffer(200, 100, [235, 238, 242]);
  const template = createBuffer(24, 20, [0, 0, 0]);
  drawPatternRect(template, 0, 0, 24, 20);
  // Place target in the right half (x=150..174)
  drawPatternRect(frame, 150, 40, 24, 20);

  // ROI covering only left half -> should NOT find it
  const miss = findBestTemplateMatch(frame, template, {
    threshold: 0.85,
    roi: { x: 0, y: 0, width: 0.5, height: 1 },
  });
  assert.equal(miss.found, false);

  // ROI covering right half -> should find it
  const hit = findBestTemplateMatch(frame, template, {
    threshold: 0.85,
    roi: { x: 0.5, y: 0, width: 0.5, height: 1 },
  });
  assert.equal(hit.found, true);
  assert.equal(hit.x, 150);
  assert.equal(hit.y, 40);
});

test('evaluateDetections prioritizes highest-priority ready target and enforces cooldown', () => {
  const baseTarget: TargetTemplate = {
    id: 't1',
    name: 'Nút Xác nhận',
    dataUrl: 'data:image/png;base64,AAAA',
    width: 40,
    height: 20,
    threshold: 0.85,
    clickType: 'left',
    offsetX: 0,
    offsetY: 0,
    cooldownMs: 2000,
    enabled: true,
    priority: 1,
    createdAt: '2026-01-01T00:00:00Z',
    source: 'builtin',
  };

  const target2: TargetTemplate = {
    ...baseTarget,
    id: 't2',
    name: 'Nút Nhận thưởng',
    clickType: 'double',
    priority: 2,
  };

  const match = {
    found: true,
    score: 0.97,
    x: 100,
    y: 50,
    width: 40,
    height: 20,
    clickX: 120,
    clickY: 60,
    elapsedMs: 4,
  };

  // First evaluation: t1 wins because priority 1 < 2
  const first = evaluateDetections(
    [
      { target: target2, match },
      { target: baseTarget, match },
    ],
    {},
    10000
  );
  assert.equal(first.winner?.targetId, 't1');
  assert.equal(first.detections.length, 2);

  // 500ms later: t1 is in cooldown, so t2 should win
  const second = evaluateDetections(
    [
      { target: baseTarget, match },
      { target: target2, match },
    ],
    { t1: 10000 },
    10500
  );
  assert.equal(second.winner?.targetId, 't2');
  assert.equal(second.detections[0].blockedByCooldown, true);
  assert.equal(second.detections[1].triggeredClick, true);
});

test('validateTargetInput catches invalid inputs and passes valid input', () => {
  const bad = validateTargetInput({
    name: '   ',
    thresholdPercent: 30,
    cooldownMs: 50,
    dataUrl: '',
  });
  assert.ok(bad.name);
  assert.ok(bad.threshold);
  assert.ok(bad.cooldownMs);
  assert.ok(bad.dataUrl);

  const ok = validateTargetInput({
    name: 'Nút OK',
    thresholdPercent: 88,
    cooldownMs: 1200,
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  });
  assert.deepEqual(ok, {});
});

test('generateDesktopPythonScript includes enabled targets, ROI, and excludes disabled targets', () => {
  const targets: TargetTemplate[] = [
    {
      id: 'a',
      name: 'Nút Nhận quà',
      dataUrl: 'data:image/png;base64,QUFBQQ==',
      width: 80,
      height: 30,
      threshold: 0.9,
      clickType: 'double',
      offsetX: 5,
      offsetY: -3,
      cooldownMs: 1500,
      enabled: true,
      priority: 1,
      createdAt: '2026-01-01T00:00:00Z',
      source: 'builtin',
    },
    {
      id: 'b',
      name: 'Mẫu đang tắt',
      dataUrl: 'data:image/png;base64,QkJCQg==',
      width: 60,
      height: 24,
      threshold: 0.85,
      clickType: 'right',
      offsetX: 0,
      offsetY: 0,
      cooldownMs: 1000,
      enabled: false,
      priority: 2,
      createdAt: '2026-01-01T00:00:00Z',
      source: 'upload',
    },
  ];

  const script = generateDesktopPythonScript(targets, {
    scanIntervalMs: 300,
    soundEnabled: true,
    stopAfterClicks: 25,
    roi: { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
    failsafeCorner: true,
  });

  assert.ok(script.includes('Nút Nhận quà'));
  assert.ok(script.includes('QUFBQQ=='));
  assert.ok(script.includes('"click_type": "double"'));
  assert.ok(script.includes('ROI_NORMALIZED = {'));
  assert.ok(script.includes('MAX_CLICKS = 25'));
  assert.ok(!script.includes('Mẫu đang tắt'));
});

test('exportLogsToCsv produces properly formatted CSV lines', () => {
  const csv = exportLogsToCsv([
    {
      id: '1',
      timestamp: '10:20:30',
      targetId: 't1',
      targetName: 'Nút "Xác nhận"',
      score: 0.964,
      x: 420,
      y: 310,
      clickType: 'left',
      source: 'sandbox',
      elapsedMs: 6.2,
    },
  ]);

  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[1].includes('"Nút ""Xác nhận"""'));
  assert.ok(lines[1].includes('96.4'));
  assert.ok(lines[1].includes('420,310'));
});
