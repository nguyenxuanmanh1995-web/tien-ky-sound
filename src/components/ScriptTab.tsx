import React, { useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Loader2,
  Mic,
  AlertTriangle,
  Search,
  Trash2,
  Sparkles,
  CheckCircle2,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import type { AppSettings, OffTrackItem, ScriptProject } from '../types';
import { extractScriptText } from '../services/fileParsers';
import { analyzeScriptWithGemini } from '../services/geminiService';

interface ScriptTabProps {
  projects: ScriptProject[];
  activeProjectId: string | null;
  settings: AppSettings;
  onSelectProject: (id: string) => void;
  onAddProject: (project: ScriptProject, offTracks: OffTrackItem[]) => void;
  onUpdateProject: (id: string, updates: Partial<Pick<ScriptProject, 'title' | 'episodeName'>>) => void;
  onDeleteProject: (id: string) => void;
  onOpenSettings: () => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const ScriptTab: React.FC<ScriptTabProps> = ({
  projects,
  activeProjectId,
  settings,
  onSelectProject,
  onAddProject,
  onUpdateProject,
  onDeleteProject,
  onOpenSettings,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [queueProgress, setQueueProgress] = useState<{ current: number; total: number } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [onlyHighMic, setOnlyHighMic] = useState(false);

  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editEpisode, setEditEpisode] = useState('');
  const [editTitle, setEditTitle] = useState('');

  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0] || null;

  const startEditMeta = () => {
    if (!activeProject) return;
    setEditEpisode(activeProject.episodeName || '');
    setEditTitle(activeProject.title || '');
    setIsEditingMeta(true);
  };

  const saveEditMeta = () => {
    if (!activeProject) return;
    const nextEpisode = editEpisode.trim() || activeProject.episodeName;
    const nextTitle = editTitle.trim() || activeProject.title;
    onUpdateProject(activeProject.id, {
      episodeName: nextEpisode,
      title: nextTitle,
    });
    setIsEditingMeta(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = '';

    if (!settings.geminiApiKey.trim()) {
      setErrorMsg('Bạn chưa nhập Gemini API Key. Hãy vào mục Cài đặt để nhập key trước nhé.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setQueueProgress({ current: 0, total: files.length });

    let successCount = 0;
    const failedFiles: string[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setQueueProgress({ current: i + 1, total: files.length });
        setStatusMsg(
          `[${i + 1}/${files.length}] Đang đọc file "${file.name}"...`
        );

        try {
          const { text, warning } = await extractScriptText(file);
          setStatusMsg(
            `[${i + 1}/${files.length}] ${warning ? warning + ' ' : ''}Đang gửi AI phân tích kỹ "${file.name}", đếm mic & lọc đoạn Off...`
          );

          const { project, offTracks } = await analyzeScriptWithGemini(
            settings.geminiApiKey,
            settings.modelName,
            text,
            file.name,
            settings.highMicThreshold
          );

          onAddProject(project, offTracks);
          successCount++;

          if (i < files.length - 1) {
            setStatusMsg(
              `[${i + 1}/${files.length}] Xong "${file.name}" (${project.scenes.length} PĐ, ${offTracks.length} Off). Nghỉ 6 giây trước khi chạy tập tiếp theo...`
            );
            await sleep(6000);
          } else {
            setStatusMsg(
              files.length === 1
                ? `Hoàn tất! Đã tách ${project.scenes.length} phân đoạn và ${offTracks.length} đoạn cần lưu ý Off.`
                : `Hoàn tất hàng chờ! Đã phân tích thành công ${successCount}/${files.length} kịch bản.`
            );
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Lỗi không xác định';
          failedFiles.push(`${file.name} (${msg})`);
        }
      }

      if (failedFiles.length > 0) {
        setErrorMsg(
          `Có ${failedFiles.length}/${files.length} file gặp lỗi: ${failedFiles.join(' | ')}`
        );
      }
    } finally {
      setLoading(false);
      setQueueProgress(null);
    }
  };

  const filteredScenes = (activeProject?.scenes || []).filter((sc) => {
    if (onlyHighMic && !sc.hasHighMicCount) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      sc.sceneNumber.toLowerCase().includes(q) ||
      sc.heading.toLowerCase().includes(q) ||
      sc.summary.toLowerCase().includes(q) ||
      sc.characters.some((c) => c.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-4 pb-24">
      {/* Upload Card */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-900/70 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base text-slate-100 flex items-center gap-2">
              <FileText className="w-5 h-5 text-amber-400" />
              Tải lên Kịch bản (.doc / .docx / .txt)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Có thể chọn 1 hoặc nhiều tập cùng lúc. AI sẽ xếp hàng rà kỹ lần lượt từng tập một.
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".doc,.docx,.txt,.md"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={loading}
          className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 font-semibold py-3 text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {queueProgress
                ? `Đang phân tích tập ${queueProgress.current}/${queueProgress.total}...`
                : 'Đang phân tích kịch bản...'}
            </>
          ) : (
            <>
              <Upload className="w-4 h-4" />
              Chọn 1 hoặc nhiều file Kịch bản từ máy
            </>
          )}
        </button>

        {statusMsg && !errorMsg && (
          <div className="rounded-xl bg-emerald-950/50 border border-emerald-800/80 p-3 text-xs text-emerald-300 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-rose-950/60 border border-rose-800 p-3 text-xs text-rose-300 space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {!settings.geminiApiKey.trim() && (
              <button
                onClick={onOpenSettings}
                className="underline font-semibold text-amber-300"
              >
                Mở mục Cài đặt ngay &rarr;
              </button>
            )}
          </div>
        )}
      </div>

      {/* Project Switcher (hiển thị theo Số tập để dễ tìm) */}
      {projects.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {projects.map((p) => {
            const isActive = p.id === activeProject?.id;
            const tabLabel = p.episodeName?.trim() || p.title;
            return (
              <button
                key={p.id}
                onClick={() => {
                  onSelectProject(p.id);
                  setIsEditingMeta(false);
                }}
                className={`shrink-0 rounded-xl px-3 py-2 text-xs font-medium border transition flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                <span className="max-w-[140px] truncate">{tabLabel}</span>
                <span className="text-[10px] opacity-75">({p.scenes.length} PĐ)</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Active Project Summary */}
      {activeProject ? (
        <div className="space-y-3">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
            {isEditingMeta ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2">
                  <div>
                    <label className="block text-[11px] text-amber-300 font-medium mb-1">
                      Tên tập (hiển thị trên thanh chọn tập)
                    </label>
                    <input
                      type="text"
                      value={editEpisode}
                      onChange={(e) => setEditEpisode(e.target.value)}
                      placeholder="VD: Tập 3"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-amber-300 font-medium mb-1">
                      Tên dự án / phim
                    </label>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="VD: Bí ẩn căn hộ 503"
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={saveEditMeta}
                    className="flex-1 rounded-xl bg-amber-500 text-slate-950 font-semibold py-2 text-xs flex items-center justify-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" /> Lưu tên
                  </button>
                  <button
                    onClick={() => setIsEditingMeta(false)}
                    className="rounded-xl bg-slate-800 text-slate-300 px-4 py-2 text-xs flex items-center justify-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" /> Hủy
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-amber-400 font-semibold">
                    {activeProject.episodeName}
                  </span>
                  <h3 className="text-lg font-bold text-slate-100">{activeProject.title}</h3>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={startEditMeta}
                    className="p-2 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800"
                    title="Đổi tên dự án / tập"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm(`Xóa kịch bản "${activeProject.title}"?`)) {
                        onDeleteProject(activeProject.id);
                      }
                    }}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800"
                    title="Xóa kịch bản"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed">
              <div className="flex items-center gap-1.5 text-sky-400 font-semibold mb-1">
                <Sparkles className="w-3.5 h-3.5" /> Tóm tắt kịch bản
              </div>
              {activeProject.summary}
            </div>

            {activeProject.overallSoundNotes.length > 0 && (
              <div className="space-y-1">
                <span className="text-xs font-semibold text-amber-300">Lưu ý âm thanh chung:</span>
                <ul className="space-y-1">
                  {activeProject.overallSoundNotes.map((note, idx) => (
                    <li key={idx} className="text-xs text-slate-300 flex items-start gap-1.5">
                      <span className="text-amber-400">•</span>
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Search & Filter */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm phân đoạn, nhân vật..."
                className="w-full rounded-xl bg-slate-900 border border-slate-800 pl-9 pr-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>
            <button
              onClick={() => setOnlyHighMic(!onlyHighMic)}
              className={`rounded-xl px-3 py-2 text-xs font-medium border flex items-center gap-1.5 shrink-0 ${
                onlyHighMic
                  ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              Nhiều mic
            </button>
          </div>

          {/* Scenes List */}
          <div className="space-y-2.5">
            {filteredScenes.map((scene) => (
              <div
                key={scene.id}
                className={`rounded-2xl border p-3.5 space-y-2 ${
                  scene.hasHighMicCount
                    ? 'bg-rose-950/20 border-rose-800/70'
                    : 'bg-slate-900 border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 text-amber-300 font-bold text-xs">
                        PĐ {scene.sceneNumber}
                      </span>
                      <span className="text-[11px] text-slate-400 font-medium">
                        {scene.locationType} • {scene.timeOfDay}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-slate-100 mt-1">{scene.heading}</h4>
                  </div>

                  <div
                    className={`shrink-0 px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1 ${
                      scene.hasHighMicCount
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/50'
                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5" />
                    {scene.estimatedMics} mic
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">{scene.summary}</p>

                {scene.characters.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {scene.characters.map((ch, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[11px] text-slate-300"
                      >
                        {ch}
                      </span>
                    ))}
                  </div>
                )}

                {scene.micNotes && (
                  <p className="text-[11px] text-sky-300">
                    <strong>Bố trí mic:</strong> {scene.micNotes}
                  </p>
                )}

                {scene.soundWarnings.length > 0 && (
                  <div className="rounded-lg bg-amber-950/40 border border-amber-800/50 px-2.5 py-1.5 text-[11px] text-amber-200 space-y-0.5">
                    {scene.soundWarnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 p-8 text-center text-slate-400 text-xs space-y-2">
          <FileText className="w-8 h-8 mx-auto text-slate-600" />
          <p>Chưa có kịch bản nào. Hãy tải lên file .doc hoặc .docx để bắt đầu nhé.</p>
        </div>
      )}
    </div>
  );
};
