import React, { useRef, useState } from 'react';
import {
  Calendar,
  Image as ImageIcon,
  FileSpreadsheet,
  Loader2,
  AlertTriangle,
  Mic,
  Users,
  PlusCircle,
  Radio,
  Trash2,
} from 'lucide-react';
import type { AppSettings, OffTrackItem, ScheduleDay, ScriptProject } from '../types';
import { extractExcelScheduleText, fileToBase64 } from '../services/fileParsers';
import {
  analyzeExcelScheduleWithGemini,
  analyzeScheduleImageWithGemini,
} from '../services/geminiService';

interface ScheduleTabProps {
  schedules: ScheduleDay[];
  activeProject: ScriptProject | null;
  offTracks: OffTrackItem[];
  settings: AppSettings;
  onAddSchedules: (days: ScheduleDay[]) => void;
  onDeleteSchedule: (id: string) => void;
  onQuickNoteTake: (sceneNumber: string) => void;
  onOpenSettings: () => void;
}

export const ScheduleTab: React.FC<ScheduleTabProps> = ({
  schedules,
  activeProject,
  offTracks,
  settings,
  onAddSchedules,
  onDeleteSchedule,
  onQuickNoteTake,
  onOpenSettings,
}) => {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeDay = schedules.find((s) => s.id === selectedDayId) || schedules[0] || null;

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (!settings.geminiApiKey.trim()) {
      setErrorMsg('Bạn chưa nhập Gemini API Key. Hãy vào Cài đặt để nhập key.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const { base64, mimeType } = await fileToBase64(file);
      const days = await analyzeScheduleImageWithGemini(
        settings.geminiApiKey,
        settings.modelName,
        base64,
        mimeType,
        activeProject,
        settings.highMicThreshold
      );
      onAddSchedules(days);
      if (days[0]) setSelectedDayId(days[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi đọc ảnh lịch quay.');
    } finally {
      setLoading(false);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (!settings.geminiApiKey.trim()) {
      setErrorMsg('Bạn chưa nhập Gemini API Key. Hãy vào Cài đặt để nhập key.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const excelText = await extractExcelScheduleText(file);
      const days = await analyzeExcelScheduleWithGemini(
        settings.geminiApiKey,
        settings.modelName,
        excelText,
        activeProject,
        settings.highMicThreshold
      );
      onAddSchedules(days);
      if (days[0]) setSelectedDayId(days[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi đọc file Excel lịch quay.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 pb-24">
      {/* Upload Action Buttons */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base text-slate-100 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-amber-400" />
              Đọc Lịch Quay
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {activeProject
                ? `Đang đối chiếu với kịch bản: ${activeProject.title}`
                : 'Mẹo: Tải kịch bản ở tab Kịch bản trước để AI đối chiếu chuẩn hơn.'}
            </p>
          </div>
        </div>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />
        <input
          ref={excelInputRef}
          type="file"
          accept=".xlsx,.xls"
          onChange={handleExcelUpload}
          className="hidden"
        />

        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={() => imageInputRef.current?.click()}
            disabled={loading}
            className="rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-3 px-3 text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
            Ảnh lịch hàng ngày
          </button>

          <button
            onClick={() => excelInputRef.current?.click()}
            disabled={loading}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-3 px-3 text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-4 h-4" />
            )}
            Lịch Excel (.xlsx)
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-rose-950/60 border border-rose-800 p-3 text-xs text-rose-300 space-y-1.5">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {!settings.geminiApiKey.trim() && (
              <button onClick={onOpenSettings} className="underline font-semibold text-amber-300">
                Đi tới Cài đặt &rarr;
              </button>
            )}
          </div>
        )}
      </div>

      {/* Day selector pills */}
      {schedules.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {schedules.map((day) => {
            const isSelected = day.id === activeDay?.id;
            return (
              <button
                key={day.id}
                onClick={() => setSelectedDayId(day.id)}
                className={`shrink-0 rounded-xl px-3 py-2 text-xs font-medium border transition flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                {day.highMicAlert && <span className="w-2 h-2 rounded-full bg-rose-500" />}
                <span>{day.dateLabel || day.dayTitle}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Active Schedule Day Details */}
      {activeDay ? (
        <div className="space-y-3">
          {/* High Mic Alert Banner */}
          {activeDay.highMicAlert && (
            <div className="rounded-2xl bg-rose-950/60 border border-rose-600/80 p-3.5 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-bold text-rose-300 uppercase tracking-wide">
                  Cảnh báo ngày quay nhiều Mic ({activeDay.maxMicsNeeded} mic)
                </p>
                <p className="text-rose-200">
                  {activeDay.alertMessage ||
                    `Có phân đoạn cần tới ${activeDay.maxMicsNeeded} mic. Kiểm tra kỹ bộ thu phát, pin và tần số!`}
                </p>
              </div>
            </div>
          )}

          {/* Daily Summary Card */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs text-amber-400 font-semibold">{activeDay.dateLabel}</span>
                <h3 className="text-base font-bold text-slate-100">{activeDay.dayTitle}</h3>
              </div>
              <button
                onClick={() => {
                  if (window.confirm('Xóa lịch quay ngày này?')) {
                    onDeleteSchedule(activeDay.id);
                  }
                }}
                className="p-2 rounded-lg text-slate-500 hover:text-rose-400"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2">
                <span className="text-[11px] text-slate-400 block">Phân đoạn</span>
                <strong className="text-sm text-slate-100">{activeDay.entries.length}</strong>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2">
                <span className="text-[11px] text-slate-400 block">Diễn viên</span>
                <strong className="text-sm text-sky-300 flex items-center justify-center gap-1">
                  <Users className="w-3.5 h-3.5" /> {activeDay.totalCastCount}
                </strong>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2">
                <span className="text-[11px] text-slate-400 block">Mic tối đa</span>
                <strong
                  className={`text-sm flex items-center justify-center gap-1 ${
                    activeDay.highMicAlert ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" /> {activeDay.maxMicsNeeded}
                </strong>
              </div>
            </div>

            {activeDay.aiDailySummary && (
              <p className="text-xs text-slate-300 bg-slate-950/70 rounded-xl p-3 border border-slate-800 leading-relaxed">
                {activeDay.aiDailySummary}
              </p>
            )}
          </div>

          {/* Scene-by-Scene Schedule Breakdown */}
          <div className="space-y-2.5">
            {activeDay.entries.map((entry, idx) => {
              const matchedScene = activeProject?.scenes.find(
                (s) => s.sceneNumber.toLowerCase() === entry.sceneNumber.toLowerCase()
              );
              const sceneOffTracks = offTracks.filter(
                (o) => o.sceneNumber.toLowerCase() === entry.sceneNumber.toLowerCase()
              );
              const isHighMic = entry.estimatedMics >= settings.highMicThreshold;

              return (
                <div
                  key={`${entry.sceneNumber}_${idx}`}
                  className={`rounded-2xl border p-3.5 space-y-2.5 ${
                    isHighMic
                      ? 'bg-rose-950/20 border-rose-800/70'
                      : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 font-bold text-xs">
                          PĐ {entry.sceneNumber}
                        </span>
                        {entry.timeSlot && (
                          <span className="text-[11px] text-slate-400 font-medium">
                            {entry.timeSlot}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-semibold text-slate-100 mt-1">
                        {entry.location || matchedScene?.heading || 'Chưa rõ bối cảnh'}
                      </h4>
                    </div>

                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1 ${
                        isHighMic
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/50'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      }`}
                    >
                      <Mic className="w-3.5 h-3.5" />
                      {entry.estimatedMics} mic
                    </span>
                  </div>

                  {matchedScene?.summary && (
                    <p className="text-xs text-slate-300 leading-relaxed">{matchedScene.summary}</p>
                  )}

                  {entry.cast.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {entry.cast.map((actor, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[11px] text-slate-300"
                        >
                          {actor}
                        </span>
                      ))}
                    </div>
                  )}

                  {(entry.notes || matchedScene?.soundWarnings.length) && (
                    <div className="rounded-xl bg-amber-950/35 border border-amber-800/50 p-2.5 text-[11px] text-amber-200 space-y-1">
                      {entry.notes && <p>• {entry.notes}</p>}
                      {matchedScene?.soundWarnings.map((w, i) => (
                        <p key={i}>• {w}</p>
                      ))}
                    </div>
                  )}

                  {sceneOffTracks.length > 0 && (
                    <div className="rounded-xl bg-sky-950/40 border border-sky-800/60 p-2.5 text-[11px] text-sky-200 space-y-1">
                      <div className="font-semibold flex items-center gap-1 text-sky-300">
                        <Radio className="w-3.5 h-3.5" /> Có {sceneOffTracks.length} đoạn cần lưu ý OFF:
                      </div>
                      {sceneOffTracks.map((off) => (
                        <p key={off.id}>
                          • <strong>{off.character}:</strong> {off.lineOrDescription} (
                          {off.status === 'recorded_on_set'
                            ? 'Đã thu'
                            : off.status === 'record_later'
                            ? 'Thu sau'
                            : 'Chưa thu'}
                          )
                        </p>
                      ))}
                    </div>
                  )}

                  <button
                    onClick={() => onQuickNoteTake(entry.sceneNumber)}
                    className="w-full rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 py-2 text-xs font-medium flex items-center justify-center gap-1.5 border border-slate-700"
                  >
                    <PlusCircle className="w-3.5 h-3.5 text-amber-400" />
                    Ghi chú Take / File cho PĐ {entry.sceneNumber}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 p-8 text-center text-slate-400 text-xs space-y-2">
          <Calendar className="w-8 h-8 mx-auto text-slate-600" />
          <p>
            Chưa có lịch quay nào. Hãy gửi ảnh lịch quay hôm nay hoặc file Excel lịch 10 ngày lên để app tóm tắt cho bạn nhé.
          </p>
        </div>
      )}
    </div>
  );
};
