import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crop,
  Crosshair,
  Monitor,
  MousePointerClick,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Terminal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ImageBuffer,
  MonitorSourceType,
  NormalizedROI,
  ScannerSettings,
  TargetDetection,
  TargetTemplate,
} from '../engine/types';
import { findBestTemplateMatch } from '../engine/templateMatcher';
import { evaluateDetections, formatClickTypeLabel } from '../engine/ruleEngine';
import { cropCanvasRegion, decodeDataUrlToBuffer } from '../utils/canvasHelpers';
import {
  applySandboxClick,
  createInitialSandboxState,
  renderSandboxDesktop,
  type SandboxState,
} from '../utils/sandboxDesktop';
import { playClickFeedbackSound } from '../utils/sound';

type CanvasInteractionTool = 'monitor' | 'roi' | 'snip';

interface MonitorViewProps {
  targets: TargetTemplate[];
  settings: ScannerSettings;
  isMonitoring: boolean;
  sessionClicks: number;
  lastScanMs: number;
  sourceType: MonitorSourceType;
  onSourceTypeChange: (src: MonitorSourceType) => void;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => void;
  onToggleTarget: (id: string) => void;
  onDetectionClick: (event: {
    targetId: string;
    targetName: string;
    score: number;
    x: number;
    y: number;
    clickType: TargetTemplate['clickType'];
    source: MonitorSourceType;
    elapsedMs: number;
  }) => void;
  onScanComplete: (elapsedMs: number) => void;
  onSnipCaptured: (snip: { dataUrl: string; width: number; height: number }) => void;
  onStopMonitoring: () => void;
  onOpenTemplates: () => void;
  onOpenDesktopRunner: () => void;
}

const LOGICAL_WIDTH = 800;
const LOGICAL_HEIGHT = 450;

