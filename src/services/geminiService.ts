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
  const bracketMatch = text.match(/\[\s*p[dđ]\s*(\d+(?:\.\w+\vert{}\w)?)\s*\]/i);
  if (bracketMatch) return bracketMatch[1];

  const tapPdMatch = text.match(/t[aậ]p\s*\d+\s*p[dđ]\s*(\d+(?:\.\w+|\w)?)/i);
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
      ? { responseMimeType: 'application/json', temperature: 0 }
      : { temperature: 0 },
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
      await sleep(4500 * (attempt + 1));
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

interface ParsedScriptOnlyAIResponse {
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
}

interface ParsedOffTracksAIResponse {
  offTracks: Array<{
    sceneNumber: string;
    character: string;
    type: OffTrackType;
    lineOrDescription: string;
    note: string;
  }>;
}

// Cắt kịch bản thành từng cụm nhỏ theo thẻ [PĐ X] (mặc định 2 phân đoạn/lượt để rà thật kỹ)
function splitScriptIntoSceneChunks(scriptText: string, scenesPerChunk = 2): string[] {
  const parts = scriptText.split(/(?=\[\s*P[DĐ]\s*\d+)/i).filter((p) => p.trim().length > 0);
  if (parts.length <= 1) {
    // Dự phòng nếu file không có thẻ [PĐ X] rõ ràng
    const chunks: string[] = [];
    for (let i = 0; i < scriptText.length; i += 5000) {
      chunks.push(scriptText.slice(i, i + 5000));
    }
    return chunks;
  }

  const chunks: string[] = [];
  for (let i = 0; i < parts.length; i += scenesPerChunk) {
    chunks.push(parts.slice(i, i + scenesPerChunk).join('\n\n'));
  }
  return chunks;
}

// LƯỢT 2 CHUYÊN BIỆT: Quét chậm rãi từng cụm 2 phân đoạn để không sót & không lệch
async function extractOffTracksWithGemini(
  apiKey: string,
  modelName: string,
  truncatedText: string,
  fileName: string,
  projectId: string
): Promise<OffTrackItem[]> {
  const chunks = splitScriptIntoSceneChunks(truncatedText, 2);
  const allOffTracks: OffTrackItem[] = [];

  for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
    const chunkText = chunks[cIdx];

    const offPrompt = `Bạn là Đạo diễn Âm thanh Tiền kỳ (Production Sound Mixer) chuyên nghiệp.
Đây là CỤM PHÂN ĐOẠN ${cIdx + 1}/${chunks.length} trích từ kịch bản "${fileName}".
Hãy đọc THẬT KỸ từng dòng, từng dấu ngoặc đơn, từng đoạn miêu tả hành động và màn hình trong cụm này để trích xuất ĐẦY ĐỦ và CHÍNH XÁC các đoạn OFF cần thu/lưu ý.

BỘ QUY TẮC LỌC ĐOẠN OFF CHUẨN HIỆN TRƯỜNG — BẮT BUỘC TUÂN THỦ:
A. BẮT BUỘC NOTE OFF (nếu có bất kỳ mục nào sau đây đều PHẢI lấy đủ, không bỏ sót):
- "READING_TEXT": Chữ viết tay, nhật ký, thư, note, lời đề tặng sách của nhân vật hiển thị trên hình (kể cả khi kịch bản không ghi chữ "OFF" hay "đọc").
- "READING_TEXT": Tin nhắn qua lại giữa các nhân vật (SMS/chat/inbox) và TẤT CẢ các bình luận (comment) cận cảnh trên màn hình điện thoại/iPad cần lồng tiếng VO.
- "PHONE_CALL": Chỉ note OFF cho cuộc gọi điện thoại 1 CHIỀU (chỉ quay 1 bối cảnh và có ghi thoại/nội dung đầu dây bên kia cần thu).
- "OFF_SCREEN": Các câu thoại OFF thực sự mà diễn viên KHÔNG xuất hiện mặt trong toàn bộ phân đoạn đó và không lấy source từ phân đoạn quay khác.
- "MONOLOGUE_VO": Độc thoại nội tâm / suy nghĩ / voice-over cần thu off.

B. NOTE NGƯỢC VỀ PHÂN ĐOẠN GỐC (KHÔNG tách OFF ở phân đoạn phát lại):
- Nếu một phân đoạn phát lại tiếng qua loa máy tính/điện thoại/intro lấy source từ một phân đoạn quay trước/sau (VD: PĐ 4 phát tiếng loa podcast lấy từ PĐ 3; PĐ 13 phát câu OFF intro lấy từ PĐ 14), hãy đặt sceneNumber là PHÂN ĐOẠN GỐC (PĐ 3 / PĐ 14) và ghi rõ trong "note": "Lưu ý quay sạch đoạn thoại dùng cho PĐ [X] để hậu kỳ lấy source chỉnh EQ/cắt ghép."

C. TUYỆT ĐỐI KHÔNG NOTE OFF (BỘ LỌC LOẠI TRỪ BẮT BUỘC):
- Cảnh Hồi tưởng / Flashback có quay hình trực tiếp.
- Clip có quay hình trực tiếp (VD: clip-1).
- Điện thoại 2 chiều có ghi rõ cả 2 bối cảnh (VD: "Nghĩa trang // Phòng Cẩm Linh").
- Cuộc gọi điện thoại KHÔNG ghi thoại của đầu dây bên kia (VD: chỉ ghi "Bên kia nói gì đó...").
- CỰC KỲ QUAN TRỌNG — DIỄN VIÊN CÓ MẶT TRONG CẢNH: Trước khi xuất bất kỳ câu "OFF_SCREEN" nào, hãy kiểm tra lại toàn bộ phân đoạn [PĐ X]. Nếu ngay sau hoặc trong cùng phân đoạn đó, nhân vật ấy CÓ bước vào hình / mở cửa bước vào / xuất hiện trực tiếp trong cảnh (dù lúc đầu nói vọng từ ngoài cửa vào, hay ngoài phòng nói vào) -> TUYỆT ĐỐI BỎ QUA, KHÔNG ĐƯỢC đưa vào offTracks vì diễn viên sẽ tự thoại lúc quay trực tiếp tại hiện trường.

YÊU CẦU GOM NHÓM & CHÉP NGUYÊN VĂN:
- CHỈ gom chung các dòng CÙNG MỘT NHÓM (ví dụ: nhiều bình luận liền nhau, hoặc chuỗi tin nhắn qua lại) trong cùng 1 phân đoạn [PĐ X] thành 1 item. Nếu trong cùng 1 phân đoạn có cả bình luận/tin nhắn LẪN một đoạn độc thoại/thoại OFF/chữ viết tay khác thì PHẢI tách thành các item riêng biệt, TUYỆT ĐỐI không được vì gom nhóm mà làm mất hoặc nuốt mất đoạn OFF còn lại.
- Trong "lineOrDescription": PHẢI chép NGUYÊN VĂN đầy đủ từng chữ, từng dòng bình luận/tin nhắn/chữ viết tay/thoại trong cảnh. TUYỆT ĐỐI KHÔNG tóm tắt, KHÔNG viết lại hay lược bỏ bất kỳ dòng nào.
- Trong "sceneNumber": CHỈ lấy đúng con số trong thẻ [PĐ X] có sẵn ở đầu dòng bối cảnh.
- Nếu cụm phân đoạn này KHÔNG có đoạn OFF nào hợp lệ, trả về "offTracks": [].

Trả về JSON theo schema:
{
  "offTracks": [
    {
      "sceneNumber": "3",
      "character": "Tên nhân vật",
      "type": "READING_TEXT",
      "lineOrDescription": "Chép NGUYÊN VĂN đầy đủ từng chữ, từng dòng bình luận/tin nhắn/chữ viết tay/thoại trong cảnh.",
      "note": "Ghi chú cụ thể cho tổ âm thanh"
    }
  ]
}

NỘI DUNG CỤM PHÂN ĐOẠN:
"""
${chunkText}
"""`;

    const rawOffJson = await callGemini(apiKey, modelName, [{ text: offPrompt }], true);
    const parsedOff = JSON.parse(rawOffJson) as ParsedOffTracksAIResponse;

    const mapped = (parsedOff.offTracks || []).map((o, idx) => ({
      id: `${projectId}_off_${cIdx}_${idx}_${Date.now()}`,
      projectId,
      sceneNumber: cleanSceneNumber(o.sceneNumber, '?'),
      character: o.character || 'Không rõ',
      type: o.type || 'OFF_SCREEN',
      lineOrDescription: o.lineOrDescription || '',
      note: o.note || '',
      status: 'pending' as const,
      createdAt: Date.now(),
    }));

    allOffTracks.push(...mapped);

    // Nghỉ 4.5 giây giữa các cụm để API ổn định và không bị giới hạn tốc độ
    if (cIdx < chunks.length - 1) {
      await sleep(4500);
    }
  }

  return allOffTracks;
}

export async function analyzeScriptWithGemini(
  apiKey: string,
  modelName: string,
  scriptText: string,
  fileName: string,
  highMicThreshold: number
): Promise<{ project: ScriptProject; offTracks: OffTrackItem[] }> {
  const truncatedText = scriptText.slice(0, 350000);

  // LƯỢT 1: Chỉ tách cấu trúc phim & từng phân đoạn (scenes)
  const scriptPrompt = `Bạn là một Đạo diễn Âm thanh Tiền kỳ (Production Sound Mixer) chuyên nghiệp cho phim truyền hình Việt Nam.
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

Trả về JSON theo schema:
{
  "title": "Tên phim",
  "episodeName": "Tập số mấy hoặc tên file",
  "summary": "Tóm tắt nội dung kịch bản",
  "overallSoundNotes": ["Lưu ý 1", "Lưu ý 2"],
  "scenes": [ ... ]
}

NỘI DUNG KỊCH BẢN (${fileName}):
"""
${truncatedText}
"""`;

  const rawJson = await callGemini(apiKey, modelName, [{
