import type { OffTrackItem, OffTrackType, Scene, ScheduleDay, ScriptProject } from '../types';

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: {
    message?: string;
    code?: number;
  };
}

const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

async function callGemini(
  apiKey: string,
  modelName: string,
  parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>,
  expectJson = true
): Promise<string> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Bạn chưa nhập Gemini API Key. Vào mục Cài đặt để nhập key nhé.');
  }

  const targetModel = (modelName || FALLBACK_MODEL).replace(/^models\//, '').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${encodeURIComponent(
    cleanKey
  )}`;

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts }],
    generationConfig: expectJson
      ? { responseMimeType: 'application/json', temperature: 0.15 }
      : { temperature: 0.2 },
  };

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      'Không thể kết nối tới máy chủ Gemini (Failed to fetch). Vui lòng kiểm tra Wi-Fi/4G, VPN hoặc thử lại.'
    );
  }

  const data = (await res.json()) as GeminiResponse;

  if (!res.ok || data.error) {
    const errMsg = data.error?.message || `Lỗi kết nối Gemini (${res.status})`;
    if (
      targetModel !== FALLBACK_MODEL &&
      /no longer available|not found|deprecated/i.test(errMsg)
    ) {
      return callGemini(cleanKey, FALLBACK_MODEL, parts, expectJson);
    }
    throw new Error(errMsg);
  }

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini không trả về kết quả. Vui lòng thử lại.');
  }
  return text;
}

export async function testGeminiConnection(apiKey: string, modelName: string): Promise<string> {
  const reply = await callGemini(
    apiKey,
    modelName,
    [{ text: 'Trả lời ngắn gọn bằng tiếng Việt: Kết nối thành công!' }],
    false
  );
  return reply.trim();
}

interface ParsedScriptAIResponse {
  title: string;
  episodeName: string;
  summary: string;
  overallSoundNotes: string[];
  scenes: Array<{
    sceneNumber: string;
    heading: string;
    locationType: 'NỘI' | 'NGOẠI' | 'NỘI/NGOẠI';
    timeOfDay: string;
    summary: string;
    characters: string[];
    estimatedMics: number;
    micNotes: string;
    soundWarnings: string[];
  }>;
  offTracks: Array<{
    sceneNumber: string;
    character: string;
    type: OffTrackType;
    lineOrDescription: string;
    note: string;
  }>;
}

export async function analyzeScriptWithGemini(
  apiKey: string,
  modelName: string,
  scriptText: string,
  fileName: string,
  highMicThreshold: number
): Promise<{ project: ScriptProject; offTracks: OffTrackItem[] }> {
  const truncatedText = scriptText.slice(0, 350000);

  const prompt = `Bạn là một Đạo diễn Âm thanh Tiền kỳ (Production Sound Mixer) chuyên nghiệp cho phim truyền hình Việt Nam.
Hãy đọc toàn bộ kịch bản dưới đây và trả về JSON chính xác theo cấu trúc sau để tổ âm thanh chuẩn bị tiền kỳ:

1. Tóm tắt kịch bản tổng quan và các lưu ý âm thanh chung cho cả tập/phim.
2. Tách chi tiết TỪNG PHÂN ĐOẠN (Scene):
   - sceneNumber: Giữ CHÍNH XÁC mã phân đoạn gốc trong kịch bản (VD: "tập1pd4", "tập4pd5.a", "12A"... KHÔNG tự ý đổi định dạng nếu có sẵn).
   - heading: Tiêu đề cảnh đầy đủ.
   - locationType: "NỘI", "NGOẠI", hoặc "NỘI/NGOẠI".
   - timeOfDay: "NGÀY", "ĐÊM", "CHIỀU"...
   - summary: Tóm tắt ngắn gọn nội dung cảnh (1-2 câu).
   - characters: Danh sách tên các nhân vật CÓ THOẠI trong cảnh.
   - estimatedMics: Số lượng mic tối thiểu cần dùng (đếm đúng số nhân vật có thoại trong cảnh, tối thiểu 1 nếu có thoại).
   - micNotes: Gợi ý bố trí mic (VD: "Cần 6 mic cài + 1 boom", "Vượt ngưỡng ${highMicThreshold} mic của đoàn!").
   - soundWarnings: Mảng các cảnh báo âm thanh tiền kỳ cụ thể. BẮT BUỘC kiểm tra và ghi rõ nếu có:
     * Cảnh MƯA có thoại trực tiếp (nguy cơ ướt mic cài / tiếng mưa át thoại).
     * Cảnh diễn viên KHÔNG MẶC ÁO / trang phục hở không có điểm cài mic.
     * Cảnh ĐỔ NƯỚC / TẠT NƯỚC / TÉ NƯỚC vào người diễn viên (nguy cơ hỏng bộ phát).
     * Cảnh ngoại ồn ào, đông quần chúng, hành động va chạm mạnh, không gian vang.
