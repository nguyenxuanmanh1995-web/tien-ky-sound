import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

/**
 * Extracts readable text from .docx, .doc (best-effort binary extraction), or .txt files
 * and automatically tags scene headings with deterministic [PĐ X] numbers.
 */
export async function extractScriptText(file: File): Promise<{ text: string; warning?: string }> {
  const name = file.name.toLowerCase();

  if (name.endsWith('.txt') || name.endsWith('.md')) {
    const text = await file.text();
    return { text: autoNumberScenes(normalizeWhitespace(text)) };
  }

  if (name.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const text = await extractDocxUsingFormatting(arrayBuffer);
    return { text: normalizeWhitespace(text) };
  }

  if (name.endsWith('.doc')) {
    const arrayBuffer = await file.arrayBuffer();
    // Check if it's actually a .docx zip renamed to .doc
    const header = new Uint8Array(arrayBuffer.slice(0, 4));
    if (header[0] === 0x50 && header[1] === 0x4b) {
      const text = await extractDocxUsingFormatting(arrayBuffer);
      return { text: normalizeWhitespace(text) };
    }

    const extracted = extractTextFromLegacyDoc(arrayBuffer);
    if (extracted.length < 80) {
      throw new Error(
        'Không đọc được nội dung file .doc cũ này (mã hóa nhị phân phức tạp). Vui lòng mở bằng Word/Google Docs và lưu lại thành .docx rồi tải lên nhé.'
      );
    }
    return {
      text: autoNumberScenes(extracted),
      warning:
        'File .doc định dạng cũ đã được trích xuất văn bản. Nếu thấy thiếu chữ, bạn nên lưu sang .docx để đạt độ chính xác 100%.',
    };
  }

  throw new Error('Định dạng kịch bản chưa hỗ trợ. Vui lòng chọn file .doc, .docx hoặc .txt.');
}

/**
 * Uses mammoth.convertToHtml to inspect formatting (<u> underline, <strong>/<b> bold,
 * <h1>-<h4> headings, <li> auto-numbered lists, uppercase) so real scene headings are reliably
 * distinguished from normal action/description lines — without trusting Word's broken <ol> restart numbering.
 */
