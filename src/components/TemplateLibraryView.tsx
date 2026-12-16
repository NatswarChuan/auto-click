import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { TargetTemplate } from '../engine/types';
import { formatClickTypeLabel } from '../engine/ruleEngine';

interface TemplateLibraryViewProps {
  targets: TargetTemplate[];
  onAddNew: () => void;
  onEdit: (target: TargetTemplate) => void;
  onDelete: (id: string) => void;
  onToggle: (id: string) => void;
  onMovePriority: (id: string, direction: 'up' | 'down') => void;
  onResetStarters: () => void;
}

export function TemplateLibraryView({
  targets,
  onAddNew,
  onEdit,
  onDelete,
  onToggle,
  onMovePriority,
  onResetStarters,
}: TemplateLibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');

  const orderedTargets = useMemo(
    () => [...targets].sort((a, b) => a.priority - b.priority),
    [targets]
  );

  const filteredTargets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orderedTargets.filter((t) => {
      if (statusFilter === 'enabled' && !t.enabled) return false;
      if (statusFilter === 'disabled' && t.enabled) return false;
      if (q && !t.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [orderedTargets, searchQuery, statusFilter]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[210px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Tìm kiếm ảnh mẫu"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên ảnh mẫu..."
              className="w-full rounded-md border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div
            role="group"
            aria-label="Lọc trạng thái ảnh mẫu"
            className="inline-flex items-center rounded-md bg-slate-100 p-0.5"
          >
            {(
              [
                { id: 'all', label: `Tất cả (${targets.length})` },
                { id: 'enabled', label: `Đang bật (${targets.filter((t) => t.enabled).length})` },
                { id: 'disabled', label: `Đang tắt (${targets.filter((t) => !t.enabled).length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onResetStarters}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Khôi phục mẫu mặc định
          </button>
          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Thêm ảnh mẫu
          </button>
        </div>
      </div>

      {/* Templates Table / List */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {filteredTargets.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">
              {targets.length === 0
                ? 'Thư viện ảnh mẫu đang trống'
                : 'Không có ảnh mẫu nào khớp bộ lọc'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {targets.length === 0
                ? 'Tải lên ảnh chụp màn hình của nút cần click hoặc dùng công cụ Cắt ảnh mẫu ở màn hình Giám sát.'
                : 'Thử xóa từ khóa tìm kiếm hoặc chọn bộ lọc Tất cả.'}
            </p>
            {targets.length === 0 && (
              <button
                type="button"
                onClick={onAddNew}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                Thêm ảnh mẫu đầu tiên
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3">Ưu tiên</th>
                  <th className="px-4 py-3">Ảnh mẫu</th>
                  <th className="px-4 py-3">Thông số nhận diện</th>
                  <th className="px-4 py-3 text-right">Ngưỡng khớp</th>
                  <th className="px-4 py-3 text-right">Thời gian chờ</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredTargets.map((target, index) => (
                  <tr
                    key={target.id}
                    data-testid="template-row"
                    className="transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="w-5 font-mono text-xs font-semibold tabular-nums text-slate-500">
                          {target.priority}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => onMovePriority(target.id, 'up')}
                            aria-label={`Tăng ưu tiên ${target.name}`}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={index === filteredTargets.length - 1}
                            onClick={() => onMovePriority(target.id, 'down')}
                            aria-label={`Giảm ưu tiên ${target.name}`}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-24 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-slate-100 p-1">
                          <img
                            src={target.dataUrl}
                            alt={target.name}
                            referrerPolicy="no-referrer"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{target.name}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            <span className="font-mono tabular-nums">
                              {target.width}×{target.height} px
                            </span>{' '}
                            ·{' '}
                            {target.source === 'builtin'
                              ? 'Mẫu có sẵn'
                              : target.source === 'snip'
                              ? 'Cắt màn hình'
                              : 'Tải lên'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      <span>{formatClickTypeLabel(target.clickType)}</span>
                      {(target.offsetX !== 0 || target.offsetY !== 0) && (
                        <span className="ml-1.5 font-mono tabular-nums text-slate-500">
                          · Lệch ({target.offsetX}, {target.offsetY})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {Math.round(target.threshold * 100)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {(target.cooldownMs / 1000).toFixed(1)}s
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={target.enabled}
                          onChange={() => onToggle(target.id)}
                          aria-label={`Trạng thái mẫu ${target.name}`}
                          className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                        />
                        <span className={target.enabled ? 'text-emerald-700' : 'text-slate-500'}>
                          {target.enabled ? 'Đang bật' : 'Đang tắt'}
                        </span>
                      </label>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(target)}
                          aria-label={`Chỉnh sửa ${target.name}`}
                          className="rounded-md p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(target.id)}
                          aria-label={`Xóa ${target.name}`}
                          className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
