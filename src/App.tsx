import React, { useCallback, useEffect, useState } from 'react';
import {
  Crosshair,
  History,
  Images,
  Menu,
  Play,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import type {
  ClickActionType,
  ClickLogEntry,
  MonitorSourceType,
  ScannerSettings,
  TargetTemplate,
} from './engine/types';
import { createStarterTemplates } from './utils/canvasHelpers';
import {
  loadStoredLogs,
  loadStoredSettings,
  loadStoredTargets,
  saveStoredLogs,
  saveStoredSettings,
  saveStoredTargets,
} from './utils/storage';
import { MonitorView } from './components/MonitorView';
import { TemplateLibraryView } from './components/TemplateLibraryView';
import { ClickLogsView } from './components/ClickLogsView';
import { DesktopRunnerView } from './components/DesktopRunnerView';
import { TemplateModal } from './components/TemplateModal';

type WorkspaceSection = 'monitor' | 'templates' | 'logs' | 'desktop';

const NAV_ITEMS: Array<{
  id: WorkspaceSection;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'monitor',
    label: 'Giám sát & Phát hiện',
    breadcrumb: 'Giám sát & Phát hiện',
    icon: Crosshair,
  },
  {
    id: 'templates',
    label: 'Thư viện ảnh mẫu',
    breadcrumb: 'Thư viện ảnh mẫu',
    icon: Images,
  },
  {
    id: 'logs',
    label: 'Nhật ký Click',
    breadcrumb: 'Nhật ký Click',
    icon: History,
  },
  {
    id: 'desktop',
    label: 'Chạy trên Desktop thật',
    breadcrumb: 'Chạy trên Desktop thật',
    icon: Terminal,
  },
];