async function extractDocxUsingFormatting(arrayBuffer: ArrayBuffer): Promise<string> {
  // Keep underline tags visible in HTML output
  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      styleMap: [
        'u => u',
        'b => strong',
      ],
    }
  );
  const html = result.value;

  if (typeof DOMParser === 'undefined') {
    const fallback = await mammoth.extractRawText({ arrayBuffer });
    return autoNumberScenes(normalizeWhitespace(fallback.value));
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines: string[] = [];
  let sceneCounter = 0;

  const hasBracketTagRegex = /^\[\s*p[dđ]\s*[^\]]+\]/i;
  const alreadyNumberedRegex =
    /^((?:p[dđ]|ph[aâ]n\s*đo[aạ]n|c[aả]nh|t[aậ]p\s*\d+\s*p[dđ])\s*[:\-]?\s*(\d+(?:\.\w+|\w)?)|(\d{1,3}(?:\.\d+)?[a-z]?)\s*[\.\-\:\/])/i;
  const subSceneLetterRegex = /^[a-z]\.\s+/i;
  const intExtRegex = /\b(n[oộ]i|ngo[aạ]i)\b/i;
  const timeOfDayRegex =
    /\b(ng[aà]y|đ[eê]m|s[aá]ng|chi[eề]u|t[oố]i|r[aạ]ng\s*s[aá]ng|ng[aà]y\s*m[oớ]i|s[aá]ng\s*s[oớ]m)\b/i;
  const specialSceneRegex =
    /^\s*(?:\d{1,3}[a-z]?\s*[\.\-\:\/]\s*)?\((?:h[oồ]i\s*t[uư][oở]ng|clip[\s\-]?\d*|clip\s*ph[aá]t\s*l[aạ]i|đ[iị][eệ]n\s*tho[aạ]i\s*2\s*chi[eề]u)\)/i;
  const ignoreLineRegex =
    /^(h[eế]t\s*t[aậ]p|h[eế]t\s*phim|t[aậ]p\s*\d+|cutto|cut\s*to|ghi\s*ch[uú]|ch[eè]n\s*h[oồ]i\s*t[uư][oở]ng|h[eế]t\s*ch[eè]n|flashback|h[eế]t\s*flashback|c[aả]nh\s*d[uự]ng|c[uụ]m\s*c[aả]nh|n[oố]i\s*l[aạ]i\s*hi[eệ]n\s*t[aạ]i|h[oồ]i\s*[uứ]c)/i;

  const isMostlyUppercase = (text: string): boolean => {
    const letters = text.replace(/[^a-zA-ZÀ-ỹ]/g, '');
    if (letters.length < 4) return false;
    const upper = letters.replace(
      /[^A-ZÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/g,
      ''
    );
    return upper.length / letters.length >= 0.65;
  };

  const evaluateBlock = (el: HTMLElement) => {
    const rawText = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!rawText) return;

    if (
      rawText.length > 140 ||
      hasBracketTagRegex.test(rawText) ||
      ignoreLineRegex.test(rawText) ||
      subSceneLetterRegex.test(rawText) ||
      /[\?\!]$/.test(rawText)
    ) {
      lines.push(rawText);
      return;
    }

    // Chặn các câu mô tả hành động hay bị nhầm thành phân đoạn mới
    if (/^(cận\s*cảnh|cảnh\s*tiếp|một\s*chút|trong\s*phòng)/i.test(rawText)) {
      lines.push(rawText);
      return;
    }

    const tag = el.tagName;
    const isHeadingTag = /^H[1-6]$/.test(tag);
    const isListItem = tag === 'LI';
    const hasUnderline = el.querySelector('u') !== null;
    const hasBold = el.querySelector('strong, b') !== null;
    const hasUpper = isMostlyUppercase(rawText);

    const isIntExtHeading =
      intExtRegex.test(rawText) && (timeOfDayRegex.test(rawText) || /[\-\–\/]/.test(rawText));
    const isSpecialHeading = specialSceneRegex.test(rawText);
    const isNumberedWithTime =
      /^\d{1,3}(?:\.\d+)?[a-z]?\s*[\.\-\:\/]/i.test(rawText) && timeOfDayRegex.test(rawText);

    // Chấp nhận Heading, danh sách đánh số (<li>), gạch chân, in đậm hoặc viết hoa
    const hasSceneFormatting = isHeadingTag || isListItem || hasUnderline || hasBold || hasUpper;

    if ((isIntExtHeading || isSpecialHeading || isNumberedWithTime) && hasSceneFormatting) {
      // Only trust explicit script numbers like "1.1.", "12.", "PĐ 4" if NOT coming from Word <ol><li>
      const fromWordAutoList = tag === 'LI';
      const numMatch = !fromWordAutoList ? rawText.match(alreadyNumberedRegex) : null;
      if (numMatch) {
        const existingNum = numMatch[2] || numMatch[3];
        if (existingNum) {
          const parsedInt = parseInt(existingNum, 10);
          if (!Number.isNaN(parsedInt)) {
            sceneCounter = parsedInt;
          }
          lines.push(`[PĐ ${existingNum}] ${rawText}`);
          return;
        }
      }
      sceneCounter += 1;
      lines.push(`[PĐ ${sceneCounter}] ${rawText}`);
      return;
    }

    lines.push(rawText);
  };

  const walk = (node: Node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;

    if (tag === 'OL' || tag === 'UL') {
      el.childNodes.forEach((child) => {
        if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName === 'LI') {
          const li = child as HTMLElement;
          // Evaluate direct text of <li>, excluding nested sub-lists
          const clone = li.cloneNode(true) as HTMLElement;
          clone.querySelectorAll('ol, ul').forEach((n) => n.remove());
          evaluateBlock(clone);
          // Process nested lists separately
          li.childNodes.forEach((nested) => {
            if (nested.nodeType === Node.ELEMENT_NODE) {
              const nTag = (nested as HTMLElement).tagName;
              if (nTag === 'OL' || nTag === 'UL') {
                walk(nested);
              }
            }
          });
        }
      });
      return;
    }

    evaluateBlock(el);
  };

  doc.body.childNodes.forEach((node) => walk(node));
  return lines.join('\n');
}

/**
 * Automatically prepends [PĐ 1], [PĐ 2]... to scene heading lines (used for plain .txt / legacy .doc).
 */
