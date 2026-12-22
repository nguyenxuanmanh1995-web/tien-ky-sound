import React, { useEffect, useState } from 'react';
import { Clapperboard, Plus, Copy, Check, Trash2, Search } from 'lucide-react';
import type { OffTrackItem, TakeNote, TakeStatus } from '../types';

interface TakeNotesTabProps {
  takeNotes: TakeNote[];
  offTracks: OffTrackItem[];
  activeProjectId: string | null;
  prefillSceneNumber: string | null;
  onClearPrefill: () => void;
  onAddTakeNote: (note: TakeNote) => void;
  onDeleteTakeNote: (id: string) => void;
}

const STATUS_BADGE: Record<TakeStatus, { label: string; cls: string }> = {
  ok: { label: 'OK / Sạch', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  noisy: { label: 'Vướng ồn', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  need_off: { label: 'Cần thu Off', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  mic_issue: { label: 'Lỗi Mic / Sột soạt', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
};

export const TakeNotesTab: React.FC<TakeNotesTabProps> = ({
  takeNotes,
  offTracks,
  activeProjectId,
  prefillSceneNumber,
  onClearPrefill,
  onAddTakeNote,
  onDeleteTakeNote,
}) => {
  const [sceneNumber, setSceneNumber] = useState('');
  const [takeNumber, setTakeNumber] = useState('');
  const [fileNumber, setFileNumber] = useState('');
  const [status, setStatus] = useState<TakeStatus>('ok');
  const [note, setNote] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (prefillSceneNumber) {
      setSceneNumber(prefillSceneNumber);
      onClearPrefill();
    }
  }, [prefillSceneNumber, onClearPrefill]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sceneNumber.trim()) return;

    onAddTakeNote({
      id: `take_${Date.now()}`,
      projectId: activeProjectId || 'general',
      sceneNumber: sceneNumber.trim(),
      takeNumber: takeNumber.trim() || '1',
      fileNumber: fileNumber.trim(),
      status,
      note: note.trim(),
      timestamp: Date.now(),
    });

    setTakeNumber('');
    setFileNumber('');
    setNote('');
  };

  const handleCopyReport = async () => {
    const lines: string[] = [];
    lines.push(`=== BÁO CÁO ÂM THANH TIỀN KỲ (${new Date().toLocaleDateString('vi-VN')}) ===`);
    lines.push('');
    lines.push('--- GHI CHÚ TAKE / FILE ---');
    takeNotes.forEach((t) => {
      const st = STATUS_BADGE[t.status]?.label || t.status;
      lines.push(
        `• PĐ ${t.sceneNumber} | Take ${t.takeNumber}${t.fileNumber ? ` | File: ${t.fileNumber}` : ''} | [${st}] ${t.note}`
      );
    });

    const pendingOff = offTracks.filter((o) => o.status !== 'recorded_on_set');
    if (pendingOff.length > 0) {
      lines.push('');
      lines.push('--- ĐOẠN OFF CẦN LƯU Ý / THU SAU ---');
      pendingOff.forEach((o) => {
        const st = o.status === 'record_later' ? 'Để thu sau' : 'Chưa thu';
        lines.push(`• PĐ ${o.sceneNumber} (${o.character}): ${o.lineOrDescription} [${st}]`);
      });
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      alert(lines.join('\n'));
    }
  };

  const filtered = takeNotes.filter((t) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      t.sceneNumber.toLowerCase().includes(q) ||
      t.fileNumber.toLowerCase().includes(q) ||
      t.note.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 pb-24">
      {/* Quick Log Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-base text-slate-100 flex items-center gap-2">
            <Clapperboard className="w-5 h-5 text-amber-400" />
            Ghi chú Take / File máy thu
          </h2>
          <button
            type="button"
            onClick={handleCopyReport}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 flex items-center gap-1"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Đã copy' : 'Xuất Report'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Phân đoạn *</label>
            <input
              type="text"
              placeholder="VD: 12A"
              value={sceneNumber}
              onChange={(e) => setSceneNumber(e.target.value)}
              required
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Take số</label>
            <input
              type="text"
              placeholder="VD: 3"
              value={takeNumber}
              onChange={(e) => setTakeNumber(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Tên File</label>
            <input
              type="text"
              placeholder="VD: T014"
              value={fileNumber}
              onChange={(e) => setFileNumber(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {(Object.keys(STATUS_BADGE) as TakeStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatus(st)}
              className={`rounded-xl py-2 px-2 text-xs font-medium border transition ${
                status === st
                  ? STATUS_BADGE[st].cls + ' font-semibold'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              }`}
            >
              {STATUS_BADGE[st].label}
            </button>
          ))}
        </div>

        <textarea
          placeholder="Ghi chú nhanh (VD: Vướng tiếng xe máy đoạn cuối, cần thu bù off câu cuối...)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
        />

        <button
          type="submit"
          className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-2.5 text-sm flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Lưu ghi chú Take
        </button>
      </form>

      {/* Search */}
      {takeNotes.length > 0 && (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo phân đoạn, tên file, nội dung..."
            className="w-full rounded-xl bg-slate-900 border border-slate-800 pl-9 pr-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
          />
        </div>
      )}

      {/* Take List */}
      <div className="space-y-2">
        {filtered.map((item) => {
          const badge = STATUS_BADGE[item.status] || STATUS_BADGE.ok;
          return (
            <div
              key={item.id}
              className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md bg-slate-800 text-amber-300 font-bold text-xs">
                    PĐ {item.sceneNumber}
                  </span>
                  <span className="text-xs font-semibold text-slate-200">
                    Take {item.takeNumber}
                  </span>
                  {item.fileNumber && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-700 text-[11px] font-mono text-slate-300">
                      {item.fileNumber}
                    </span>
                  )}
                  <span className={`px-2 py-0.5 rounded-md border text-[11px] ${badge.cls}`}>
                    {badge.label}
                  </span>
                </div>

                <button
                  onClick={() => onDeleteTakeNote(item.id)}
                  className="p-1 text-slate-500 hover:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {item.note && <p className="text-xs text-slate-300">{item.note}</p>}

              <p className="text-[10px] text-slate-500">
                {new Date(item.timestamp).toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                • {new Date(item.timestamp).toLocaleDateString('vi-VN')}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