export default function App() {
  const [section, setSection] = useState<WorkspaceSection>('monitor');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [targets, setTargets] = useState<TargetTemplate[]>(() => loadStoredTargets());
  const [settings, setSettings] = useState<ScannerSettings>(() => loadStoredSettings());
  const [logs, setLogs] = useState<ClickLogEntry[]>(() => loadStoredLogs());

  const [isMonitoring, setIsMonitoring] = useState(false);
  const [sourceType, setSourceType] = useState<MonitorSourceType>('sandbox');
  const [sessionClicks, setSessionClicks] = useState(0);
  const [lastScanMs, setLastScanMs] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<TargetTemplate | null>(null);
  const [pendingSnip, setPendingSnip] = useState<{
    dataUrl: string;
    width: number;
    height: number;
  } | null>(null);

  // Persist changes to localStorage
  useEffect(() => {
    saveStoredTargets(targets);
  }, [targets]);

  useEffect(() => {
    saveStoredSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveStoredLogs(logs);
  }, [logs]);

  // Support ?autostart=1 for automated testing or quick launch
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setIsMonitoring(true);
    }
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<ScannerSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleTarget = useCallback((id: string) => {
    setTargets((prev) =>
      prev.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t))
    );
  }, []);

  const handleDeleteTarget = useCallback((id: string) => {
    setTargets((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      return remaining.map((t, idx) => ({ ...t, priority: idx + 1 }));
    });
  }, []);

  const handleMovePriority = useCallback((id: string, direction: 'up' | 'down') => {
    setTargets((prev) => {
      const sorted = [...prev].sort((a, b) => a.priority - b.priority);
      const idx = sorted.findIndex((t) => t.id === id);
      if (idx < 0) return prev;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= sorted.length) return prev;
      const copy = [...sorted];
      const temp = copy[idx];
      copy[idx] = copy[swapIdx];
      copy[swapIdx] = temp;
      return copy.map((item, i) => ({ ...item, priority: i + 1 }));
    });
  }, []);

  const handleSaveTemplate = useCallback(
    (payload: {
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
    }) => {
      if (payload.id) {
        setTargets((prev) =>
          prev.map((t) =>
            t.id === payload.id
              ? {
                  ...t,
                  name: payload.name,
                  dataUrl: payload.dataUrl,
                  width: payload.width,
                  height: payload.height,
                  threshold: payload.threshold,
                  clickType: payload.clickType,
                  offsetX: payload.offsetX,
                  offsetY: payload.offsetY,
                  cooldownMs: payload.cooldownMs,
                  source: payload.source,
                }
              : t
          )
        );
      } else {
        setTargets((prev) => {
          const nextPriority =
            prev.length === 0 ? 1 : Math.max(...prev.map((t) => t.priority)) + 1;
          const created: TargetTemplate = {
            id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: payload.name,
            dataUrl: payload.dataUrl,
            width: payload.width,
            height: payload.height,
            threshold: payload.threshold,
            clickType: payload.clickType,
            offsetX: payload.offsetX,
            offsetY: payload.offsetY,
            cooldownMs: payload.cooldownMs,
            enabled: true,
            priority: nextPriority,
            createdAt: new Date().toISOString(),
            source: payload.source,
          };
          return [...prev, created];
        });
      }
      setEditingTarget(null);
      setPendingSnip(null);
    },
    []
  );

  const handleDetectionClick = useCallback(
    (event: {
      targetId: string;
      targetName: string;
      score: number;
      x: number;
      y: number;
      clickType: ClickActionType;
      source: MonitorSourceType;
      elapsedMs: number;
    }) => {
      setSessionClicks((c) => c + 1);
      const now = new Date();
      const timeStr = now.toTimeString().slice(0, 8);
      const entry: ClickLogEntry = {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: timeStr,
        targetId: event.targetId,
        targetName: event.targetName,
        score: event.score,
        x: event.x,
        y: event.y,
        clickType: event.clickType,
        source: event.source,
        elapsedMs: event.elapsedMs,
      };
      setLogs((prev) => [entry, ...prev].slice(0, 200));
    },
    []
  );

  const handleToggleMonitoring = () => {
    if (!isMonitoring && section !== 'monitor') {
      setSection('monitor');
    }
    setIsMonitoring((prev) => !prev);
  };

  const handleResetStarters = () => {
    const starters = createStarterTemplates();
    setTargets(starters);
  };

  const activeNav = NAV_ITEMS.find((item) => item.id === section) ?? NAV_ITEMS[0];
  const enabledCount = targets.filter((t) => t.enabled).length;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-14 items-center border-b border-slate-200 px-5">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            VisionClick Studio
          </span>
        </div>

        <nav aria-label="Điều hướng chính" className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'templates' && (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {enabledCount}/{targets.length}
                  </span>
                )}
                {item.id === 'logs' && logs.length > 0 && (
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {logs.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
          <p className="font-medium text-slate-700">Phát hiện ảnh &amp; Auto-Click</p>
          <p className="mt-0.5 leading-relaxed">
            Hỗ trợ quét trực tiếp trên trình duyệt và xuất script Python chạy desktop thật.
          </p>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-64 max-w-[80vw] flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <span className="text-base font-bold tracking-tight text-slate-900">
                VisionClick Studio
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Đóng menu điều hướng"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav aria-label="Điều hướng di động" className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileNavOpen(false);
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 sm:px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Mở menu điều hướng"
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden font-medium text-slate-500 sm:inline whitespace-nowrap">
                VisionClick
              </span>
              <span aria-hidden="true" className="hidden text-slate-300 sm:inline">
                /
              </span>
              <h1 className="truncate font-semibold text-slate-900">
                {activeNav.breadcrumb}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleMonitoring}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:gap-2 sm:px-4 ${
              isMonitoring
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {isMonitoring ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" />
                Dừng giám sát
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                Bắt đầu giám sát
              </>
            )}
          </button>
        </header>

        {/* Active Workspace Viewport */}
        <main className="mx-auto w-full max-w-[1280px] flex-1 p-4 lg:p-6">
          {section === 'monitor' && (
            <MonitorView
              targets={targets}
              settings={settings}
              isMonitoring={isMonitoring}
              sessionClicks={sessionClicks}
              lastScanMs={lastScanMs}
              sourceType={sourceType}
              onSourceTypeChange={setSourceType}
              onUpdateSettings={handleUpdateSettings}
              onToggleTarget={handleToggleTarget}
              onDetectionClick={handleDetectionClick}
              onScanComplete={setLastScanMs}
              onSnipCaptured={(snip) => {
                setEditingTarget(null);
                setPendingSnip(snip);
                setModalOpen(true);
              }}
              onStopMonitoring={() => setIsMonitoring(false)}
              onOpenTemplates={() => setSection('templates')}
              onOpenDesktopRunner={() => setSection('desktop')}
            />
          )}

          {section === 'templates' && (
            <TemplateLibraryView
              targets={targets}
              onAddNew={() => {
                setEditingTarget(null);
                setPendingSnip(null);
                setModalOpen(true);
              }}
              onEdit={(target) => {
                setPendingSnip(null);
                setEditingTarget(target);
                setModalOpen(true);
              }}
              onDelete={handleDeleteTarget}
              onToggle={handleToggleTarget}
              onMovePriority={handleMovePriority}
              onResetStarters={handleResetStarters}
            />
          )}

          {section === 'logs' && (
            <ClickLogsView
              logs={logs}
              onClearLogs={() => {
                setLogs([]);
                setSessionClicks(0);
              }}
              onGoToMonitor={() => setSection('monitor')}
            />
          )}

          {section === 'desktop' && (
            <DesktopRunnerView
              targets={targets}
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
            />
          )}
        </main>
      </div>

      {/* Add / Edit / Snip Template Modal */}
      <TemplateModal
        isOpen={modalOpen}
        editingTarget={editingTarget}
        initialSnip={pendingSnip}
        onClose={() => {
          setModalOpen(false);
          setEditingTarget(null);
          setPendingSnip(null);
        }}
        onSave={handleSaveTemplate}
      />
    </div>
  );
}
