import { useEffect, useState } from 'react';
import { Calendar, FileText, Radio, Clapperboard, Settings, Headphones, WifiOff, Loader2 } from 'lucide-react';
import type { AppDataState, AppSettings, OffTrackItem, OffTrackStatus, ScheduleDay, ScriptProject, TakeNote } from './types';
import { INITIAL_STATE, loadAppState, saveAppState } from './services/storage';
import { extractScriptText } from './services/fileParsers';
import { analyzeScriptWithGemini } from './services/geminiService';
import { ScheduleTab } from './components/ScheduleTab';
import { ScriptTab } from './components/ScriptTab';
import { OffTrackTab } from './components/OffTrackTab';
import { TakeNotesTab } from './components/TakeNotesTab';
import { SettingsTab } from './components/SettingsTab';

type TabKey = 'schedule' | 'script' | 'off' | 'takes' | 'settings';

export interface ScriptQueueState {
  loading: boolean;
  progress: { current: number; total: number } | null;
  statusMsg: string | null;
  errorMsg: string | null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function App() {
  const [state, setState] = useState<AppDataState>(INITIAL_STATE);
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('schedule');
  const [prefillScene, setPrefillScene] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // State hàng chờ đặt ở App.tsx để chuyển tab vẫn chạy ngầm xuyên suốt
  const [scriptQueue, setScriptQueue] = useState<ScriptQueueState>({
    loading: false,
    progress: null,
    statusMsg: null,
    errorMsg: null,
  });

  useEffect(() => {
    loadAppState().then((saved) => {
      setState(saved);
      setLoaded(true);
    });

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (loaded) {
      saveAppState(state);
    }
  }, [state, loaded]);

  const activeProject =
    state.projects.find((p) => p.id === state.activeProjectId) || state.projects[0] || null;

  const pendingOffCount = state.offTracks.filter((o) => o.status === 'pending').length;

  const handleAddProject = (project: ScriptProject, newOffTracks: OffTrackItem[]) => {
    setState((prev) => ({
      ...prev,
      projects: [project, ...prev.projects],
      activeProjectId: project.id,
      offTracks: [...newOffTracks, ...prev.offTracks],
    }));
  };

  const handleQueueScripts = async (files: File[]) => {
    if (!files.length) return;

    if (!state.settings.geminiApiKey.trim()) {
      setScriptQueue({
        loading: false,
        progress: null,
        statusMsg: null,
        errorMsg: 'Bạn chưa nhập Gemini API Key. Hãy vào mục Cài đặt để nhập key trước nhé.',
      });
      return;
    }

    const apiKey = state.settings.geminiApiKey;
    const modelName = state.settings.modelName;
    const highMicThreshold = state.settings.highMicThreshold;

    setScriptQueue({
      loading: true,
      progress: { current: 0, total: files.length },
      statusMsg: `Bắt đầu xử lý ${files.length} kịch bản...`,
      errorMsg: null,
    });

    let successCount = 0;
    const failedFiles: string[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setScriptQueue((prev) => ({
          ...prev,
          loading: true,
          progress: { current: i + 1, total: files.length },
          statusMsg: `[${i + 1}/${files.length}] Đang đọc file "${file.name}"...`,
        }));

        try {
          const { text, warning } = await extractScriptText(file);
          setScriptQueue((prev) => ({
            ...prev,
            statusMsg: `[${i + 1}/${files.length}] ${warning ? warning + ' ' : ''}Đang gửi AI phân tích kỹ "${file.name}", đếm mic & lọc đoạn Off...`,
          }));

          const { project, offTracks } = await analyzeScriptWithGemini(
            apiKey,
            modelName,
            text,
            file.name,
            highMicThreshold
          );

          handleAddProject(project, offTracks);
          successCount++;

          if (i < files.length - 1) {
            setScriptQueue((prev) => ({
              ...prev,
              statusMsg: `[${i + 1}/${files.length}] Xong "${file.name}" (${project.scenes.length} PĐ, ${offTracks.length} Off). Nghỉ 6 giây trước khi chạy tập tiếp theo...`,
            }));
            await sleep(6000);
          } else {
            setScriptQueue((prev) => ({
              ...prev,
              statusMsg:
                files.length === 1
                  ? `Hoàn tất! Đã tách ${project.scenes.length} phân đoạn và ${offTracks.length} đoạn cần lưu ý Off.`
                  : `Hoàn tất hàng chờ! Đã phân tích thành công ${successCount}/${files.length} kịch bản.`,
            }));
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Lỗi không xác định';
          failedFiles.push(`${file.name} (${msg})`);
        }
      }

      if (failedFiles.length > 0) {
        setScriptQueue((prev) => ({
          ...prev,
          errorMsg: `Có ${failedFiles.length}/${files.length} file gặp lỗi: ${failedFiles.join(' | ')}`,
        }));
      }
    } finally {
      setScriptQueue((prev) => ({
        ...prev,
        loading: false,
        progress: null,
      }));
    }
  };

  const handleUpdateProject = (
    id: string,
    updates: Partial<Pick<ScriptProject, 'title' | 'episodeName'>>
  ) => {
    setState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === id ? { ...p, ...updates } : p)),
    }));
  };

  const handleDeleteProject = (id: string) => {
    setState((prev) => {
      const nextProjects = prev.projects.filter((p) => p.id !== id);
      return {
        ...prev,
        projects: nextProjects,
        activeProjectId:
          prev.activeProjectId === id ? nextProjects[0]?.id || null : prev.activeProjectId,
        offTracks: prev.offTracks.filter((o) => o.projectId !== id),
      };
    });
  };

  const handleAddSchedules = (days: ScheduleDay[]) => {
    setState((prev) => ({
      ...prev,
      schedules: [...days, ...prev.schedules],
    }));
  };

  const handleDeleteSchedule = (id: string) => {
    setState((prev) => ({
      ...prev,
      schedules: prev.schedules.filter((s) => s.id !== id),
    }));
  };

  const handleAddOffTrack = (item: OffTrackItem) => {
    setState((prev) => ({
      ...prev,
      offTracks: [item, ...prev.offTracks],
    }));
  };

  const handleUpdateOffStatus = (id: string, status: OffTrackStatus) => {
    setState((prev) => ({
      ...prev,
      offTracks: prev.offTracks.map((o) => (o.id === id ? { ...o, status } : o)),
    }));
  };

  const handleDeleteOffTrack = (id: string) => {
    setState((prev) => ({
      ...prev,
      offTracks: prev.offTracks.filter((o) => o.id !== id),
    }));
  };

  const handleAddTakeNote = (note: TakeNote) => {
    setState((prev) => ({
      ...prev,
      takeNotes: [note, ...prev.takeNotes],
    }));
  };

  const handleDeleteTakeNote = (id: string) => {
    setState((prev) => ({
      ...prev,
      takeNotes: prev.takeNotes.filter((t) => t.id !== id),
    }));
  };

  const handleUpdateSettings = (settings: AppSettings) => {
    setState((prev) => ({ ...prev, settings }));
  };

  const handleClearAllData = () => {
    setState((prev) => ({
      ...INITIAL_STATE,
      settings: prev.settings,
    }));
  };

  const handleQuickNoteTake = (sceneNumber: string) => {
    setPrefillScene(sceneNumber);
    setActiveTab('takes');
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex flex-col max-w-md mx-auto relative">
      {/* Top App Bar */}
      <header className="sticky top-0 z-20 bg-[#090d16]/90 backdrop-blur-md border-b border-slate-800/80 px-4 py-3 pt-safe flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
            <Headphones className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-slate-100">Tiền Kỳ Sound</h1>
            <p className="text-[11px] text-slate-400 truncate max-w-[200px]">
              {activeProject ? activeProject.title : 'Trợ lý Âm thanh Phim Truyền Hình'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isOnline && (
            <span className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[10px] text-amber-300 flex items-center gap-1">
              <WifiOff className="w-3 h-3" /> Offline
            </span>
          )}
        </div>
      </header>

      {/* Thanh tiến độ nổi khi đang xử lý hàng chờ ở nền (chuyển tab vẫn thấy) */}
      {scriptQueue.loading && activeTab !== 'script' && (
        <button
          onClick={() => setActiveTab('script')}
          className="mx-3.5 mt-3 rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-[11px] text-amber-200 flex items-center gap-2 text-left"
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-amber-400" />
          <span className="truncate flex-1">
            {scriptQueue.progress
              ? `Đang xử lý tập ${scriptQueue.progress.current}/${scriptQueue.progress.total} ở nền...`
              : 'Đang xử lý kịch bản ở nền...'}
          </span>
        </button>
      )}

      {/* Main Content */}
      <main className="flex-1 px-3.5 pt-3.5 overflow-y-auto">
        {activeTab === 'schedule' && (
          <ScheduleTab
            schedules={state.schedules}
            activeProject={activeProject}
            offTracks={state.offTracks}
            settings={state.settings}
            onAddSchedules={handleAddSchedules}
            onDeleteSchedule={handleDeleteSchedule}
            onQuickNoteTake={handleQuickNoteTake}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'script' && (
          <ScriptTab
            projects={state.projects}
            activeProjectId={state.activeProjectId}
            settings={state.settings}
            queueState={scriptQueue}
            onQueueScripts={handleQueueScripts}
            onSelectProject={(id) => setState((prev) => ({ ...prev, activeProjectId: id }))}
            onUpdateProject={handleUpdateProject}
            onDeleteProject={handleDeleteProject}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'off' && (
          <OffTrackTab
            offTracks={state.offTracks}
            projects={state.projects}
            activeProjectId={state.activeProjectId}
            onAddOffTrack={handleAddOffTrack}
            onUpdateStatus={handleUpdateOffStatus}
            onDeleteOffTrack={handleDeleteOffTrack}
          />
        )}

        {activeTab === 'takes' && (
          <TakeNotesTab
            takeNotes={state.takeNotes}
            offTracks={state.offTracks}
            activeProjectId={state.activeProjectId}
            prefillSceneNumber={prefillScene}
            onClearPrefill={() => setPrefillScene(null)}
            onAddTakeNote={handleAddTakeNote}
            onDeleteTakeNote={handleDeleteTakeNote}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            settings={state.settings}
            fullState={state}
            onUpdateSettings={handleUpdateSettings}
            onRestoreState={(nextState) => setState(nextState)}
            onClearAllData={handleClearAllData}
            stats={{
              projects: state.projects.length,
              schedules: state.schedules.length,
              offTracks: state.offTracks.length,
              takeNotes: state.takeNotes.length,
            }}
          />
        )}
      </main>

      {/* Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto z-30 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 px-2 pt-1.5 pb-safe">
        <div className="grid grid-cols-5 gap-1">
          <NavButton
            active={activeTab === 'schedule'}
            onClick={() => setActiveTab('schedule')}
            icon={<Calendar className="w-5 h-5" />}
            label="Lịch quay"
          />
          <NavButton
            active={activeTab === 'script'}
            onClick={() => setActiveTab('script')}
            icon={<FileText className="w-5 h-5" />}
            label="Kịch bản"
          />
          <NavButton
            active={activeTab === 'off'}
            onClick={() => setActiveTab('off')}
            icon={<Radio className="w-5 h-5" />}
            label="Đoạn Off"
            badge={pendingOffCount > 0 ? pendingOffCount : undefined}
          />
          <NavButton
            active={activeTab === 'takes'}
            onClick={() => setActiveTab('takes')}
            icon={<Clapperboard className="w-5 h-5" />}
            label="Take/File"
          />
          <NavButton
            active={activeTab === 'settings'}
            onClick={() => setActiveTab('settings')}
            icon={<Settings className="w-5 h-5" />}
            label="Cài đặt"
          />
        </div>
      </nav>
    </div>
  );
}

interface NavButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: number;
}

function NavButton({ active, onClick, icon, label, badge }: NavButtonProps) {
  return (
    <button
      onClick={onClick}
      className={`relative flex flex-col items-center justify-center py-1.5 rounded-xl transition ${
        active ? 'text-amber-400' : 'text-slate-500 hover:text-slate-300'
      }`}
    >
      <div className="relative">
        {icon}
        {badge !== undefined && (
          <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </div>
      <span className="text-[10px] font-medium mt-1">{label}</span>
    </button>
  );
}

export default App;
