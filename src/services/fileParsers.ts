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
    const text = await extractDocxPreservingNumbers(arrayBuffer);
    return { text: autoNumberScenes(normalizeWhitespace(text)) };
  }

  if (name.endsWith('.doc')) {
    const arrayBuffer = await file.arrayBuffer();
    // Check if it's actually a .docx zip renamed to .doc
    const header = new Uint8Array(arrayBuffer.slice(0, 4));
    if (header[0] === 0x50 && header[1] === 0x4b) {
      const text = await extractDocxPreservingNumbers(arrayBuffer);
      return { text: autoNumberScenes(normalizeWhitespace(text)) };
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
 * Uses mammoth.convertToHtml instead of extractRawText so Word auto-numbered
 * headings/lists (<ol><li>) preserve their exact scene numbers (1., 2., 3., ...).
 */
async function extractDocxPreservingNumbers(arrayBuffer: ArrayBuffer): Promise<string> {
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const html = result.value;

  if (typeof DOMParser === 'undefined') {
    const fallback = await mammoth.extractRawText({ arrayBuffer });
    return fallback.value;
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines: string[] = [];

  const processNode = (node: Node, listPrefix?: string) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.textContent || '').trim();
      if (t) lines.push(listPrefix ? `${listPrefix} ${t}` : t);
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;

    if (tag === 'OL') {
      let idx = 1;
      el.childNodes.forEach((child) => {
        if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName === 'LI') {
          const liEl = child as HTMLElement;
          const ownText = getDirectTextExcludingNestedLists(liEl);
          if (ownText) {
            lines.push(`${idx}. ${ownText}`);
          }
          // Process nested lists (e.g. a., b., c. under a scene heading) without incrementing scene index
          liEl.childNodes.forEach((nested) => {
            if (nested.nodeType === Node.ELEMENT_NODE) {
              const nTag = (nested as HTMLElement).tagName;
              if (nTag === 'OL' || nTag === 'UL') {
                processNode(nested);
              }
            }
          });
          idx += 1;
        }
      });
      return;
    }

    if (tag === 'UL') {
      el.childNodes.forEach((child) => {
        if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName === 'LI') {
          const t = (child.textContent || '').trim();
          if (t) lines.push(`- ${t}`);
        }
      });
      return;
    }

    const t = (el.textContent || '').trim();
    if (t) {
      lines.push(listPrefix ? `${listPrefix} ${t}` : t);
    }
  };

  doc.body.childNodes.forEach((node) => processNode(node));
  return lines.join('\n');
}

function getDirectTextExcludingNestedLists(el: HTMLElement): string {
  const parts: string[] = [];
  el.childNodes.forEach((child) => {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const tag = (child as HTMLElement).tagName;
      if (tag === 'OL' || tag === 'UL') return;
    }
    const t = (child.textContent || '').trim();
    if (t) parts.push(t);
  });
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Automatically prepends [PĐ 1], [PĐ 2]... to scene heading lines.
 * Also normalizes already-numbered headings (like "1.1. RỪNG - NGÀY", "12. (hồi tưởng)...", or "PĐ 4")
 * to have a [PĐ ...] tag so geminiService.ts always splits chunks cleanly at every scene boundary.
 */
function autoNumberScenes(text: string): string {
  const lines = text.split('\n');
  let sceneCounter = 0;

  // Already has [PĐ X] tag
  const hasBracketTagRegex = /^\[\s*p[dđ]\s*[^\]]+\]/i;

  // Already numbered in script: "1.", "1.1.", "PĐ 2", "tập4pd5.a"
  const alreadyNumberedRegex =
    /^((?:p[dđ]|ph[aâ]n\s*đo[aạ]n|c[aả]nh|t[aậ]p\s*\d+\s*p[dđ])\s*[:\-]?\s*(\d+(?:\.\w+|\w)?)|(\d{1,3}(?:\.\d+)?[a-z]?)\s*[\.\-\:\/])/i;

  // Sub-scene headings like "a. TỔNG THỂ:", "b. LỐI MÒN:", "c. ĐỊA ĐẠO:"
  const subSceneLetterRegex = /^[a-z]\.\s+/i;

  // Match typical Vietnamese TV drama scene headings
  const intExtRegex = /\b(n[oộ]i|ngo[aạ]i)\b/i;
  const timeOfDayRegex =
    /\b(ng[aà]y|đ[eê]m|s[aá]ng|chi[eề]u|t[oố]i|r[aạ]ng\s*s[aá]ng|ng[aà]y\s*m[oớ]i|s[aá]ng\s*s[oớ]m)\b/i;
  const specialSceneRegex =
    /^\s*(?:\d{1,3}[a-z]?\s*[\.\-\:\/]\s*)?\((?:h[oồ]i\s*t[uư][oở]ng|clip[\s\-]?\d*|clip\s*ph[aá]t\s*l[aạ]i|đ[iị][eệ]n\s*tho[aạ]i\s*2\s*chi[eề]u)\)/i;

  // Ignore lines that are obviously dialogue/action descriptions or section markers
  const ignoreLineRegex =
    /^(h[eế]t\s*t[aậ]p|h[eế]t\s*phim|t[aậ]p\s*\d+|cutto|cut\s*to|ghi\s*ch[uú]|ch[eè]n\s*h[oồ]i\s*t[uư][oở]ng|h[eế]t\s*ch[eè]n|flashback|h[eế]t\s*flashback|c[aả]nh\s*d[uự]ng|c[uụ]m\s*c[aả]nh|n[oố]i\s*l[aạ]i\s*hi[eệ]n\s*t[aạ]i|h[oồ]i\s*[uứ]c)/i;

  const result = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.length > 140) return line;
    if (hasBracketTagRegex.test(trimmed)) return line;
    if (ignoreLineRegex.test(trimmed)) return line;
    if (subSceneLetterRegex.test(trimmed)) return line;

    // Tránh bắt nhầm câu thoại thường kết thúc bằng dấu hỏi/chấm than
    if (/[\?\!]$/.test(trimmed)) return line;

    const isIntExtHeading =
      intExtRegex.test(trimmed) &&
      (timeOfDayRegex.test(trimmed) || /[\-\–\/]/.test(trimmed));
    const isSpecialHeading = specialSceneRegex.test(trimmed);

    // Dạng "1.1. Rừng / Một ngôi nhà vùng biên. Ngày."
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

/**
 * Best-effort extractor for legacy Word 97-2003 (.doc) binary files.
 * Looks for UTF-16LE Vietnamese/Latin text runs and clean ASCII/CP1258 runs.
 */
function extractTextFromLegacyDoc(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];

  // 1. Scan for UTF-16LE runs (Word stores Unicode Vietnamese as UTF-16LE)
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

  // Filter out Word metadata/font names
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

  // 2. Fallback: scan 1-byte ASCII/Latin runs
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
  // Latin-1 Supplement & Latin Extended-A/B & Latin Extended Additional (Vietnamese)
  if (code >= 0x00c0 && code <= 0x024f) return true;
  if (code >= 0x1e00 && code <= 0x1eff) return true;
  // Common punctuation (quotes, dashes, ellipsis)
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

/**
 * Parses a multi-day .xlsx / .xls shooting schedule into structured text per sheet.
 */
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

/**
 * Converts an image File to base64 (without data URI prefix) + mimeType.
 */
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
