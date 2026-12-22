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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanSceneNumber(raw: unknown, fallback: string): string {
  const text = String(raw ?? '').trim();
  if (!text) return fallback;

  // Bóc số từ dạng "[PĐ 4]", "PĐ 4.a", "tập1pd4"
  const bracketMatch = text.match(/\[\s*p[dđ]\s*(\d+(?:\.\w+|\w)?)\s*\]/i);
  if (bracketMatch) return bracketMatch[1];

  const tapPdMatch = text.match(/t[aậ]p\s*\d+\s*p[dđ]\s*\d+(?:\.\w+|\w)?/i);
  if (tapPdMatch) return tapPdMatch[0].replace(/\s+/g, '');

  const pdMatch = text.match(/^(?:p[dđ]|ph[aâ]n\s*đo[aạ]n|c[aả]nh)\s*[:\-]?\s*(\d+(?:\.\w+|\w)?)\b/i);
  if (pdMatch) return pdMatch[1];

  const leadingNum = text.match(/^(\d+(?:\.\w+|\w)?)\b/);
  if (leadingNum && text.length > 10) return leadingNum[1];

  if (text.length > 20 || /\b(n[oộ]i|ngo[aạ]i|ng[aà]y|đ[eê]m|s[aá]ng|chi[eề]u)\b/i.test(text)) {
    return fallback;
  }

  return text;
}

