import type { ImageBuffer, NormalizedROI, TargetTemplate } from '../engine/types';

export interface BuiltinGraphicSpec {
  id: string;
  name: string;
  label: string;
  bgColor: string;
  borderColor: string;
  textColor: string;
  accentColor: string;
  width: number;
  height: number;
  icon: 'check' | 'gift' | 'skip';
  clickType: 'left' | 'double' | 'right';
  threshold: number;
  cooldownMs: number;
  priority: number;
}

export const BUILTIN_TARGET_SPECS: BuiltinGraphicSpec[] = [
  {
    id: 'builtin-confirm',
    name: 'Nút Xác nhận',
    label: 'Xác nhận',
    bgColor: '#2563EB',
    borderColor: '#1D4ED8',
    textColor: '#FFFFFF',
    accentColor: '#93C5FD',
    width: 112,
    height: 36,
    icon: 'check',
    clickType: 'left',
    threshold: 0.88,
    cooldownMs: 1200,
    priority: 1,
  },
  {
    id: 'builtin-claim',
    name: 'Nút Nhận thưởng',
    label: 'Nhận quà',
    bgColor: '#059669',
    borderColor: '#047857',
    textColor: '#FFFFFF',
    accentColor: '#6EE7B7',
    width: 116,
    height: 36,
    icon: 'gift',
    clickType: 'left',
    threshold: 0.88,
    cooldownMs: 1400,
    priority: 2,
  },
  {
    id: 'builtin-skip',
    name: 'Nút Bỏ qua',
    label: 'Bỏ qua',
    bgColor: '#D97706',
    borderColor: '#B45309',
    textColor: '#FFFFFF',
    accentColor: '#FDE68A',
    width: 98,
    height: 34,
    icon: 'skip',
    clickType: 'left',
    threshold: 0.86,
    cooldownMs: 1200,
    priority: 3,
  },
];

/**
 * Draws a crisp, deterministic UI button graphic at (x, y) on any 2D canvas context.
 * Used identically to generate starter template PNGs and to render targets inside the
 * simulated desktop sandbox so pixel-based template matching is 100% genuine.
 */
export function drawBuiltinButtonGraphic(
  ctx: CanvasRenderingContext2D,
  spec: BuiltinGraphicSpec,
  x: number,
  y: number
): void {
  const { width: w, height: h } = spec;
  const r = 6;

  ctx.save();
  ctx.translate(x, y);

  // Rounded rectangle fill
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(w - r, 0);
  ctx.quadraticCurveTo(w, 0, w, r);
  ctx.lineTo(w, h - r);
  ctx.quadraticCurveTo(w, h, w - r, h);
  ctx.lineTo(r, h);
  ctx.quadraticCurveTo(0, h, 0, h - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();

  ctx.fillStyle = spec.bgColor;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = spec.borderColor;
  ctx.stroke();

  // Crisp left icon glyph
  ctx.strokeStyle = spec.accentColor;
  ctx.fillStyle = spec.accentColor;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const cy = h / 2;
  if (spec.icon === 'check') {
    ctx.beginPath();
    ctx.moveTo(13, cy);
    ctx.lineTo(17, cy + 4);
    ctx.lineTo(24, cy - 4);
    ctx.stroke();
  } else if (spec.icon === 'gift') {
    ctx.strokeRect(13, cy - 4, 10, 8);
    ctx.beginPath();
    ctx.moveTo(18, cy - 4);
    ctx.lineTo(18, cy + 4);
    ctx.moveTo(13, cy);
    ctx.lineTo(23, cy);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(13, cy - 4);
    ctx.lineTo(19, cy);
    ctx.lineTo(13, cy + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(21, cy - 4, 2, 8);
  }

  // Crisp button text
  ctx.fillStyle = spec.textColor;
  ctx.font = '600 13px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(spec.label, 31, cy + 0.5);

  ctx.restore();
}

/**
 * Generates deterministic PNG dataUrl templates for the 3 built-in starter targets.
 */
export function createStarterTemplates(): TargetTemplate[] {
  const now = new Date().toISOString();
  return BUILTIN_TARGET_SPECS.map((spec) => {
    const canvas = document.createElement('canvas');
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawBuiltinButtonGraphic(ctx, spec, 0, 0);
    }
    return {
      id: spec.id,
      name: spec.name,
      dataUrl: canvas.toDataURL('image/png'),
      width: spec.width,
      height: spec.height,
      threshold: spec.threshold,
      clickType: spec.clickType,
      offsetX: 0,
      offsetY: 0,
      cooldownMs: spec.cooldownMs,
      enabled: true,
      priority: spec.priority,
      createdAt: now,
      source: 'builtin',
    };
  });
}

/**
 * Decodes an image dataUrl into an ImageBuffer (RGBA pixels) for template matching.
 * Automatically caps extremely large uploaded templates to a sane width to keep scanning fast.
 */
export function decodeDataUrlToBuffer(
  dataUrl: string,
  maxDimension = 260
): Promise<ImageBuffer> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxDimension || h > maxDimension) {
        const scale = maxDimension / Math.max(w, h);
        w = Math.max(8, Math.round(w * scale));
        h = Math.max(8, Math.round(h * scale));
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        reject(new Error('Không thể khởi tạo Canvas 2D context.'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      resolve({
        data: imageData.data,
        width: imageData.width,
        height: imageData.height,
      });
    };
    img.onerror = () => reject(new Error('Không thể đọc dữ liệu hình ảnh.'));
    img.src = dataUrl;
  });
}

export function readImageFileAsDataUrl(
  file: File
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        resolve({
          dataUrl,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
        });
      };
      img.onerror = () => reject(new Error('Tệp hình ảnh không hợp lệ.'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('Không thể đọc tệp đã chọn.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Crops a normalized rectangle from a source canvas and returns PNG dataUrl + dimensions.
 */
export function cropCanvasRegion(
  sourceCanvas: HTMLCanvasElement,
  roi: NormalizedROI
): { dataUrl: string; width: number; height: number } | null {
  const sx = Math.max(0, Math.round(roi.x * sourceCanvas.width));
  const sy = Math.max(0, Math.round(roi.y * sourceCanvas.height));
  const sw = Math.min(sourceCanvas.width - sx, Math.round(roi.width * sourceCanvas.width));
  const sh = Math.min(sourceCanvas.height - sy, Math.round(roi.height * sourceCanvas.height));

  if (sw < 10 || sh < 10) {
    return null;
  }

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return {
    dataUrl: out.toDataURL('image/png'),
    width: sw,
    height: sh,
  };
}
