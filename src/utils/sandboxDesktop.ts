import { BUILTIN_TARGET_SPECS, drawBuiltinButtonGraphic, type BuiltinGraphicSpec } from './canvasHelpers';

export interface SandboxPopup {
  id: string;
  spec: BuiltinGraphicSpec;
  windowTitle: string;
  subtitle: string;
  winX: number;
  winY: number;
  winW: number;
  winH: number;
  btnX: number;
  btnY: number;
}

export interface ClickRipple {
  x: number;
  y: number;
  createdAt: number;
  label: string;
  success: boolean;
}

export interface SandboxState {
  width: number;
  height: number;
  popups: SandboxPopup[];
  ripples: ClickRipple[];
  handledCount: number;
  spawnSeed: number;
}

const POPUP_META: Record<string, { title: string; subtitle: string }> = {
  'builtin-confirm': {
    title: 'Thông báo hệ thống',
    subtitle: 'Phiên làm việc yêu cầu xác nhận tiếp tục.',
  },
  'builtin-claim': {
    title: 'Sự kiện hàng ngày',
    subtitle: 'Phần thưởng mới đã sẵn sàng để nhận.',
  },
  'builtin-skip': {
    title: 'Quảng cáo tài trợ',
    subtitle: 'Bạn có thể bỏ qua cửa sổ này ngay bây giờ.',
  },
};

function createPopupForSpec(
  spec: BuiltinGraphicSpec,
  seed: number,
  canvasW: number,
  canvasH: number,
  existingPopups: SandboxPopup[] = []
): SandboxPopup {
  const winW = 248;
  const winH = 122;
  const marginX = 36;
  const marginTop = 48;
  const marginBottom = 56;

  // Well-spaced desktop quadrants so concurrent popups never cover each other's buttons
  const slots = [
    { x: 52, y: 60 },
    { x: canvasW - winW - 56, y: 60 },
    { x: 56, y: canvasH - winH - 64 },
    { x: canvasW - winW - 56, y: canvasH - winH - 64 },
    { x: Math.round((canvasW - winW) / 2), y: 150 },
  ];

  // Pick the first slot from the seed rotation that does not overlap existing popups
  let chosenSlot = slots[Math.abs(seed) % slots.length];
  for (let offset = 0; offset < slots.length; offset++) {
    const candidate = slots[(Math.abs(seed) + offset) % slots.length];
    const overlaps = existingPopups.some(
      (p) =>
        Math.abs(p.winX - candidate.x) < winW - 12 &&
        Math.abs(p.winY - candidate.y) < winH - 12
    );
    if (!overlaps) {
      chosenSlot = candidate;
      break;
    }
  }

  const jitterX = ((seed * 19) % 18) - 9;
  const jitterY = ((seed * 13) % 14) - 7;

  const winX = Math.max(marginX, Math.min(canvasW - winW - marginX, chosenSlot.x + jitterX));
  const winY = Math.max(marginTop, Math.min(canvasH - winH - marginBottom, chosenSlot.y + jitterY));

  const btnX = Math.round(winX + winW - spec.width - 16);
  const btnY = Math.round(winY + winH - spec.height - 14);
  const meta = POPUP_META[spec.id] ?? { title: spec.name, subtitle: 'Mục tiêu kiểm thử tự động.' };

  return {
    id: `${spec.id}-${seed}`,
    spec,
    windowTitle: meta.title,
    subtitle: meta.subtitle,
    winX,
    winY,
    winW,
    winH,
    btnX,
    btnY,
  };
}

export function createInitialSandboxState(width = 800, height = 450): SandboxState {
  const firstPopup = createPopupForSpec(BUILTIN_TARGET_SPECS[0], 0, width, height, []);
  const secondPopup = createPopupForSpec(BUILTIN_TARGET_SPECS[1], 3, width, height, [firstPopup]);
  return {
    width,
    height,
    popups: [firstPopup, secondPopup],
    ripples: [],
    handledCount: 0,
    spawnSeed: 2,
  };
}