function autoNumberScenes(text: string): string {
  const lines = text.split('\n');
  let sceneCounter = 0;

  const hasBracketTagRegex = /^\[\s*p[dđ]\s*[^\]]+\]/i;
  const alreadyNumberedRegex =
    /^((?:p[dđ]|ph[aâ]n\s*đo[aạ]n|c[aả]nh|t[aậ]p\s*\d+\s*p[dđ])\s*[:\-]?\s*(\d+(?:\.\w+|\w)?)|(\d{1,3}(?:\.\d+)?[a-z]?)\s*[\.\-\:\/])/i;
  const subSceneLetterRegex = /^[a-z]\.\s+/i;
  const intExtRegex = /\b(n[oộ]i|ngo[aạ]i)\b/i;
  const timeOfDayRegex =
    /\b(ng[aà]y|đ[eê]m|s[aá]ng|chi[eề]u|t[oố]i|r[aạ]ng\s*s[aá]ng|ng[aà]y\s*m[oớ]i|s[aá]ng\s*s[oớ]m)\b/i;
  const specialSceneRegex =
    /^\s*(?:\d{1,3}[a-z]?\s*[\.\-\:\/]\s*)?\((?:h[oồ]i\s*t[uư][oở]ng|clip[\s\-]?\d*|clip\s*ph[aá]t\s*l[aạ]i|đ[iị][eệ]n\s*tho[aạ]i\s*2\s*chi[eề]u)\)/i;
  const ignoreLineRegex =
    /^(h[eế]t\s*t[aậ]p|h[eế]t\s*phim|t[aậ]p\s*\d+|cutto|cut\s*to|ghi\s*ch[uú]|ch[eè]n\s*h[oồ]i\s*t[uư][oở]ng|h[eế]t\s*ch[eè]n|flashback|h[eế]t\s*flashback|c[aả]nh\s*d[uự]ng|c[uụ]m\s*c[aả]nh|n[oố]i\s*l[aạ]i\s*hi[eệ]n\s*t[aạ]i|h[oồ]i\s*[uứ]c)/i;

  const result = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.length > 140) return line;
    if (hasBracketTagRegex.test(trimmed)) return line;
    if (ignoreLineRegex.test(trimmed)) return line;
    if (subSceneLetterRegex.test(trimmed)) return line;
    if (/[\?\!]$/.test(trimmed)) return line;

    const isIntExtHeading =
      intExtRegex.test(trimmed) && (timeOfDayRegex.test(trimmed) || /[\-\–\/]/.test(trimmed));
    const isSpecialHeading = specialSceneRegex.test(trimmed);
    const isNumberedWithTime =
      /^\d{1,3}(?:\.\d+)?[a-z]?\s*[\.\-\:\/]/i.test(trimmed) && timeOfDayRegex.test(trimmed);

    if (isIntExtHeading || isSpecialHeading || isNumberedWithTime) {
      const numMatch = trimmed.match(alreadyNumberedRegex);
      if (numMatch) {
        const existingNum = numMatch[2] || numMatch[3];
        if (existingNum) {
          const parsedInt = parseInt(existingNum, 10);
          if (!Number.isNaN(parsedInt)) {
            sceneCounter = parsedInt;
          }
          return `[PĐ ${existingNum}] ${trimmed}`;
        }
        return line;
      }
      sceneCounter += 1;
      return `[PĐ ${sceneCounter}] ${trimmed}`;
    }

    return line;
  });

  return result.join('\n');
}

function extractTextFromLegacyDoc(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];

  let currentRun = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if (isValidTextCharCode(code)) {
      currentRun += code === 0x000d ? '\n' : String.fromCharCode(code);
    } else {
      if (currentRun.trim().length >= 12) {
        chunks.push(currentRun);
      }
      currentRun = '';
    }
  }
  if (currentRun.trim().length >= 12) {
    chunks.push(currentRun);
  }

  const filtered = chunks.filter((chunk) => {
    const trimmed = chunk.trim();
    if (trimmed.length < 10) return false;
    if (
      /^(Times New Roman|Calibri|Arial|Tahoma|Cambria|Normal|Heading|Microsoft|Root Entry|WordDocument)/i.test(
        trimmed
      )
    ) {
      return false;
    }
    return /\s/.test(trimmed);
  });

  if (filtered.length > 0) {
    return normalizeWhitespace(filtered.join('\n'));
  }

  let asciiRun = '';
  const asciiChunks: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 10 || b === 13 || b === 9) {
      asciiRun += b === 13 ? '\n' : String.fromCharCode(b);
    } else {
      if (asciiRun.trim().length >= 20) {
        asciiChunks.push(asciiRun);
      }
      asciiRun = '';
    }
  }
  return normalizeWhitespace(asciiChunks.join('\n'));
}

function isValidTextCharCode(code: number): boolean {
  if (code === 0x000a || code === 0x000d || code === 0x0009) return true;
  if (code >= 0x0020 && code <= 0x007e) return true;
  if (code >= 0x00c0 && code <= 0x024f) return true;
  if (code >= 0x1e00 && code <= 0x1eff) return true;
  if (code >= 0x2010 && code <= 0x2027) return true;
  return false;
}

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractExcelScheduleText(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });
  const sections: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
    if (csv.trim()) {
      sections.push(`=== SHEET: ${sheetName} ===\n${csv}`);
    }
  }

  const combined = sections.join('\n\n');
  if (!combined.trim()) {
    throw new Error('File Excel không có dữ liệu.');
  }
  return combined;
}

export function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const [header, base64] = dataUrl.split(',');
      const mimeMatch = header.match(/data:(.*?);/);
      resolve({
        base64,
        mimeType: mimeMatch ? mimeMatch[1] : file.type || 'image/jpeg',
      });
    };
    reader.onerror = () => reject(new Error('Không thể đọc file ảnh.'));
    reader.readAsDataURL(file);
  });
}
