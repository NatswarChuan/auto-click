import type { ImageBuffer, MatchResult, NormalizedROI } from './types';

export interface MatchOptions {
  threshold: number;
  roi?: NormalizedROI | null;
  offsetX?: number;
  offsetY?: number;
  /** Coarse step size in pixels for initial pass (auto-tuned if omitted) */
  coarseStep?: number;
  /** Sample step inside the template during coarse pass */
  sampleStep?: number;
}

/**
 * Computes a normalized RGB similarity score in [0, 1] between a template and a
 * sub-window of the frame starting at (fx, fy). Uses sampled RGB Mean Absolute
 * Difference plus luminance contrast check to prevent flat-color false positives.
 */
function computePatchScore(
  frame: ImageBuffer,
  template: ImageBuffer,
  fx: number,
  fy: number,
  sampleStep: number
): number {
  const fData = frame.data;
  const tData = template.data;
  const fw = frame.width;
  const tw = template.width;
  const th = template.height;

  let totalDiff = 0;
  let samples = 0;

  // Track luminance covariance for NCC-like contrast check on high candidates
  let sumF = 0;
  let sumT = 0;
  let sumFF = 0;
  let sumTT = 0;
  let sumFT = 0;

  for (let ty = 0; ty < th; ty += sampleStep) {
    const fRow = (fy + ty) * fw;
    const tRow = ty * tw;
    for (let tx = 0; tx < tw; tx += sampleStep) {
      const tIdx = (tRow + tx) * 4;
      const alpha = tData[tIdx + 3];
      if (alpha < 128) {
        continue;
      }

      const fIdx = (fRow + (fx + tx)) * 4;
      const fr = fData[fIdx];
      const fg = fData[fIdx + 1];
      const fb = fData[fIdx + 2];

      const tr = tData[tIdx];
      const tg = tData[tIdx + 1];
      const tb = tData[tIdx + 2];

      totalDiff += Math.abs(fr - tr) + Math.abs(fg - tg) + Math.abs(fb - tb);

      const fLum = 0.299 * fr + 0.587 * fg + 0.114 * fb;
      const tLum = 0.299 * tr + 0.587 * tg + 0.114 * tb;

      sumF += fLum;
      sumT += tLum;
      sumFF += fLum * fLum;
      sumTT += tLum * tLum;
      sumFT += fLum * tLum;
      samples += 1;
    }
  }

  if (samples === 0) {
    return 0;
  }

  // RGB color accuracy component [0, 1]
  const colorScore = 1 - totalDiff / (samples * 3 * 255);

  // If template has real texture variance, blend with Normalized Cross-Correlation
  const meanF = sumF / samples;
  const meanT = sumT / samples;
  const varF = Math.max(0, sumFF / samples - meanF * meanF);
  const varT = Math.max(0, sumTT / samples - meanT * meanT);

  if (varT > 25) {
    if (varF < 4) {
      // Frame patch is completely flat while template has structure -> strong penalty
      return Math.max(0, colorScore * 0.45);
    }
    const cov = sumFT / samples - meanF * meanT;
    const ncc = cov / Math.sqrt(varF * varT); // [-1, 1]
    const normNcc = Math.max(0, Math.min(1, (ncc + 1) / 2));
    // Weight both exact color similarity and structural correlation
    return Math.max(0, Math.min(1, colorScore * 0.55 + normNcc * 0.45));
  }

  return Math.max(0, Math.min(1, colorScore));
}

function computeCoarseColorScore(
  frame: ImageBuffer,
  template: ImageBuffer,
  fx: number,
  fy: number,
  sampleStep: number,
  minScoreToBeat: number
): number {
  const fData = frame.data;
  const tData = template.data;
  const fw = frame.width;
  const tw = template.width;
  const th = template.height;

  const estSamplesX = Math.ceil(tw / sampleStep);
  const estSamplesY = Math.ceil(th / sampleStep);
  const maxSamples = estSamplesX * estSamplesY;
  // Maximum total RGB difference allowed before colorScore drops below minScoreToBeat
  const maxAllowedDiff = (1 - Math.max(0, minScoreToBeat)) * maxSamples * 765;

  let totalDiff = 0;
  let samples = 0;

  for (let ty = 0; ty < th; ty += sampleStep) {
    const fRow = (fy + ty) * fw;
    const tRow = ty * tw;
    for (let tx = 0; tx < tw; tx += sampleStep) {
      const tIdx = (tRow + tx) * 4;
      if (tData[tIdx + 3] < 128) continue;

      const fIdx = (fRow + (fx + tx)) * 4;
      totalDiff +=
        Math.abs(fData[fIdx] - tData[tIdx]) +
        Math.abs(fData[fIdx + 1] - tData[tIdx + 1]) +
        Math.abs(fData[fIdx + 2] - tData[tIdx + 2]);
      samples += 1;
    }
    if (totalDiff > maxAllowedDiff) {
      return 0;
    }
  }

  if (samples === 0) return 0;
  return 1 - totalDiff / (samples * 765);
}