3. Phát hiện TẤT CẢ CÁC ĐOẠN OFF (offTracks) cần lưu ý thu bù hoặc thu sau theo đúng 5 nhóm:
   - "OFF_SCREEN": Diễn viên nói khi không có trong hình / nói từ ngoài khung hình.
   - "PHONE_CALL": Cảnh gọi điện thoại. Ghi rõ trong "note": "Gọi điện thoại: Nếu quay 2 đầu thì đủ, chỉ quay 1 đầu thì đầu bên kia phải thu OFF".
   - "READING_TEXT": Nhân vật đọc note, nhật ký, thư, tin nhắn, bài báo. Ghi rõ trong "note": "Đọc nhật ký/note/tin nhắn: Cần lưu ý thu OFF".
   - "MONOLOGUE_VO": Nhân vật độc thoại nội tâm / suy nghĩ / voice-over cần thu off.
   - "AMBIENCE_SFX": Tiếng động hoặc không gian đặc biệt cần thu riêng (wild track / room tone).

Trả về JSON theo schema:
{
  "title": "Tên phim",
  "episodeName": "Tập số mấy hoặc tên file",
  "summary": "Tóm tắt nội dung kịch bản",
  "overallSoundNotes": ["Lưu ý 1", "Lưu ý 2"],
  "scenes": [ ... ],
  "offTracks": [
    {
      "sceneNumber": "tập1pd12",
      "character": "Tên nhân vật",
      "type": "PHONE_CALL",
      "lineOrDescription": "Đoạn thoại hoặc mô tả ngắn",
      "note": "Ghi chú cụ thể cho tổ âm thanh"
    }
  ]
}

