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
      attempt < 4 &&
      (res.status === 503 || res.status === 429 || /high demand|overloaded|try again later/i.test(errMsg))
    ) {
      await sleep(8000 * (attempt + 1));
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

// Cắt kịch bản thành từng cụm nhỏ theo thẻ [PĐ X] (mặc định 4 phân đoạn/lượt để có đủ ngữ cảnh)
function splitScriptIntoSceneChunks(scriptText: string, scenesPerChunk = 4): string