/**
 * Applies a click at (x, y) inside the simulated desktop. If the click lands on
 * an active popup button, that popup is dismissed and a fresh popup spawns elsewhere.
 */
export function applySandboxClick(
  state: SandboxState,
  x: number,
  y: number,
  label: string
): SandboxState {
  const now = performance.now();
  let hitIndex = -1;

  for (let i = state.popups.length - 1; i >= 0; i--) {
    const p = state.popups[i];
    if (
      x >= p.btnX &&
      x <= p.btnX + p.spec.width &&
      y >= p.btnY &&
      y <= p.btnY + p.spec.height
    ) {
      hitIndex = i;
      break;
    }
  }

  const nextRipples = [
    ...state.ripples.filter((r) => now - r.createdAt < 1200),
    { x, y, createdAt: now, label, success: hitIndex >= 0 },
  ];

  if (hitIndex === -1) {
    return {
      ...state,
      ripples: nextRipples,
    };
  }

  const remaining = state.popups.filter((_, idx) => idx !== hitIndex);
  const nextSeed = state.spawnSeed + 1;
  const nextSpec = BUILTIN_TARGET_SPECS[nextSeed % BUILTIN_TARGET_SPECS.length];
  const spawned = createPopupForSpec(nextSpec, nextSeed, state.width, state.height, remaining);

  return {
    ...state,
    popups: [...remaining, spawned],
    ripples: nextRipples,
    handledCount: state.handledCount + 1,
    spawnSeed: nextSeed,
  };
}

/**
 * Renders the clean simulated desktop background and active target windows onto
 * a 2D canvas. Must remain clean (no detection overlays) so the vision matcher
 * reads authentic desktop pixels first.
 */
export function renderSandboxDesktop(
  ctx: CanvasRenderingContext2D,
  state: SandboxState
): void {
  const { width: w, height: h } = state;

  // Desktop wallpaper gradient (neutral cool slate studio desktop)
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#E2E8F0');
  bg.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle desktop background grid pattern
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < w; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h - 34);
    ctx.stroke();
  }
  for (let gy = 0; gy < h - 34; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // Simulated background workspace document window
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(24, 24, w - 48, h - 78);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 1;
  ctx.strokeRect(24.5, 24.5, w - 49, h - 79);

  // Background window title bar
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(25, 25, w - 50, 26);
  ctx.fillStyle = '#475569';
  ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('Môi trường Desktop giả lập — VisionClick Sandbox', 38, 38);

  // Faint mock desktop content lines
  ctx.fillStyle = '#E2E8F0';
  for (let row = 0; row < 5; row++) {
    ctx.fillRect(46, 72 + row * 48, 220, 10);
    ctx.fillRect(46, 88 + row * 48, 148, 8);
  }

  // Active target popups
  for (const popup of state.popups) {
    // Window shadow
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(popup.winX, popup.winY, popup.winW, popup.winH);
    ctx.restore();

    // Window border
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(popup.winX + 0.5, popup.winY + 0.5, popup.winW - 1, popup.winH - 1);

    // Popup header strip
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(popup.winX + 1, popup.winY + 1, popup.winW - 2, 28);
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(popup.winX, popup.winY + 29.5);
    ctx.lineTo(popup.winX + popup.winW, popup.winY + 29.5);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(popup.windowTitle, popup.winX + 12, popup.winY + 15);

    // Body copy
    ctx.fillStyle = '#475569';
    ctx.font = '400 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(popup.subtitle, popup.winX + 12, popup.winY + 48);

    // Pixel-exact target button
    drawBuiltinButtonGraphic(ctx, popup.spec, popup.btnX, popup.btnY);
  }

  // Bottom desktop taskbar
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, h - 34, w, 34);
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText('DESKTOP SANDBOX  |  800×450', 14, h - 17);
  ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Đã xử lý: ${state.handledCount}`, w - 14, h - 17);
  ctx.textAlign = 'left';
}