/**
 * Coarse-to-fine template matcher operating purely on RGBA pixel buffers.
 * Scans within the optional normalized ROI and refines around top candidates
 * to pixel-level precision.
 */
export function findBestTemplateMatch(
  frame: ImageBuffer,
  template: ImageBuffer,
  options: MatchOptions
): MatchResult {
  const start = performance.now();
  const offsetX = options.offsetX ?? 0;
  const offsetY = options.offsetY ?? 0;

  if (
    frame.width <= 0 ||
    frame.height <= 0 ||
    template.width <= 0 ||
    template.height <= 0 ||
    template.width > frame.width ||
    template.height > frame.height
  ) {
    return {
      found: false,
      score: 0,
      x: 0,
      y: 0,
      width: template.width,
      height: template.height,
      clickX: 0,
      clickY: 0,
      elapsedMs: Number((performance.now() - start).toFixed(2)),
    };
  }

  // Compute search bounds from optional ROI
  let minX = 0;
  let minY = 0;
  let maxX = frame.width - template.width;
  let maxY = frame.height - template.height;

  if (options.roi) {
    const roiLeft = Math.max(0, Math.floor(options.roi.x * frame.width));
    const roiTop = Math.max(0, Math.floor(options.roi.y * frame.height));
    const roiRight = Math.min(
      frame.width,
      Math.ceil((options.roi.x + options.roi.width) * frame.width)
    );
    const roiBottom = Math.min(
      frame.height,
      Math.ceil((options.roi.y + options.roi.height) * frame.height)
    );

    minX = roiLeft;
    minY = roiTop;
    maxX = roiRight - template.width;
    maxY = roiBottom - template.height;

    if (maxX < minX || maxY < minY) {
      return {
        found: false,
        score: 0,
        x: minX,
        y: minY,
        width: template.width,
        height: template.height,
        clickX: minX,
        clickY: minY,
        elapsedMs: Number((performance.now() - start).toFixed(2)),
      };
    }
  }

  const autoCoarseStep =
    options.coarseStep ??
    Math.max(2, Math.min(4, Math.floor(Math.min(template.width, template.height) / 8)));
  const autoSampleStep =
    options.sampleStep ??
    Math.max(3, Math.min(6, Math.floor(Math.min(template.width, template.height) / 7)));

  // Pass 1: Fast early-abort coarse scan keeping top 3 candidate regions
  const topCandidates: Array<{ x: number; y: number; score: number }> = [];
  const floorCut = 0.35;

  for (let y = minY; y <= maxY; y += autoCoarseStep) {
    for (let x = minX; x <= maxX; x += autoCoarseStep) {
      const cut =
        topCandidates.length >= 3
          ? Math.max(floorCut, topCandidates[topCandidates.length - 1].score - 0.18)
          : floorCut;
      const coarseColor = computeCoarseColorScore(frame, template, x, y, autoSampleStep, cut);
      if (coarseColor <= 0) continue;

      const score = computePatchScore(frame, template, x, y, autoSampleStep);
      if (topCandidates.length < 3 || score > topCandidates[topCandidates.length - 1].score) {
        topCandidates.push({ x, y, score });
        topCandidates.sort((a, b) => b.score - a.score);
        if (topCandidates.length > 3) {
          topCandidates.pop();
        }
      }
    }
  }

  // Pass 2: Fine pixel refinement around top candidates
  let bestScore = -1;
  let bestX = minX;
  let bestY = minY;
  const refineRadius = autoCoarseStep;
  const fineSampleStep = Math.max(1, Math.floor(autoSampleStep / 2));

  for (const cand of topCandidates) {
    const startY = Math.max(minY, cand.y - refineRadius);
    const endY = Math.min(maxY, cand.y + refineRadius);
    const startX = Math.max(minX, cand.x - refineRadius);
    const endX = Math.min(maxX, cand.x + refineRadius);

    for (let y = startY; y <= endY; y += 1) {
      for (let x = startX; x <= endX; x += 1) {
        const score = computePatchScore(frame, template, x, y, fineSampleStep);
        if (score > bestScore) {
          bestScore = score;
          bestX = x;
          bestY = y;
        }
      }
    }
  }

  // Final exact full-pixel verification at best position
  const verifiedScore =
    bestScore >= 0 ? computePatchScore(frame, template, bestX, bestY, 1) : 0;

  const clickX = Math.max(
    0,
    Math.min(frame.width - 1, Math.round(bestX + template.width / 2 + offsetX))
  );
  const clickY = Math.max(
    0,
    Math.min(frame.height - 1, Math.round(bestY + template.height / 2 + offsetY))
  );

  return {
    found: verifiedScore >= options.threshold,
    score: Number(verifiedScore.toFixed(4)),
    x: bestX,
    y: bestY,
    width: template.width,
    height: template.height,
    clickX,
    clickY,
    elapsedMs: Number((performance.now() - start).toFixed(2)),
  };
}
