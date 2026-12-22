import React, { useState } from 'react';
import { Radio, Plus, Phone, BookOpen, UserX, MessageSquare, Volume2, Trash2 } from 'lucide-react';
import type { OffTrackItem, OffTrackStatus, OffTrackType, ScriptProject } from '../types';

interface OffTrackTabProps {
  offTracks: OffTrackItem[];
  projects: ScriptProject[];
  activeProjectId: string | null;
  onAddOffTrack: (item: OffTrackItem) => void;
  onUpdateStatus: (id: string, status: OffTrackStatus) => void;
  onDeleteOffTrack: (id: string) => void;
}

const TYPE_META: Record<OffTrackType, { label: string; color: string; icon: React.ReactNode }> = {
  PHONE_CALL: {
    label: 'Gọi điện thoại',
    color: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    icon: <Phone className="w-3.5 h-3.5" />,
  },
  READING_TEXT: {
    label: 'Chữ viết tay / Tin nhắn / Note',
    color: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    icon: <BookOpen className="w-3.5 h-3.5" />,
  },
  OFF_SCREEN: {
    label: 'Ngoài khung hình',
    color: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    icon: <UserX className="w-3.5 h-3.5" />,
  },
  MONOLOGUE_VO: {
    label: 'Độc thoại / VO',
    color: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    icon: <MessageSquare className="w-3.5 h-3.5" />,
  },
  AMBIENCE_SFX: {
    label: 'Tiếng động / Room tone',
    color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    icon: <Volume2 className="w-3.5 h-3.5" />,
  },
};

