import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, ShieldCheck } from 'lucide-react';
import type { ScannerSettings, TargetTemplate } from '../engine/types';
import { generateDesktopPythonScript, generateLauncherScript } from '../engine/pythonGenerator';

interface DesktopRunnerViewProps {
  targets: TargetTemplate[];
  settings: ScannerSettings;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => void;
}

type ScriptTab = 'python' | 'windows' | 'mac_linux';

export function DesktopRunnerView({
  targets,
  settings,
  onUpdateSettings,
}: DesktopRunnerViewProps) {
  const [activeTab, setActiveTab] = useState<ScriptTab>('python');
  const [copied, setCopied] = useState(false);

  const enabledTargets = useMemo(() => targets.filter((t) => t.enabled), [targets]);

  const pythonCode = useMemo(
    () => generateDesktopPythonScript(targets, settings),
    [targets, settings]
  );

  const windowsBat = useMemo(() => generateLauncherScript('windows'), []);
  const unixSh = useMemo(() => generateLauncherScript('mac_linux'), []);

  const displayedCode =
    activeTab === 'python' ? pythonCode : activeTab === 'windows' ? windowsBat : unixSh;

  const downloadFilename =
    activeTab === 'python'
      ? 'visionclick_runner.py'
      : activeTab === 'windows'
      ? 'run_visionclick.bat'
      : 'run_visionclick.sh';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayedCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback copy via textarea
      const ta = document.createElement('textarea');
      ta.value = displayedCode;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Explanation & Setup Overview */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-base font-semibold text-slate-900">
              Xuất bộ chạy tự động click trực tiếp trên máy tính Desktop
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Vì cơ chế bảo mật của trình duyệt web không cho phép điều khiển con trỏ chuột bên ngoài tab trình duyệt, VisionClick đóng gói toàn bộ ảnh mẫu bạn đã chọn, ngưỡng khớp, vùng quét ROI và luật click vào một tệp Python duy nhất (<span className="font-mono text-xs text-slate-800">visionclick_runner.py</span>) sử dụng OpenCV và PyAutoGUI để click chuột vật lý thật trên Windows, macOS và Linux.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span className="text-slate-700">
                <span className="font-mono font-semibold tabular-nums">
                  {enabledTargets.length}
                </span>{' '}
                ảnh mẫu được nhúng sẵn
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Chu kỳ{' '}
                <span className="font-mono font-medium tabular-nums text-slate-700">
                  {settings.scanIntervalMs} ms
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {settings.roi ? 'Quét giới hạn theo vùng ROI' : 'Quét toàn màn hình chính'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleDownloadFile(pythonCode, 'visionclick_runner.py')}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              Tải visionclick_runner.py
            </button>
            <button
              type="button"
              onClick={() => handleDownloadFile(windowsBat, 'run_visionclick.bat')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Tải trình chạy Windows (.bat)
            </button>
          </div>
        </div>

        {/* Safety Failsafe Control */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <div className="flex items-center gap-2.5 text-xs text-slate-700">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>Chế độ dừng khẩn cấp (Failsafe):</strong> Di chuyển chuột nhanh lên góc trên-trái màn hình để ngắt auto-click ngay lập tức.
            </span>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0">
            <input
              type="checkbox"
              checked={settings.failsafeCorner}
              onChange={(e) => onUpdateSettings({ failsafeCorner: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 accent-blue-600"
            />
            Bật Failsafe góc màn hình
          </label>
        </div>
      </section>

      {/* 3-Step Quick Guide */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-blue-700">01. Chuẩn bị môi trường</p>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">Cài đặt Python 3.9+</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Đảm bảo máy tính đã cài Python từ python.org (khi cài trên Windows nhớ tích chọn Add Python to PATH).
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-blue-700">02. Tải tệp cấu hình</p>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">Lưu vào cùng một thư mục</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Tải <span className="font-mono text-slate-800">visionclick_runner.py</span> (đã nhúng sẵn toàn bộ ảnh mẫu dạng Base64, không cần chép file ảnh riêng).
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-blue-700">03. Khởi chạy tự động</p>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">Chạy lệnh hoặc nhấn đúp .bat</p>
          <p className="mt-1 font-mono text-xs leading-relaxed text-slate-700">
            pip install opencv-python mss numpy pyautogui &amp;&amp; python visionclick_runner.py
          </p>
        </div>
      </section>

      {/* Code Viewer */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div
            role="tablist"
            aria-label="Chọn tệp mã nguồn"
            className="inline-flex items-center rounded-md bg-slate-100 p-0.5"
          >
            {(
              [
                { id: 'python', label: 'visionclick_runner.py' },
                { id: 'windows', label: 'run_visionclick.bat' },
                { id: 'mac_linux', label: 'run_visionclick.sh' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Đã sao chép
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Sao chép mã
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleDownloadFile(displayedCode, downloadFilename)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Tải tệp này
            </button>
          </div>
        </div>

        <pre
          data-testid="generated-script-preview"
          className="max-h-[420px] overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200"
        >
          <code>{displayedCode}</code>
        </pre>
      </section>
    </div>
  );
}