NỘI DUNG KỊCH BẢN (${fileName}):
"""
${truncatedText}
"""`;

  const rawJson = await callGemini(apiKey, modelName, [{ text: prompt }], true);
  const parsed = JSON.parse(rawJson) as ParsedScriptAIResponse;
  const projectId = `proj_${Date.now()}`;

  const scenes: Scene[] = (parsed.scenes || []).map((s, idx) => {
    const mics = Number(s.estimatedMics) || s.characters?.length || 1;
    return {
      id: `${projectId}_sc_${idx}`,
      sceneNumber: String(s.sceneNumber || idx + 1),
      heading: s.heading || `Phân đoạn ${s.sceneNumber || idx + 1}`,
      locationType: s.locationType || 'NỘI',
      timeOfDay: s.timeOfDay || 'NGÀY',
      summary: s.summary || '',
      characters: Array.isArray(s.characters) ? s.characters : [],
      estimatedMics: mics,
      micNotes: s.micNotes || '',
      soundWarnings: Array.isArray(s.soundWarnings) ? s.soundWarnings : [],
      hasHighMicCount: mics >= highMicThreshold,
    };
  });

  const project: ScriptProject = {
    id: projectId,
    title: parsed.title || fileName.replace(/\.(docx?|txt)$/i, ''),
    episodeName: parsed.episodeName || 'Tập hiện tại',
    fileName,
    summary: parsed.summary || '',
    overallSoundNotes: Array.isArray(parsed.overallSoundNotes) ? parsed.overallSoundNotes : [],
    scenes,
    rawTextPreview: truncatedText.slice(0, 1500),
    createdAt: Date.now(),
  };

  const offTracks: OffTrackItem[] = (parsed.offTracks || []).map((o, idx) => ({
    id: `${projectId}_off_${idx}_${Date.now()}`,
    projectId,
    sceneNumber: String(o.sceneNumber || '?'),
    character: o.character || 'Không rõ',
    type: o.type || 'OFF_SCREEN',
    lineOrDescription: o.lineOrDescription || '',
    note: o.note || '',
    status: 'pending',
    createdAt: Date.now(),
  }));

  return { project, offTracks };
}

interface ParsedScheduleAIResponse {
  days: Array<{
    dateLabel: string;
    dayTitle: string;
    totalCastCount: number;
    maxMicsNeeded: number;
    alertMessage: string;
    aiDailySummary: string;
    entries: Array<{
      sceneNumber: string;
      timeSlot: string;
      location: string;
      cast: string[];
      castCount: number;
      estimatedMics: number;
      notes: string;
    }>;
  }>;
}

function buildScriptContextForSchedule(scenes: Scene[]): string {
  if (!scenes.length) return 'Chưa có dữ liệu kịch bản.';
  return scenes
    .map(
      (s) =>
        `PĐ ${s.sceneNumber} (${s.locationType} - ${s.timeOfDay}): ${s.summary} | Nhân vật: ${s.characters.join(
          ', '
        )} | Mic ước tính: ${s.estimatedMics} | Lưu ý: ${s.soundWarnings.join('; ')}`
    )
    .join('\n');
}

export async function analyzeScheduleImageWithGemini(
  apiKey: string,
  modelName: string,
  imageBase64: string,
  mimeType: string,
  project: ScriptProject | null,
  highMicThreshold: number
): Promise<ScheduleDay[]> {
  const scriptContext = project ? buildScriptContextForSchedule(project.scenes) : '';

  const prompt = `Bạn là trợ lý âm thanh tiền kỳ phim truyền hình. Hãy đọc ẢNH LỊCH QUAY HÀNG NGÀY (Call Sheet) đính kèm và đối chiếu với tóm tắt kịch bản (nếu có).

Hãy trích xuất chính xác:
- Ngày quay (dateLabel), tiêu đề ngày (dayTitle).
- Danh sách từng phân đoạn quay trong ngày theo đúng thứ tự trên ảnh lịch:
  - sceneNumber: Số phân đoạn (giữ đúng mã phân đoạn nếu có)
  - timeSlot: Khung giờ quay (nếu có)
  - location: Bối cảnh / địa điểm
  - cast: Danh sách diễn viên/nhân vật tham gia trong phân đoạn đó
  - castCount: Số lượng diễn viên
  - estimatedMics: Số mic cần dùng cho phân đoạn (ưu tiên đối chiếu kịch bản + số diễn viên trên lịch)
  - notes: Lưu ý âm thanh riêng cho phân đoạn (cảnh mưa, nước tạt, không áo, nhiều mic, đoạn off...)
- Tổng số diễn viên xuất hiện trong ngày (totalCastCount).
- Số mic tối đa cần chuẩn bị trong ngày (maxMicsNeeded).
- alertMessage: Cảnh báo nổi bật nếu ngày hôm đó có phân đoạn >= ${highMicThreshold} mic hoặc có cảnh mưa/nước nguy hiểm cho thiết bị.
- aiDailySummary: Tóm tắt ngắn gọn lịch quay hôm nay cho kỹ thuật viên âm thanh (2-4 câu).

KỊCH BẢN ĐỐI CHIẾU:
${scriptContext}