export const OffTrackTab: React.FC<OffTrackTabProps> = ({
  offTracks,
  projects,
  activeProjectId,
  onAddOffTrack,
  onUpdateStatus,
  onDeleteOffTrack,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | OffTrackStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | OffTrackType>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [showForm, setShowForm] = useState(false);

  const [sceneNumber, setSceneNumber] = useState('');
  const [character, setCharacter] = useState('');
  const [type, setType] = useState<OffTrackType>('PHONE_CALL');
  const [lineOrDescription, setLineOrDescription] = useState('');
  const [note, setNote] = useState('');

  const getProjectLabel = (projectId: string) => {
    const found = projects.find((p) => p.id === projectId);
    if (!found) return 'Chưa rõ tập';
    return found.episodeName?.trim() || found.title;
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sceneNumber.trim() || !lineOrDescription.trim()) return;

    const targetProjectId =
      projectFilter !== 'all' ? projectFilter : activeProjectId || 'general';

    onAddOffTrack({
      id: `off_manual_${Date.now()}`,
      projectId: targetProjectId,
      sceneNumber: sceneNumber.trim(),
      character: character.trim() || 'Nhân vật',
      type,
      lineOrDescription: lineOrDescription.trim(),
      note: note.trim(),
      status: 'pending',
      isManual: true,
      createdAt: Date.now(),
    });

    setSceneNumber('');
    setCharacter('');
    setLineOrDescription('');
    setNote('');
    setShowForm(false);
  };

  // Lọc theo tập trước để các con số Chưa thu / Đã thu / Thu sau khớp đúng tập đang xem
  const projectScoped =
    projectFilter === 'all'
      ? offTracks
      : offTracks.filter((item) => item.projectId === projectFilter);

  const filtered = projectScoped.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (typeFilter !== 'all' && item.type !== typeFilter) return false;
    return true;
  });

  const pendingCount = projectScoped.filter((i) => i.status === 'pending').length;
  const recordedCount = projectScoped.filter((i) => i.status === 'recorded_on_set').length;
  const laterCount = projectScoped.filter((i) => i.status === 'record_later').length;

  return (
    <div className="space-y-4 pb-24">
      {/* Header Summary */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base text-slate-100 flex items-center gap-2">
              <Radio className="w-5 h-5 text-amber-400" />
              Quản lý Đoạn Off
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Theo dõi chữ viết tay, tin nhắn, gọi điện 1 đầu, playback nguồn để thu tại set hoặc thu sau.
            </p>
          </div>
          <button
            onClick={() => setShowForm(!showForm)}
            className="shrink-0 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold px-3 py-2 text-xs flex items-center gap-1"
          >
            <Plus className="w-4 h-4" /> Thêm Off
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <button
            onClick={() => setStatusFilter(statusFilter === 'pending' ? 'all' : 'pending')}
            className={`rounded-xl p-2 border ${
              statusFilter === 'pending'
                ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                : 'bg-slate-950 border-slate-800 text-slate-300'
            }`}
          >
            <span className="text-[11px] text-slate-400 block">Chưa thu</span>
            <strong className="text-sm">{pendingCount}</strong>
          </button>
          <button
            onClick={() =>
              setStatusFilter(statusFilter === 'recorded_on_set' ? 'all' : 'recorded_on_set')
            }
            className={`rounded-xl p-2 border ${
              statusFilter === 'recorded_on_set'
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                : 'bg-slate-950 border-slate-800 text-slate-300'
            }`}
          >
            <span className="text-[11px] text-slate-400 block">Đã thu tại set</span>
            <strong className="text-sm">{recordedCount}</strong>
          </button>
          <button
            onClick={() =>
              setStatusFilter(statusFilter === 'record_later' ? 'all' : 'record_later')
            }
            className={`rounded-xl p-2 border ${
              statusFilter === 'record_later'
                ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                : 'bg-slate-950 border-slate-800 text-slate-300'
            }`}
          >
            <span className="text-[11px] text-slate-400 block">Để thu sau</span>
            <strong className="text-sm">{laterCount}</strong>
          </button>
        </div>
      </div>

      {/* Add Manual Off Form */}
      {showForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl bg-slate-900 border border-amber-500/50 p-4 space-y-3"
        >
          <h3 className="text-sm font-semibold text-amber-300">
            Thêm ghi chú Đoạn Off mới
            {projectFilter !== 'all' ? ` (${getProjectLabel(projectFilter)})` : ''}
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Số Phân đoạn (VD: 8)"
              value={sceneNumber}
              onChange={(e) => setSceneNumber(e.target.value)}
              required
              className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
            <input
              type="text"
              placeholder="Tên nhân vật"
              value={character}
              onChange={(e) => setCharacter(e.target.value)}
              className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          <select
            value={type}
            onChange={(e) => setType(e.target.value as OffTrackType)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100"
          >
            <option value="PHONE_CALL">Gọi điện thoại (1 đầu)</option>
            <option value="READING_TEXT">Chữ viết tay / Tin nhắn / Note</option>
            <option value="OFF_SCREEN">Diễn viên ngoài khung hình</option>
            <option value="MONOLOGUE_VO">Độc thoại / Voice-Over</option>
            <option value="AMBIENCE_SFX">Tiếng động / Room tone</option>
          </select>

          <textarea
            placeholder="Nội dung thoại / tin nhắn phát sinh khi quay..."
            value={lineOrDescription}
            onChange={(e) => setLineOrDescription(e.target.value)}
            required
            rows={2}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
          />

          <input
            type="text"
            placeholder="Lưu ý thêm (VD: Đạo diễn thêm thoại đầu dây bên kia)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
          />

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 rounded-xl bg-amber-500 text-slate-950 font-semibold py-2 text-xs"
            >
              Lưu đoạn Off
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl bg-slate-800 text-slate-300 px-4 py-2 text-xs"
            >
              Hủy
            </button>
          </div>
        </form>
      )}

      {/* Episode / Project Filter Chips */}
      {projects.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button
            onClick={() => setProjectFilter('all')}
            className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium border ${
              projectFilter === 'all'
                ? 'bg-sky-500/20 text-sky-300 border-sky-500'
                : 'bg-slate-900 text-slate-400 border-slate-800'
            }`}
          >
            Tất cả tập ({offTracks.length})
          </button>
          {projects.map((p) => {
            const count = offTracks.filter((i) => i.projectId === p.id).length;
            const label = p.episodeName?.trim() || p.title;
            return (
              <button
                key={p.id}
                onClick={() => setProjectFilter(p.id)}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium border ${
                  projectFilter === p.id
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500'
                    : 'bg-slate-900 text-slate-400 border-slate-800'
                }`}
              >
                {label} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Type Filter Chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button
          onClick={() => setTypeFilter('all')}
          className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium border ${
            typeFilter === 'all'
              ? 'bg-slate-100 text-slate-950 border-slate-100'
              : 'bg-slate-900 text-slate-400 border-slate-800'
          }`}
        >
          Tất cả loại
        </button>
        {(Object.keys(TYPE_META) as OffTrackType[]).map((t) => (
          <button
            key={t}
            onClick={() => setTypeFilter(typeFilter === t ? 'all' : t)}
            className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium border ${
              typeFilter === t
                ? TYPE_META[t].color
                : 'bg-slate-900 text-slate-400 border-slate-800'
            }`}
          >
            {TYPE_META[t].label}
          </button>
        ))}
      </div>

      {/* List */}
      {filtered.length > 0 ? (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const meta = TYPE_META[item.type] || TYPE_META.OFF_SCREEN;
            const epLabel = getProjectLabel(item.projectId);
            return (
              <div
                key={item.id}
                className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold text-[11px]">
                      {epLabel}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-800 text-amber-300 font-bold text-xs">
                      PĐ {item.sceneNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 ${meta.color}`}
                    >
                      {meta.icon}
                      {meta.label}
                    </span>
                    {item.isManual && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-medium">
                        Tự thêm
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => onDeleteOffTrack(item.id)}
                    className="p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-200">{item.character}</p>
                  <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                    {item.lineOrDescription}
                  </p>
                  {item.note && (
                    <p className="text-[11px] text-amber-300/90 mt-1 italic">Lưu ý: {item.note}</p>
                  )}
                </div>

                {/* One-tap Status Switcher */}
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  <button
                    onClick={() => onUpdateStatus(item.id, 'pending')}
                    className={`rounded-lg py-1.5 text-[11px] font-medium border transition ${
                      item.status === 'pending'
                        ? 'bg-amber-500 text-slate-950 border-amber-500 font-semibold'
                        : 'bg-slate-950 text-slate-400 border-slate-800'
                    }`}
                  >
                    Chưa thu
                  </button>
                  <button
                    onClick={() => onUpdateStatus(item.id, 'recorded_on_set')}
                    className={`rounded-lg py-1.5 text-[11px] font-medium border transition ${
                      item.status === 'recorded_on_set'
                        ? 'bg-emerald-500 text-emerald-950 border-emerald-500 font-semibold'
                        : 'bg-slate-950 text-slate-400 border-slate-800'
                    }`}
                  >
                    Đã thu tại set
                  </button>
                  <button
                    onClick={() => onUpdateStatus(item.id, 'record_later')}
                    className={`rounded-lg py-1.5 text-[11px] font-medium border transition ${
                      item.status === 'record_later'
                        ? 'bg-sky-500 text-slate-950 border-sky-500 font-semibold'
                        : 'bg-slate-950 text-slate-400 border-slate-800'
                    }`}
                  >
                    Thu sau
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 p-8 text-center text-slate-400 text-xs">
          Chưa có đoạn Off nào phù hợp bộ lọc.
        </div>
      )}
    </div>
  );
};
