import React, { useMemo, useState } from 'react';
import { Download, Play, Search, Trash2 } from 'lucide-react';
import type { ClickActionType, ClickLogEntry } from '../engine/types';
import { exportLogsToCsv, formatClickTypeLabel } from '../engine/ruleEngine';

interface ClickLogsViewProps {
  logs: ClickLogEntry[];
  onClearLogs: () => void;
  onGoToMonitor: () => void;
}

export function ClickLogsView({ logs, onClearLogs, onGoToMonitor }: ClickLogsViewProps) {
  const [query, setQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | ClickActionType>('all');

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (actionFilter !== 'all' && entry.clickType !== actionFilter) return false;
      if (q && !entry.targetName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logs, query, actionFilter]);

  const handleDownloadCsv = () => {
    const csv = exportLogsToCsv(filteredLogs);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `visionclick-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Filter & Export Bar */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Lọc theo tên ảnh mẫu"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Lọc theo tên mẫu..."
              className="w-full rounded-md border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div
            role="group"
            aria-label="Lọc theo loại click"
            className="inline-flex items-center rounded-md bg-slate-100 p-0.5"
          >
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'left', label: 'Click trái' },
                { id: 'double', label: 'Click đúp' },
                { id: 'right', label: 'Click phải' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActionFilter(tab.id)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  actionFilter === tab.id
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
            disabled={filteredLogs.length === 0}
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất CSV
          </button>
          <button
            type="button"
            disabled={logs.length === 0}
            onClick={onClearLogs}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Xóa lịch sử
          </button>
        </div>
      </div>

      {/* Table or Empty State */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {filteredLogs.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-800">
              {logs.length === 0
                ? 'Chưa có lượt click tự động nào được ghi nhận'
                : 'Không có bản ghi nào khớp với bộ lọc hiện tại'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {logs.length === 0
                ? 'Bắt đầu giám sát màn hình để hệ thống tự động phát hiện ảnh mẫu và ghi lại lịch sử tại đây.'
                : 'Hãy thử đổi từ khóa tìm kiếm hoặc chọn Tất cả.'}
            </p>
            {logs.length === 0 && (
              <button
                type="button"
                onClick={onGoToMonitor}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Play className="h-3.5 w-3.5" />
                Đi tới Giám sát & Phát hiện
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3">Thời gian</th>
                  <th className="px-4 py-3">Ảnh mẫu phát hiện</th>
                  <th className="px-4 py-3 text-right">Độ khớp</th>
                  <th className="px-4 py-3 text-right">Tọa độ (X, Y)</th>
                  <th className="px-4 py-3">Hành động</th>
                  <th className="px-4 py-3">Nguồn màn hình</th>
                  <th className="px-4 py-3 text-right">Thời gian quét</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLogs.map((entry) => (
                  <tr
                    key={entry.id}
                    data-testid="log-row"
                    className="h-10 transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {entry.timestamp}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {entry.targetName}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                      {(entry.score * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      ({entry.x}, {entry.y})
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                      {formatClickTypeLabel(entry.clickType)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                      {entry.source === 'screen' ? 'Màn hình thật' : 'Màn hình giả lập'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {entry.elapsedMs.toFixed(1)} ms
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