async function callGemini(
  apiKey: string,
  modelName: string,
  parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>,
  expectJson = true,
  attempt = 0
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
      ? { responseMimeType: 'application/json', temperature: 0.1 }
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
      return callGemini(cleanKey, FALLBACK_MODEL, parts, expectJson, 0);
    }

    if (
      attempt < 2 &&
      (res.status === 503 || res.status === 429 || /high demand|overloaded|try again later/i.test(errMsg))
    ) {
      await sleep(2000 * (attempt + 1));
      return callGemini(cleanKey, targetModel, parts, expectJson, attempt + 1);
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
Hãy đọc toàn bộ kịch bản dưới đây (các dòng bối cảnh đã được gắn sẵn mã [PĐ X]) và trả về JSON chính xác:

1. Tóm tắt kịch bản tổng quan và các lưu ý âm thanh chung cho cả tập/phim.
2. Tách chi tiết TỪNG PHÂN ĐOẠN (Scene):
  - sceneNumber: CHỈ lấy đúng con số trong thẻ [PĐ X] có sẵn ở đầu dòng bối cảnh (VD: thấy "[PĐ 4]" thì ghi "4", thấy "tập4pd5.a" thì giữ nguyên "tập4pd5.a"). TUYỆT ĐỐI KHÔNG tự đếm lại, KHÔNG ghi địa điểm, NỘI/NGOẠI, NGÀY/ĐÊM vào sceneNumber.
  - heading: Tiêu đề cảnh / bối cảnh đầy đủ (bỏ phần "[PĐ X]" ở đầu).
  - locationType: "NỘI", "NGOẠI", hoặc "NỘI/NGOẠI".
  - timeOfDay: "NGÀY", "ĐÊM", "CHIỀU"...
  - summary: Tóm tắt ngắn gọn nội dung cảnh (1-2 câu).
  - characters: Danh sách tên các nhân vật CÓ THOẠI trong cảnh.
  - estimatedMics: Số lượng mic tối thiểu cần dùng (đếm đúng số nhân vật có thoại trong cảnh, tối thiểu 1 nếu có thoại).
  - micNotes: Gợi ý bố trí mic (VD: "Cần 6 mic cài + 1 boom", "Vượt ngưỡng ${highMicThreshold} mic của đoàn!").
  - soundWarnings: Mảng các cảnh báo âm thanh tiền kỳ cụ thể:
    - Nếu là cảnh MƯA nhưng KHÔNG có thoại trực tiếp: ghi rõ "Cảnh MƯA đơn thuần (không có thoại trực tiếp — lưu ý bọc chống nước cho boom/thiết bị nếu thu tiếng môi trường)."
    - Nếu là cảnh MƯA và diễn viên CÓ thoại trực tiếp: ghi rõ "Cảnh MƯA có thoại trực tiếp (nguy cơ ướt mic cài / tiếng mưa át thoại)."
    - Cảnh diễn viên KHÔNG MẶC ÁO / trang phục hở không có điểm cài mic.
    - Cảnh ĐỔ NƯỚC / TẠT NƯỚC / TÉ NƯỚC vào người diễn viên (nguy cơ hỏng bộ phát).
    - Cảnh ngoại ồn ào, đông quần chúng, nhạc nền lớn (như karaoke), hành động va chạm mạnh (tát, đập vỡ chai bia -> lưu ý limiter chống clipping).

3. BỘ QUY TẮC LỌC ĐOẠN OFF (offTracks) CHUẨN HIỆN TRƯỜNG — BẮT BUỘC TUÂN THỦ:
Hãy rà soát LẦN LƯỢT từng phân đoạn từ PĐ 1 đến hết tập, KHÔNG ĐƯỢC bỏ sót bất kỳ chữ viết tay, tin nhắn, bình luận, note, điện thoại 1 chiều có thoại nào. Đặc biệt TUYỆT ĐỐI KHÔNG note OFF nếu nhân vật nói ngoài hình rồi bước vào khung hình ngay trong cảnh đó.
  A. BẮT BUỘC NOTE OFF:
    - "READING_TEXT": Chữ viết tay, nhật ký, thư, note, lời đề tặng sách của nhân vật hiển thị trên hình (kể cả khi kịch bản không ghi chữ "OFF" hay "đọc").
    - "READING_TEXT": Tin nhắn qua lại giữa các nhân vật (SMS/chat/inbox) và các bình luận (comment) cận cảnh trên màn hình điện thoại/iPad cần lồng tiếng VO.
    - "PHONE_CALL": Chỉ note OFF cho cuộc gọi điện thoại 1 CHIỀU (chỉ quay 1 bối cảnh và có ghi thoại/nội dung đầu dây bên kia cần thu).
    - "OFF_SCREEN": Các câu thoại OFF thực sự không xuất hiện mặt diễn viên trong cảnh và không lấy từ phân đoạn quay khác.
    - "MONOLOGUE_VO": Độc thoại nội tâm / suy nghĩ / voice-over cần thu off.
  B. NOTE NGƯỢC VỀ PHÂN ĐOẠN GỐC (KHÔNG tách OFF ở phân đoạn phát lại):
    - Nếu một phân đoạn phát lại tiếng qua loa máy tính/điện thoại/intro lấy source từ một phân đoạn quay trước/sau (VD: PĐ 4 phát tiếng loa podcast lấy từ PĐ 3; PĐ 13 phát câu OFF intro lấy từ PĐ 14), hãy đặt sceneNumber là PHÂN ĐOẠN GỐC (PĐ 3 / PĐ 14) và ghi rõ trong "note": "Lưu ý quay sạch đoạn thoại dùng cho PĐ [X] để hậu kỳ lấy source chỉnh EQ/cắt ghép."
  C. TUYỆT ĐỐI KHÔNG NOTE OFF (BỎ QUA):
    - Cảnh Hồi tưởng / Flashback có quay hình trực tiếp.
    - Clip có quay hình trực tiếp (VD: clip-1).
    - Điện thoại 2 chiều có ghi rõ cả 2 bối cảnh (VD: "Nghĩa trang // Phòng Cẩm Linh").
    - Cuộc gọi điện thoại KHÔNG ghi thoại của đầu dây bên kia (VD: chỉ ghi "Bên kia nói gì đó...").
    - Thoại ngoài hình nhưng diễn viên CÓ xuất hiện bước vào hình ngay trong cảnh đó (vì khi quay diễn viên sẽ tự thoại lúc ngoài hình).

Trả về JSON theo schema:
{
  "title": "Tên phim",
  "episodeName": "Tập số mấy hoặc tên file",
  "summary": "Tóm tắt nội dung kịch bản",
  "overallSoundNotes": ["Lưu ý 1", "Lưu ý 2"],
  "scenes": [ ... ],
  "offTracks": [
    {
      "sceneNumber": "2",
      "character": "Tên nhân vật",
      "type": "READING_TEXT",
      "lineOrDescription": "Chép NGUYÊN VĂN đầy đủ từng chữ, từng dòng bình luận/tin nhắn/chữ viết tay/thoại trong cảnh. TUYỆT ĐỐI KHÔNG tóm tắt, KHÔNG viết lại hay lược bỏ bất kỳ dòng nào.",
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
    const cleanNum = cleanSceneNumber(s.sceneNumber, String(idx + 1));
    return {
      id: `${projectId}_sc_${idx}`,
      sceneNumber: cleanNum,
      heading: (s.heading || `Phân đoạn ${cleanNum}`).replace(/^\[\s*PĐ\s*\w+\s*\]\s*/i, ''),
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
    sceneNumber: cleanSceneNumber(o.sceneNumber, '?'),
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
  - sceneNumber: CHỈ ghi số phân đoạn (VD: "1", "4.a", "tập4pd5.a"). TUYỆT ĐỐI KHÔNG ghi tên địa điểm/bối cảnh vào trường này.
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
- entries: từng phân đoạn (sceneNumber - CHỈ ghi số/mã phân đoạn, KHÔNG ghi địa điểm; timeSlot; location; cast; castCount; estimatedMics; notes)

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
    const entries = (d.entries || []).map((e, eIdx) => {
      const cast = Array.isArray(e.cast) ? e.cast : [];
      const castCount = Number(e.castCount) || cast.length;
      const estimatedMics = Number(e.estimatedMics) || Math.max(1, castCount);
      return {
        sceneNumber: cleanSceneNumber(e.sceneNumber, String(eIdx + 1)),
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
