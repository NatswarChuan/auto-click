import React, { useEffect, useState } from 'react';
import { Clipboard, Upload, X } from 'lucide-react';
import type { ClickActionType, TargetTemplate, TargetValidationErrors } from '../engine/types';
import { validateTargetInput } from '../engine/ruleEngine';
import { readImageFileAsDataUrl } from '../utils/canvasHelpers';

interface TemplateModalProps {
  isOpen: boolean;
  editingTarget: TargetTemplate | null;
  initialSnip?: { dataUrl: string; width: number; height: number } | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    name: string;
    dataUrl: string;
    width: number;
    height: number;
    threshold: number;
    clickType: ClickActionType;
    offsetX: number;
    offsetY: number;
    cooldownMs: number;
    source: 'builtin' | 'upload' | 'snip';
  }) => void;
}

export function TemplateModal({
  isOpen,
  editingTarget,
  initialSnip,
  onClose,
  onSave,
}: TemplateModalProps) {
  const [name, setName] = useState('');
  const [dataUrl, setDataUrl] = useState('');
  const [imgWidth, setImgWidth] = useState(0);
  const [imgHeight, setImgHeight] = useState(0);
  const [thresholdPercent, setThresholdPercent] = useState(88);
  const [clickType, setClickType] = useState<ClickActionType>('left');
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [cooldownMs, setCooldownMs] = useState(1200);
  const [source, setSource] = useState<'builtin' | 'upload' | 'snip'>('upload');
  const [errors, setErrors] = useState<TargetValidationErrors>({});
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    setUploadError(null);
    if (editingTarget) {
      setName(editingTarget.name);
      setDataUrl(editingTarget.dataUrl);
      setImgWidth(editingTarget.width);
      setImgHeight(editingTarget.height);
      setThresholdPercent(Math.round(editingTarget.threshold * 100));
      setClickType(editingTarget.clickType);
      setOffsetX(editingTarget.offsetX);
      setOffsetY(editingTarget.offsetY);
      setCooldownMs(editingTarget.cooldownMs);
      setSource(editingTarget.source);
    } else if (initialSnip) {
      setName('Vùng cắt từ màn hình');
      setDataUrl(initialSnip.dataUrl);
      setImgWidth(initialSnip.width);
      setImgHeight(initialSnip.height);
      setThresholdPercent(88);
      setClickType('left');
      setOffsetX(0);
      setOffsetY(0);
      setCooldownMs(1200);
      setSource('snip');
    } else {
      setName('');
      setDataUrl('');
      setImgWidth(0);
      setImgHeight(0);
      setThresholdPercent(88);
      setClickType('left');
      setOffsetX(0);
      setOffsetY(0);
      setCooldownMs(1200);
      setSource('upload');
    }
  }, [isOpen, editingTarget, initialSnip]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePaste = async (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            try {
              const parsed = await readImageFileAsDataUrl(file);
              setDataUrl(parsed.dataUrl);
              setImgWidth(parsed.width);
              setImgHeight(parsed.height);
              setSource('upload');
              setUploadError(null);
              setErrors((prev) => ({ ...prev, dataUrl: undefined }));
            } catch (err) {
              setUploadError(err instanceof Error ? err.message : 'Không thể đọc ảnh dán.');
            }
          }
          break;
        }
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('paste', handlePaste);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await readImageFileAsDataUrl(file);
      setDataUrl(parsed.dataUrl);
      setImgWidth(parsed.width);
      setImgHeight(parsed.height);
      setSource('upload');
      setUploadError(null);
      setErrors((prev) => ({ ...prev, dataUrl: undefined }));
      if (!name.trim()) {
        setName(file.name.replace(/\.[^/.]+$/, '').slice(0, 48));
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Không thể tải ảnh lên.');
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const validation = validateTargetInput({
      name,
      thresholdPercent,
      cooldownMs,
      dataUrl,
    });
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      return;
    }

    onSave({
      id: editingTarget?.id,
      name: name.trim(),
      dataUrl,
      width: imgWidth || 64,
      height: imgHeight || 32,
      threshold: thresholdPercent / 100,
      clickType,
      offsetX: Number.isFinite(offsetX) ? offsetX : 0,
      offsetY: Number.isFinite(offsetY) ? offsetY : 0,
      cooldownMs,
      source,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-modal-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 id="template-modal-title" className="text-base font-semibold text-slate-900">
            {editingTarget
              ? 'Chỉnh sửa ảnh mẫu'
              : initialSnip
              ? 'Lưu vùng ảnh vừa cắt'
              : 'Thêm ảnh mẫu mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5" noValidate>
          <div>
            <label htmlFor="tpl-name" className="mb-1.5 block text-sm font-medium text-slate-700">
              Tên ảnh mẫu
            </label>
            <input
              id="tpl-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              placeholder="Ví dụ: Nút Xác nhận, Biểu tượng Nhận quà..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            {errors.name && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {errors.name}
              </p>
            )}
          </div>

          <div>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">
              Hình ảnh mục tiêu (tải lên hoặc nhấn Ctrl + V để dán)
            </span>
            <div className="flex flex-col gap-3 rounded-md border border-dashed border-slate-300 bg-slate-50 p-4">
              {dataUrl ? (
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-14 w-28 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white p-1">
                      <img
                        src={dataUrl}
                        alt={name || 'Ảnh mẫu xem trước'}
                        referrerPolicy="no-referrer"
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <div className="text-xs text-slate-600">
                      <p className="font-medium text-slate-800">Đã chọn ảnh mẫu</p>
                      <p className="mt-0.5 font-mono tabular-nums text-slate-500">
                        {imgWidth} × {imgHeight} px
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0">
                    <Upload className="h-3.5 w-3.5" />
                    Đổi ảnh
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-3 text-center">
                  <div className="mb-2 flex items-center gap-2 text-slate-500">
                    <Upload className="h-4 w-4" />
                    <Clipboard className="h-4 w-4" />
                  </div>
                  <p className="text-xs text-slate-600">
                    Chọn ảnh PNG/JPG cắt sát nút cần click hoặc dán trực tiếp từ Clipboard (Ctrl+V).
                  </p>
                  <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100">
                    Chọn tệp hình ảnh
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>
              )}
            </div>
            {(errors.dataUrl || uploadError) && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                {uploadError || errors.dataUrl}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="tpl-threshold" className="text-sm font-medium text-slate-700">
                  Ngưỡng khớp tối thiểu
                </label>
                <span className="font-mono text-xs font-semibold tabular-nums text-blue-700">
                  {thresholdPercent}%
                </span>
              </div>
              <input
                id="tpl-threshold"
                type="range"
                min={50}
                max={99}
                value={thresholdPercent}
                onChange={(e) => setThresholdPercent(Number(e.target.value))}
                className="h-2 w-full accent-blue-600"
              />
              {errors.threshold && (
                <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                  {errors.threshold}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="tpl-click-type" className="mb-1.5 block text-sm font-medium text-slate-700">
                Hành động khi phát hiện
              </label>
              <select
                id="tpl-click-type"
                value={clickType}
                onChange={(e) => setClickType(e.target.value as ClickActionType)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="left">Click trái (1 lần)</option>
                <option value="double">Click đúp (2 lần)</option>
                <option value="right">Click phải</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="tpl-cooldown" className="mb-1.5 block text-xs font-medium text-slate-700">
                Thời gian chờ (ms)
              </label>
              <input
                id="tpl-cooldown"
                type="number"
                min={100}
                max={60000}
                step={100}
                value={cooldownMs}
                onChange={(e) => setCooldownMs(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              {errors.cooldownMs && (
                <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                  {errors.cooldownMs}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="tpl-offset-x" className="mb-1.5 block text-xs font-medium text-slate-700">
                Lệch ngang X (px)
              </label>
              <input
                id="tpl-offset-x"
                type="number"
                min={-300}
                max={300}
                value={offsetX}
                onChange={(e) => setOffsetX(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="tpl-offset-y" className="mb-1.5 block text-xs font-medium text-slate-700">
                Lệch dọc Y (px)
              </label>
              <input
                id="tpl-offset-y"
                type="number"
                min={-300}
                max={300}
                value={offsetY}
                onChange={(e) => setOffsetY(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              {editingTarget ? 'Lưu thay đổi' : 'Lưu ảnh mẫu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