Trả về JSON theo schema:
{
  "days": [
    {
      "dateLabel": "21/12/2026",
      "dayTitle": "Ngày quay 01",
      "totalCastCount": 8,
      "maxMicsNeeded": 5,
      "alertMessage": "Cảnh báo: Phân đoạn cần nhiều mic hoặc có mưa/nước...",
      "aiDailySummary": "Tóm tắt ngày quay...",
      "entries": [ ... ]
    }
  ]
}`;

  const rawJson = await callGemini(
    apiKey,
    modelName,
    [{ text: prompt }, { inlineData: { mimeType, data: imageBase64 } }],
    true
  );

  const parsed = JSON.parse(rawJson) as ParsedScheduleAIResponse;
  return mapScheduleDays(parsed, project?.id || 'general', 'image', highMicThreshold);
}

export async function analyzeExcelScheduleWithGemini(
  apiKey: string,
  modelName: string,
  excelText: string,
  project: ScriptProject | null,
  highMicThreshold: number
): Promise<ScheduleDay[]> {
  const scriptContext = project ? buildScriptContextForSchedule(project.scenes) : '';

  const prompt = `Bạn là trợ lý âm thanh tiền kỳ phim truyền hình. Hãy đọc file LỊCH QUAY DÀI NGÀY (từ Excel) dưới đây, tách thành từng ngày quay riêng biệt và đối chiếu với kịch bản (nếu có).

Với MỖI NGÀY QUAY, hãy trích xuất:
- dateLabel, dayTitle
- totalCastCount (tổng số diễn viên trong ngày)
- maxMicsNeeded (số mic tối đa cần chuẩn bị cho phân đoạn đông nhất trong ngày)
- alertMessage (cảnh báo nếu ngày đó đông diễn viên, cần >= ${highMicThreshold} mic, hoặc có cảnh mưa/nước/không mặc áo)
- aiDailySummary (tóm tắt các phân đoạn quay trong ngày + lưu ý âm thanh chính)
- entries: từng phân đoạn (sceneNumber, timeSlot, location, cast, castCount, estimatedMics, notes)

KỊCH BẢN ĐỐI CHIẾU:
${scriptContext}

DỮ LIỆU EXCEL LỊCH QUAY:
"""
${excelText.slice(0, 200000)}
"""

Trả về JSON theo schema:
{
  "days": [
    {
      "dateLabel": "...",
      "dayTitle": "...",
      "totalCastCount": 0,
      "maxMicsNeeded": 0,
      "alertMessage": "...",
      "aiDailySummary": "...",
      "entries": []
    }
  ]
}`;

  const rawJson = await callGemini(apiKey, modelName, [{ text: prompt }], true);
  const parsed = JSON.parse(rawJson) as ParsedScheduleAIResponse;
  return mapScheduleDays(parsed, project?.id || 'general', 'excel', highMicThreshold);
}

function mapScheduleDays(
  parsed: ParsedScheduleAIResponse,
  projectId: string,
  sourceType: 'image' | 'excel',
  highMicThreshold: number
): ScheduleDay[] {
  return (parsed.days || []).map((d, idx) => {
    const entries = (d.entries || []).map((e) => {
      const cast = Array.isArray(e.cast) ? e.cast : [];
      const castCount = Number(e.castCount) || cast.length;
      const estimatedMics = Number(e.estimatedMics) || Math.max(1, castCount);
      return {
        sceneNumber: String(e.sceneNumber || '?'),
        timeSlot: e.timeSlot || '',
        location: e.location || '',
        cast,
        castCount,
        estimatedMics,
        notes: e.notes || '',
      };
    });

    const computedMaxMics = entries.reduce((max, e) => Math.max(max, e.estimatedMics), 0);
    const maxMicsNeeded = Math.max(Number(d.maxMicsNeeded) || 0, computedMaxMics);

    return {
      id: `sched_${Date.now()}_${idx}`,
      projectId,
      dateLabel: d.dateLabel || `Ngày ${idx + 1}`,
      dayTitle: d.dayTitle || `Lịch quay ${idx + 1}`,
      totalCastCount: Number(d.totalCastCount) || 0,
      maxMicsNeeded,
      highMicAlert: maxMicsNeeded >= highMicThreshold,
      alertMessage: d.alertMessage || '',
      aiDailySummary: d.aiDailySummary || '',
      entries,
      sourceType,
      createdAt: Date.now(),
    };
  });
}