export function MonitorView({
  targets,
  settings,
  isMonitoring,
  sessionClicks,
  lastScanMs,
  sourceType,
  onSourceTypeChange,
  onUpdateSettings,
  onToggleTarget,
  onDetectionClick,
  onScanComplete,
  onSnipCaptured,
  onStopMonitoring,
  onOpenTemplates,
  onOpenDesktopRunner,
}: MonitorViewProps) {
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const sandboxRef = useRef<SandboxState>(createInitialSandboxState(LOGICAL_WIDTH, LOGICAL_HEIGHT));
  const templateBufferCacheRef = useRef<Map<string, ImageBuffer>>(new Map());
  const lastClickedMapRef = useRef<Record<string, number>>({});
  const activeDetectionsRef = useRef<TargetDetection[]>([]);

  const [tool, setTool] = useState<CanvasInteractionTool>('monitor');
  const [screenConnected, setScreenConnected] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [dragBox, setDragBox] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);
  const [lastDetectionSummary, setLastDetectionSummary] = useState<string>(
    'Chưa phát hiện mục tiêu nào.'
  );
  const [sandboxHandledCount, setSandboxHandledCount] = useState(0);

  // Keep refs to latest props so timers never tear down canvases
  const targetsRef = useRef(targets);
  targetsRef.current = targets;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const isMonitoringRef = useRef(isMonitoring);
  isMonitoringRef.current = isMonitoring;
  const sourceTypeRef = useRef(sourceType);
  sourceTypeRef.current = sourceType;
  const sessionClicksRef = useRef(sessionClicks);
  sessionClicksRef.current = sessionClicks;

  // Ensure offscreen source canvas exists
  useEffect(() => {
    const offscreen = document.createElement('canvas');
    offscreen.width = LOGICAL_WIDTH;
    offscreen.height = LOGICAL_HEIGHT;
    sourceCanvasRef.current = offscreen;
  }, []);

  // Pre-decode all target PNGs into ImageBuffers whenever targets change
  useEffect(() => {
    let cancelled = false;
    const decodeAll = async () => {
      const nextCache = new Map<string, ImageBuffer>();
      for (const target of targets) {
        const existing = templateBufferCacheRef.current.get(target.dataUrl);
        if (existing) {
          nextCache.set(target.dataUrl, existing);
        } else {
          try {
            const buf = await decodeDataUrlToBuffer(target.dataUrl);
            if (!cancelled) {
              nextCache.set(target.dataUrl, buf);
            }
          } catch {
            // Skip unreadable image
          }
        }
      }
      if (!cancelled) {
        templateBufferCacheRef.current = nextCache;
      }
    };
    void decodeAll();
    return () => {
      cancelled = true;
    };
  }, [targets]);

  // Clean up real screen stream on unmount or when switching back to sandbox
  const stopScreenStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScreenConnected(false);
  }, []);

  useEffect(() => {
    if (sourceType === 'sandbox') {
      stopScreenStream();
      setScreenError(null);
    }
  }, [sourceType, stopScreenStream]);

  useEffect(() => {
    return () => stopScreenStream();
  }, [stopScreenStream]);

  const handleStartScreenShare = async () => {
    setScreenError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setScreenError(
        'Trình duyệt hiện tại không hỗ trợ chia sẻ màn hình (getDisplayMedia). Bạn có thể dùng Chế độ giả lập hoặc xuất script Desktop.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
      setScreenConnected(true);
      onSourceTypeChange('screen');

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          stopScreenStream();
          onStopMonitoring();
        };
      }
    } catch {
      setScreenError('Bạn đã hủy chia sẻ màn hình hoặc trình duyệt từ chối quyền ghi hình.');
    }
  };

  // Renders clean source frame into sourceCanvas, then composites HUD overlays onto displayCanvas
  const renderFrame = useCallback(() => {
    const srcCanvas = sourceCanvasRef.current;
    const dispCanvas = displayCanvasRef.current;
    if (!srcCanvas || !dispCanvas) return;

    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
    const dispCtx = dispCanvas.getContext('2d');
    if (!srcCtx || !dispCtx) return;

    // 1. Draw clean source pixels (Sandbox OR Live Desktop Video)
    if (sourceTypeRef.current === 'screen') {
      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        srcCtx.drawImage(video, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      } else {
        srcCtx.fillStyle = '#0F172A';
        srcCtx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
        srcCtx.fillStyle = '#94A3B8';
        srcCtx.font = '500 15px "Plus Jakarta Sans", sans-serif';
        srcCtx.textAlign = 'center';
        srcCtx.textBaseline = 'middle';
        srcCtx.fillText(
          'Nhấn "Chọn màn hình chia sẻ" để kết nối màn hình Desktop thật',
          LOGICAL_WIDTH / 2,
          LOGICAL_HEIGHT / 2 - 10
        );
        srcCtx.font = '400 12px "Plus Jakarta Sans", sans-serif';
        srcCtx.fillStyle = '#64748B';
        srcCtx.fillText(
          'Hỗ trợ quét hình ảnh thời gian thực & cắt ảnh mẫu trực tiếp từ màn hình',
          LOGICAL_WIDTH / 2,
          LOGICAL_HEIGHT / 2 + 16
        );
        srcCtx.textAlign = 'left';
      }
    } else {
      renderSandboxDesktop(srcCtx, sandboxRef.current);
    }

    // 2. Copy clean frame to visible display canvas
    dispCtx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    dispCtx.drawImage(srcCanvas, 0, 0);

    // 3. Draw ROI mask overlay if configured
    const activeRoi = settingsRef.current.roi;
    if (activeRoi) {
      const rx = Math.round(activeRoi.x * LOGICAL_WIDTH);
      const ry = Math.round(activeRoi.y * LOGICAL_HEIGHT);
      const rw = Math.round(activeRoi.width * LOGICAL_WIDTH);
      const rh = Math.round(activeRoi.height * LOGICAL_HEIGHT);

      dispCtx.save();
      dispCtx.fillStyle = 'rgba(15, 23, 42, 0.34)';
      dispCtx.fillRect(0, 0, LOGICAL_WIDTH, ry);
      dispCtx.fillRect(0, ry + rh, LOGICAL_WIDTH, LOGICAL_HEIGHT - (ry + rh));
      dispCtx.fillRect(0, ry, rx, rh);
      dispCtx.fillRect(rx + rw, ry, LOGICAL_WIDTH - (rx + rw), rh);

      dispCtx.strokeStyle = '#2563EB';
      dispCtx.lineWidth = 2;
      dispCtx.setLineDash([6, 4]);
      dispCtx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);

      dispCtx.setLineDash([]);
      dispCtx.fillStyle = '#2563EB';
      dispCtx.fillRect(rx, Math.max(0, ry - 20), 104, 20);
      dispCtx.fillStyle = '#FFFFFF';
      dispCtx.font = '600 11px "JetBrains Mono", monospace';
      dispCtx.textBaseline = 'middle';
      dispCtx.fillText('VÙNG QUÉT ROI', rx + 8, Math.max(10, ry - 10));
      dispCtx.restore();
    }

    // 4. Draw live detections
    for (const det of activeDetectionsRef.current) {
      const { x, y, width, height, clickX, clickY, score } = det.match;
      const strokeColor = det.blockedByCooldown ? '#D97706' : '#16A34A';

      dispCtx.save();
      dispCtx.strokeStyle = strokeColor;
      dispCtx.lineWidth = 2.5;
      dispCtx.strokeRect(x - 2, y - 2, width + 4, height + 4);

      // Target crosshair at exact click coordinates
      dispCtx.beginPath();
      dispCtx.moveTo(clickX - 7, clickY);
      dispCtx.lineTo(clickX + 7, clickY);
      dispCtx.moveTo(clickX, clickY - 7);
      dispCtx.lineTo(clickX, clickY + 7);
      dispCtx.stroke();

      // Compact coordinate + confidence readout tag
      const label = `${det.targetName} ${(score * 100).toFixed(1)}%`;
      dispCtx.font = '600 11px "JetBrains Mono", monospace';
      const labelW = Math.min(240, dispCtx.measureText(label).width + 14);
      const tagY = Math.max(4, y - 24);
      dispCtx.fillStyle = strokeColor;
      dispCtx.fillRect(x - 2, tagY, labelW, 20);
      dispCtx.fillStyle = '#FFFFFF';
      dispCtx.textBaseline = 'middle';
      dispCtx.fillText(label, x + 5, tagY + 10);
      dispCtx.restore();
    }

    // 5. Draw click ripples in sandbox
    const now = performance.now();
    for (const ripple of sandboxRef.current.ripples) {
      const age = now - ripple.createdAt;
      if (age > 900) continue;
      const progress = age / 900;
      const radius = 8 + progress * 26;
      const alpha = 1 - progress;
      dispCtx.save();
      dispCtx.beginPath();
      dispCtx.arc(ripple.x, ripple.y, radius, 0, Math.PI * 2);
      dispCtx.strokeStyle = ripple.success
        ? `rgba(22, 163, 74, ${alpha.toFixed(2)})`
        : `rgba(37, 99, 235, ${alpha.toFixed(2)})`;
      dispCtx.lineWidth = 2.5;
      dispCtx.stroke();
      dispCtx.restore();
    }

    // 6. Draw active drag rectangle for ROI or Snip tool
    if (dragBox) {
      const bx = Math.min(dragBox.startX, dragBox.currX);
      const by = Math.min(dragBox.startY, dragBox.currY);
      const bw = Math.abs(dragBox.currX - dragBox.startX);
      const bh = Math.abs(dragBox.currY - dragBox.startY);
      dispCtx.save();
      dispCtx.fillStyle =
        tool === 'snip' ? 'rgba(5, 150, 105, 0.16)' : 'rgba(37, 99, 235, 0.16)';
      dispCtx.fillRect(bx, by, bw, bh);
      dispCtx.strokeStyle = tool === 'snip' ? '#059669' : '#2563EB';
      dispCtx.lineWidth = 2;
      dispCtx.strokeRect(bx, by, bw, bh);
      dispCtx.restore();
    }
  }, [dragBox, tool]);

  // Visual refresh loop (throttled ~20fps to remain crisp and light on CPU)
  useEffect(() => {
    const id = window.setInterval(renderFrame, 50);
    renderFrame();
    return () => window.clearInterval(id);
  }, [renderFrame]);

  // Real pixel template scanning loop when monitoring is active
  useEffect(() => {
    if (!isMonitoring) {
      activeDetectionsRef.current = [];
      return;
    }

    const runScanPass = () => {
      const srcCanvas = sourceCanvasRef.current;
      if (!srcCanvas) return;
      if (sourceTypeRef.current === 'screen' && !screenConnected) return;

      // Ensure latest source pixels are rendered before grabbing ImageData
      const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
      if (!srcCtx) return;

      if (sourceTypeRef.current === 'sandbox') {
        renderSandboxDesktop(srcCtx, sandboxRef.current);
      } else if (videoRef.current && videoRef.current.readyState >= 2) {
        srcCtx.drawImage(videoRef.current, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      } else {
        return;
      }

      const imageData = srcCtx.getImageData(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      const frameBuf: ImageBuffer = {
        data: imageData.data,
        width: imageData.width,
        height: imageData.height,
      };

      const enabledTargets = targetsRef.current.filter((t) => t.enabled);
      if (enabledTargets.length === 0) {
        activeDetectionsRef.current = [];
        return;
      }

      const scanStart = performance.now();
      const candidates = [];

      for (const target of enabledTargets) {
        const tplBuf = templateBufferCacheRef.current.get(target.dataUrl);
        if (!tplBuf) continue;
        const match = findBestTemplateMatch(frameBuf, tplBuf, {
          threshold: target.threshold,
          roi: settingsRef.current.roi,
          offsetX: target.offsetX,
          offsetY: target.offsetY,
        });
        if (match.found) {
          candidates.push({ target, match });
        }
      }

      const totalElapsed = Number((performance.now() - scanStart).toFixed(1));
      onScanComplete(totalElapsed);

      const nowMs = Date.now();
      const { detections, winner } = evaluateDetections(
        candidates,
        lastClickedMapRef.current,
        nowMs
      );
      activeDetectionsRef.current = detections;

      if (winner) {
        lastClickedMapRef.current[winner.targetId] = nowMs;

        if (sourceTypeRef.current === 'sandbox') {
          sandboxRef.current = applySandboxClick(
            sandboxRef.current,
            winner.match.clickX,
            winner.match.clickY,
            winner.targetName
          );
          setSandboxHandledCount(sandboxRef.current.handledCount);
        }

        if (settingsRef.current.soundEnabled) {
          playClickFeedbackSound();
        }

        setLastDetectionSummary(
          `Đã click "${winner.targetName}" tại (${winner.match.clickX}, ${winner.match.clickY}) · Khớp ${(winner.match.score * 100).toFixed(1)}%`
        );

        onDetectionClick({
          targetId: winner.targetId,
          targetName: winner.targetName,
          score: winner.match.score,
          x: winner.match.clickX,
          y: winner.match.clickY,
          clickType: winner.clickType,
          source: sourceTypeRef.current,
          elapsedMs: totalElapsed,
        });

        const limit = settingsRef.current.stopAfterClicks;
        if (limit > 0 && sessionClicksRef.current + 1 >= limit) {
          onStopMonitoring();
        }
      }
    };

    const timer = window.setInterval(runScanPass, Math.max(120, settings.scanIntervalMs));
    // Run an immediate initial pass so the user sees detection right away
    const immediate = window.setTimeout(runScanPass, 80);

    return () => {
      window.clearInterval(timer);
      window.clearTimeout(immediate);
    };
  }, [
    isMonitoring,
    settings.scanIntervalMs,
    screenConnected,
    onDetectionClick,
    onScanComplete,
    onStopMonitoring,
  ]);

  // Convert pointer coordinates to logical 800x450 canvas coordinates
  const getLogicalPointer = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(LOGICAL_WIDTH, ((event.clientX - rect.left) / rect.width) * LOGICAL_WIDTH));
    const y = Math.max(0, Math.min(LOGICAL_HEIGHT, ((event.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT));
    return { x: Math.round(x), y: Math.round(y) };
  };

  const handleCanvasMouseDown = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = getLogicalPointer(event);
    if (tool === 'monitor') {
      if (sourceType === 'sandbox') {
        sandboxRef.current = applySandboxClick(sandboxRef.current, pt.x, pt.y, 'Click thủ công');
        setSandboxHandledCount(sandboxRef.current.handledCount);
        renderFrame();
      }
      return;
    }
    setDragBox({ startX: pt.x, startY: pt.y, currX: pt.x, currY: pt.y });
  };

  const handleCanvasMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragBox) return;
    const pt = getLogicalPointer(event);
    setDragBox((prev) => (prev ? { ...prev, currX: pt.x, currY: pt.y } : null));
  };

  const handleCanvasMouseUp = () => {
    if (!dragBox) return;
    const bx = Math.min(dragBox.startX, dragBox.currX);
    const by = Math.min(dragBox.startY, dragBox.currY);
    const bw = Math.abs(dragBox.currX - dragBox.startX);
    const bh = Math.abs(dragBox.currY - dragBox.startY);
    setDragBox(null);

    if (bw < 14 || bh < 14) {
      return;
    }

    const normalized: NormalizedROI = {
      x: bx / LOGICAL_WIDTH,
      y: by / LOGICAL_HEIGHT,
      width: bw / LOGICAL_WIDTH,
      height: bh / LOGICAL_HEIGHT,
    };

    if (tool === 'roi') {
      onUpdateSettings({ roi: normalized });
      setTool('monitor');
    } else if (tool === 'snip' && sourceCanvasRef.current) {
      const snipped = cropCanvasRegion(sourceCanvasRef.current, normalized);
      if (snipped) {
        onSnipCaptured(snipped);
      }
      setTool('monitor');
    }
  };

  const enabledCount = targets.filter((t) => t.enabled).length;

  return (
    <div className="space-y-6">
      {/* Hidden video element backing getDisplayMedia */}
      <video ref={videoRef} className="hidden" muted playsInline />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start">
        {/* Left: Primary Monitor Viewport */}
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          {/* Monitor Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            {/* Source Switch */}
            <div
              role="group"
              aria-label="Chọn nguồn màn hình"
              className="inline-flex items-center rounded-md bg-slate-100 p-0.5"
            >
              <button
                type="button"
                onClick={() => onSourceTypeChange('sandbox')}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  sourceType === 'sandbox'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Màn hình giả lập
              </button>
              <button
                type="button"
                onClick={() => {
                  onSourceTypeChange('screen');
                  if (!screenConnected) {
                    void handleStartScreenShare();
                  }
                }}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  sourceType === 'screen'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chia sẻ màn hình thật
              </button>
            </div>

            {/* Canvas Tools */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTool('monitor')}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tool === 'monitor'
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                Quan sát
              </button>
              <button
                type="button"
                onClick={() => setTool(tool === 'roi' ? 'monitor' : 'roi')}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tool === 'roi'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Crop className="h-3.5 w-3.5" />
                Vẽ vùng ROI
              </button>
              <button
                type="button"
                onClick={() => setTool(tool === 'snip' ? 'monitor' : 'snip')}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tool === 'snip'
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Scissors className="h-3.5 w-3.5" />
                Cắt ảnh mẫu
              </button>
              {settings.roi && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ roi: null })}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Xóa ROI
                </button>
              )}
            </div>
          </div>

          {/* Contextual Hint Strip for active tool or screen share */}
          {(tool !== 'monitor' || sourceType === 'screen') && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
              {tool === 'roi' ? (
                <span>Kéo chuột trên khung màn hình bên dưới để giới hạn vùng quét (ROI).</span>
              ) : tool === 'snip' ? (
                <span>Kéo chuột bao quanh nút hoặc biểu tượng cần nhận diện để cắt thành ảnh mẫu mới.</span>
              ) : screenError ? (
                <span className="font-medium text-red-600">{screenError}</span>
              ) : screenConnected ? (
                <span>
                  Đang nhận hình ảnh từ màn hình thật. Để click chuột vật lý ngoài trình duyệt, hãy dùng mục Chạy trên Desktop thật.
                </span>
              ) : (
                <span>Chưa kết nối luồng chia sẻ màn hình Desktop.</span>
              )}

              {sourceType === 'screen' && !screenConnected && (
                <button
                  type="button"
                  onClick={() => void handleStartScreenShare()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  Chọn màn hình chia sẻ
                </button>
              )}
            </div>
          )}

          {/* Live Detection Canvas */}
          <div className="relative bg-slate-900">
            <canvas
              ref={displayCanvasRef}
              width={LOGICAL_WIDTH}
              height={LOGICAL_HEIGHT}
              data-testid="monitor-canvas"
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={() => {
                if (dragBox) setDragBox(null);
              }}
              className={`block aspect-video w-full select-none ${
                tool === 'monitor' ? 'cursor-default' : 'cursor-crosshair'
              }`}
            />
          </div>

          {/* 4-Column Flat Metrics Strip */}
          <div className="grid grid-cols-2 divide-y divide-slate-200 border-t border-slate-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <p className="text-xs text-slate-500">Trạng thái quét</p>
              <p
                data-testid="monitor-status"
                className={`mt-1 text-sm font-semibold ${
                  isMonitoring ? 'text-emerald-700' : 'text-slate-800'
                }`}
              >
                {isMonitoring ? 'Đang giám sát' : 'Đang tạm dừng'}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-slate-500">Lượt click tự động</p>
              <p
                data-testid="session-clicks-count"
                className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900"
              >
                {sessionClicks}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-slate-500">Tốc độ khung gần nhất</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                {lastScanMs > 0 ? `${lastScanMs.toFixed(1)} ms` : '—'}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-xs text-slate-500">Ảnh mẫu đang bật</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                {enabledCount} / {targets.length}
              </p>
            </div>
          </div>

          {/* Last Action Readout Line */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            <span data-testid="last-detection-text" className="truncate font-medium text-slate-700">
              {lastDetectionSummary}
            </span>
            {sourceType === 'sandbox' && (
              <span className="text-slate-500">
                Mục tiêu giả lập đã xử lý:{' '}
                <span className="font-mono font-semibold tabular-nums text-slate-700">
                  {sandboxHandledCount}
                </span>
              </span>
            )}
          </div>
        </section>

        {/* Right: Scanner Settings & Quick Target List */}
        <aside className="space-y-5">
          {/* Quick Scan Config */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
              <SlidersHorizontal className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-900">Cấu hình quét tự động</h2>
            </div>

            <div className="space-y-4 p-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="scan-interval" className="text-xs font-medium text-slate-700">
                    Chu kỳ quét màn hình
                  </label>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                    {settings.scanIntervalMs} ms
                  </span>
                </div>
                <select
                  id="scan-interval"
                  value={settings.scanIntervalMs}
                  onChange={(e) => onUpdateSettings({ scanIntervalMs: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value={150}>Rất nhanh (150 ms)</option>
                  <option value={300}>Tiêu chuẩn (300 ms)</option>
                  <option value={500}>Tiết kiệm CPU (500 ms)</option>
                  <option value={1000}>Chậm (1.000 ms)</option>
                </select>
              </div>

              <div>
                <label htmlFor="stop-after" className="mb-1.5 block text-xs font-medium text-slate-700">
                  Tự dừng sau số lượt click (0 = liên tục)
                </label>
                <input
                  id="stop-after"
                  type="number"
                  min={0}
                  max={10000}
                  value={settings.stopAfterClicks}
                  onChange={(e) =>
                    onUpdateSettings({ stopAfterClicks: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                <label
                  htmlFor="sound-toggle"
                  className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700"
                >
                  {settings.soundEnabled ? (
                    <Volume2 className="h-4 w-4 text-blue-600" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-slate-400" />
                  )}
                  Âm báo khi phát hiện & click
                </label>
                <input
                  id="sound-toggle"
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={(e) => onUpdateSettings({ soundEnabled: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                />
              </div>
            </div>
          </section>

          {/* Active Targets Quick List */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <MousePointerClick className="h-4 w-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">Ảnh mẫu đang theo dõi</h2>
              </div>
              <button
                type="button"
                onClick={onOpenTemplates}
                className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap shrink-0"
              >
                Quản lý
              </button>
            </div>

            {targets.length === 0 ? (
              <div className="p-5 text-center">
                <p className="text-xs text-slate-500">Chưa có ảnh mẫu nào.</p>
                <button
                  type="button"
                  onClick={onOpenTemplates}
                  className="mt-2 text-xs font-medium text-blue-600 hover:underline"
                >
                  Thêm ảnh mẫu đầu tiên
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {targets.slice(0, 6).map((target) => (
                  <li
                    key={target.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-8 w-14 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-slate-50 p-0.5">
                        <img
                          src={target.dataUrl}
                          alt={target.name}
                          referrerPolicy="no-referrer"
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {target.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          <span className="font-mono tabular-nums">
                            {Math.round(target.threshold * 100)}%
                          </span>{' '}
                          · {formatClickTypeLabel(target.clickType)}
                        </p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      aria-label={`Bật hoặc tắt mẫu ${target.name}`}
                      checked={target.enabled}
                      onChange={() => onToggleTarget(target.id)}
                      className="h-4 w-4 shrink-0 rounded border-slate-300 accent-blue-600"
                    />
                  </li>
                ))}
              </ul>
            )}

            <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
              <p className="text-xs leading-relaxed text-slate-600">
                Muốn tự động click chuột thật lên ứng dụng ngoài trình duyệt (game, phần mềm Windows/macOS)?
              </p>
              <button
                type="button"
                onClick={onOpenDesktopRunner}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-900"
              >
                <Terminal className="h-3.5 w-3.5" />
                Xuất script chạy trên Desktop thật
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
