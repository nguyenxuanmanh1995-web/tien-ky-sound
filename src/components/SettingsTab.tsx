import React, { useRef, useState } from 'react';
import {
  Key,
  CheckCircle2,
  AlertCircle,
  Sliders,
  ExternalLink,
  Wifi,
  Database,
  Trash2,
  Download,
  Upload,
  CloudUpload,
  CloudDownload,
  Loader2,
} from 'lucide-react';
import type { AppDataState, AppSettings } from '../types';
import { testGeminiConnection } from '../services/geminiService';
import { exportBackupJson, parseBackupJson } from '../services/storage';
import {
  uploadBackupToDrive,
  downloadBackupFromDrive,
} from '../services/googleDriveService';

interface SettingsTabProps {
  settings: AppSettings;
  fullState?: AppDataState;
  onUpdateSettings: (next: AppSettings) => void;
  onRestoreState?: (nextState: AppDataState) => void;
  onClearAllData: () => void;
  stats: { projects: number; schedules: number; offTracks: number; takeNotes: number };
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  settings,
  fullState,
  onUpdateSettings,
  onRestoreState,
  onClearAllData,
  stats,
}) => {
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [apiKeyInput, setApiKeyInput] = useState(settings.geminiApiKey);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const [driveLoading, setDriveLoading] = useState<'up' | 'down' | null>(null);

  const handleSaveKey = () => {
    onUpdateSettings({ ...settings, geminiApiKey: apiKeyInput.trim() });
    setTestResult({ ok: true, msg: 'Đã lưu API Key vào máy.' });
  };

  const handleTest = async () => {
    const keyToTest = apiKeyInput.trim();
    onUpdateSettings({ ...settings, geminiApiKey: keyToTest });
    setTesting(true);
    setTestResult(null);
    try {
      const msg = await testGeminiConnection(keyToTest, settings.modelName);
      setTestResult({ ok: true, msg });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'Kết nối thất bại.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleExportBackup = () => {
    if (!fullState) {
      setBackupMsg({ ok: false, msg: 'Chưa nối dữ liệu backup từ App.tsx.' });
      return;
    }
    try {
      exportBackupJson(fullState);
      setBackupMsg({
        ok: true,
        msg: 'Đã xuất file JSON backup. Bạn có thể lưu file này lên Google Drive để đồng bộ giữa các máy.',
      });
    } catch {
      setBackupMsg({ ok: false, msg: 'Không thể xuất file backup.' });
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!onRestoreState) {
      setBackupMsg({ ok: false, msg: 'Chưa nối hàm khôi phục từ App.tsx.' });
      return;
    }
    try {
      const restored = await parseBackupJson(file);
      onRestoreState(restored);
      setApiKeyInput(restored.settings.geminiApiKey);
      setBackupMsg({
        ok: true,
        msg: `Đã khôi phục thành công ${restored.projects.length} kịch bản và ${restored.schedules.length} ngày lịch quay!`,
      });
    } catch (err) {
      setBackupMsg({
        ok: false,
        msg: err instanceof Error ? err.message : 'File backup không hợp lệ.',
      });
    }
  };

  const handleDriveUpload = async () => {
    if (!fullState) {
      setBackupMsg({ ok: false, msg: 'Chưa nối dữ liệu backup từ App.tsx.' });
      return;
    }
    setDriveLoading('up');
    setBackupMsg(null);
    try {
      await uploadBackupToDrive(fullState as unknown as Record<string, unknown>);
      setBackupMsg({
        ok: true,
        msg: `Đã đẩy ${stats.projects} kịch bản, ${stats.schedules} lịch quay, ${stats.offTracks} đoạn Off lên Google Drive (tien_ky_sound_backup.json).`,
      });
    } catch (err) {
      setBackupMsg({
        ok: false,
        msg: err instanceof Error ? err.message : 'Đẩy dữ liệu lên Google Drive thất bại.',
      });
    } finally {
      setDriveLoading(null);
    }
  };

  const handleDriveDownload = async () => {
    if (!onRestoreState) {
      setBackupMsg({ ok: false, msg: 'Chưa nối hàm khôi phục từ App.tsx.' });
      return;
    }
    setDriveLoading('down');
    setBackupMsg(null);
    try {
      const data = await downloadBackupFromDrive();
      if (!data) {
        setBackupMsg({
          ok: false,
          msg: 'Chưa tìm thấy file sao lưu (tien_ky_sound_backup.json) trên Google Drive của bạn. Hãy bấm "Đẩy lên Drive" từ máy đã có dữ liệu trước.',
        });
        return;
      }
      const restored = data as unknown as AppDataState;
      onRestoreState(restored);
      if (restored.settings?.geminiApiKey) {
        setApiKeyInput(restored.settings.geminiApiKey);
      }
      setBackupMsg({
        ok: true,
        msg: `Đã đồng bộ từ Google Drive: ${restored.projects?.length ?? 0} kịch bản và ${restored.schedules?.length ?? 0} ngày lịch quay!`,
      });
    } catch (err) {
      setBackupMsg({
        ok: false,
        msg: err instanceof Error ? err.message : 'Tải dữ liệu từ Google Drive thất bại.',
      });
    } finally {
      setDriveLoading(null);
    }
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2 text-amber-400 font-semibold">
          <Key className="w-5 h-5" />
          <h2>Cấu hình Gemini AI (Cần 5G/WiFi khi phân tích)</h2>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">Gemini API Key</label>
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="AIzaSy..."
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleSaveKey}
            className="flex-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-2.5 text-sm transition"
          >
            Lưu Key
          </button>
          <button
            onClick={handleTest}
            disabled={testing}
            className="flex-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium py-2.5 text-sm border border-slate-700 flex items-center justify-center gap-1.5 transition disabled:opacity-50"
          >
            <Wifi className="w-4 h-4" />
            {testing ? 'Đang thử...' : 'Test kết nối'}
          </button>
        </div>

        {testResult && (
          <div
            className={`rounded-xl p-3 text-xs flex items-start gap-2 ${
              testResult.ok
                ? 'bg-emerald-950/60 border border-emerald-800 text-emerald-300'
                : 'bg-rose-950/60 border border-rose-800 text-rose-300'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{testResult.msg}</span>
          </div>
        )}

        <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 text-xs text-slate-300 space-y-1.5">
          <p className="font-semibold text-amber-300">Hướng dẫn lấy Gemini API Key (1 phút):</p>
          <p className="text-slate-400">
            Lưu ý: Gói <strong>Gemini Plus</strong> dùng trên web/app không tự sinh API Key, nhưng bạn có thể tạo{' '}
            <strong>API Key miễn phí</strong> chính chủ Google rất nhanh:
          </p>
          <ol className="list-decimal list-inside space-y-1 text-slate-300">
            <li>
              Mở trình duyệt vào{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-amber-400 underline inline-flex items-center gap-0.5"
              >
                aistudio.google.com/apikey <ExternalLink className="w-3 h-3" />
              </a>
            </li>
            <li>Đăng nhập tài khoản Google của bạn.</li>
            <li>
              Bấm nút <strong>Create API key</strong> &rarr; chọn dự án mặc định &rarr; bấm <strong>Copy</strong>.
            </li>
            <li>Dán vào ô phía trên và bấm <strong>Lưu Key</strong>.</li>
          </ol>
        </div>
      </div>

      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sky-400 font-semibold">
          <Sliders className="w-5 h-5" />
          <h2>Tùy chỉnh Tiền kỳ &amp; Cảnh báo Mic</h2>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">Model Gemini xử lý</label>
          <select
            value={settings.modelName}
            onChange={(e) => onUpdateSettings({ ...settings, modelName: e.target.value })}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
          >
            <option value="gemini-3.5-flash-lite">
              Gemini 3.5 Flash Lite (Khuyên dùng - Nhanh, đọc ảnh &amp; kịch bản dài)
            </option>
            <option value="gemini-3.5-flash">Gemini 3.5 Flash (Cân bằng tốc độ &amp; độ sâu)</option>
            <option value="gemini-3.5-pro">Gemini 3.5 Pro (Phân tích sâu hơn)</option>
          </select>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-400">Số micro của đoàn / ngưỡng cảnh báo</span>
            <span className="text-amber-400 font-bold">&ge; {settings.highMicThreshold} mic</span>
          </div>
          <input
            type="range"
            min={2}
            max={16}
            value={settings.highMicThreshold}
            onChange={(e) =>
              onUpdateSettings({ ...settings, highMicThreshold: Number(e.target.value) })
            }
            className="w-full accent-amber-500"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Cảnh nào có từ {settings.highMicThreshold} nhân vật nói trở lên sẽ hiện cảnh báo đỏ trên Lịch quay.
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2 text-emerald-400 font-semibold">
          <Database className="w-5 h-5" />
          <h2>Dữ liệu Offline &amp; Đồng bộ Google Drive</h2>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-slate-950 p-2.5 border border-slate-800">
            <span className="text-slate-400 block">Kịch bản đã lưu</span>
            <strong className="text-base text-slate-100">{stats.projects}</strong>
          </div>
          <div className="rounded-xl bg-slate-950 p-2.5 border border-slate-800">
            <span className="text-slate-400 block">Ngày lịch quay</span>
            <strong className="text-base text-slate-100">{stats.schedules}</strong>
          </div>
          <div className="rounded-xl bg-slate-950 p-2.5 border border-slate-800">
            <span className="text-slate-400 block">Đoạn Off</span>
            <strong className="text-base text-slate-100">{stats.offTracks}</strong>
          </div>
          <div className="rounded-xl bg-slate-950 p-2.5 border border-slate-800">
            <span className="text-slate-400 block">Ghi chú Take</span>
            <strong className="text-base text-slate-100">{stats.takeNotes}</strong>
          </div>
        </div>

        <div className="rounded-xl bg-slate-950/80 border border-sky-900/60 p-3 space-y-2">
          <p className="text-xs font-semibold text-sky-400">
            Đồng bộ tự động qua Google Drive (PC &harr; Điện thoại)
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleDriveUpload}
              disabled={driveLoading !== null}
              className="rounded-xl bg-sky-600 hover:bg-sky-500 text-white py-2.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
            >
              {driveLoading === 'up' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              {driveLoading === 'up' ? 'Đang đẩy...' : 'Đẩy lên Drive'}
            </button>
            <button
              onClick={handleDriveDownload}
              disabled={driveLoading !== null}
              className="rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-700/60 py-2.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
            >
              {driveLoading === 'down' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudDownload className="w-4 h-4" />
              )}
              {driveLoading === 'down' ? 'Đang kéo...' : 'Kéo về máy'}
            </button>
          </div>
        </div>

        <input
          ref={restoreInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportBackup}
          className="hidden"
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={handleExportBackup}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <Download className="w-4 h-4" /> Xuất Backup JSON
          </button>
          <button
            onClick={() => restoreInputRef.current?.click()}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 py-2.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            <Upload className="w-4 h-4" /> Nhập Backup JSON
          </button>
        </div>

        {backupMsg && (
          <div
            className={`rounded-xl p-2.5 text-xs ${
              backupMsg.ok
                ? 'bg-emerald-950/60 border border-emerald-800 text-emerald-300'
                : 'bg-rose-950/60 border border-rose-800 text-rose-300'
            }`}
          >
            {backupMsg.msg}
          </div>
        )}

        <p className="text-xs text-slate-400">
          Dùng <strong>Đẩy lên Drive</strong> trên máy có dữ liệu chuẩn, sau đó sang thiết bị khác bấm <strong>Kéo về máy</strong> để đồng bộ ngay lập tức (đăng nhập bằng <code>nguyenxuanmanh1995@gmail.com</code>).
        </p>

        <button
          onClick={() => {
            if (window.confirm('Xóa toàn bộ kịch bản, lịch quay và ghi chú đã lưu?')) {
              onClearAllData();
            }
          }}
          className="w-full rounded-xl bg-rose-950/60 hover:bg-rose-900/60 border border-rose-800 text-rose-300 py-2.5 text-xs font-medium flex items-center justify-center gap-1.5"
        >
          <Trash2 className="w-4 h-4" /> Xóa toàn bộ dữ liệu bộ nhớ
        </button>
      </div>
    </div>
  );
};
