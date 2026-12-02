// Text normalisation for headers, cells and chats in English, Chinese (Traditional and Simplified), Vietnamese,
// Bangla and Hindi. Pure; safe in the browser.

// Bengali (০-৯) and Devanagari (०-९) digits, and full-width digits, to ASCII
export function asciiDigits(s: string): string {
  return s.replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 0x09e6))
    .replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x0966))
    .replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xff10))
    .replace(/[／]/g, '/').replace(/[：]/g, ':');
}

// direction marks and other invisible characters WhatsApp puts in exports
export const stripMarks = (s: string) => s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');

// Vietnamese without diacritics ("Ngày xuất xưởng" → "ngay xuat xuong"); other scripts untouched
export const foldLatin = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFC');

// Traditional → Simplified for the characters that occur in WIP headers and merchandising chats.
const T2S: Record<string, string> = {
  號: '号', 訂: '订', 單: '单', 廠: '厂', 貨: '货', 計: '计', 劃: '划', 實: '实', 際: '际', 產: '产', 開: '开', 數: '数', 量: '量', 顏: '颜', 備: '备',
  註: '注', 驗: '验', 預: '预', 確: '确', 認: '认', 補: '补', 輔: '辅', 戶: '户', 樣: '样', 辦: '办', 紡: '纺', 織: '织', 進: '进', 緊: '紧', 調: '调',
  發: '发', 運: '运', 船: '船', 達: '达', 線: '线', 車: '车', 縫: '缝', 燙: '烫', 裝: '装', 終: '终', 檢: '检', 齊: '齐', 稱: '称', 碼: '码', 箱: '箱',
  時: '时', 間: '间', 歸: '归', 屬: '属', 問: '问', 題: '题', 遲: '迟', 誤: '误', 縮: '缩', 測: '测', 試: '试', 過: '过', 寄: '寄', 給: '给', 經: '经',
  請: '请', 這: '这', 個: '个', 們: '们', 還: '还', 沒: '没', 會: '会', 說: '说', 期: '期', 週: '周', 現: '现', 後: '后', 準: '准', 業: '业', 務: '务',
  總: '总', 額: '额', 價: '价', 錢: '钱', 狀: '状', 態: '态', 項: '项', 目: '目', 條: '条', 變: '变', 更: '更', 晚: '晚', 延: '延', 色: '色', 卡: '卡',
  麼: '么', 嗎: '吗', 盡: '尽', 雙: '双', 衛: '卫', 衣: '衣', 褲: '裤', 袋: '袋', 鈕: '钮', 釦: '扣', 拉: '拉', 鍊: '链', 標: '标', 簽: '签', 紙: '纸',
};
const TRAD_ONLY = new Set(Object.keys(T2S).filter((k) => T2S[k] !== k));
const SIMP_ONLY = new Set(Object.values(T2S).filter((v) => !(v in T2S)));
export const toSimplified = (s: string) => s.replace(/[一-鿿]/g, (c) => T2S[c] || c);

// "Traditional" when a Chinese text uses more Traditional-only than Simplified-only characters
export function chineseScript(s: string): 'trad' | 'simp' | null {
  let t = 0, p = 0;
  for (const c of s) { if (TRAD_ONLY.has(c)) t++; else if (SIMP_ONLY.has(c)) p++; }
  if (!t && !p) return /[一-鿿]/.test(s) ? 'simp' : null;
  return t > p ? 'trad' : 'simp';
}

// The key a header is matched on: lower case, Simplified, no Vietnamese marks, punctuation as spaces
export function headerKey(s: string): string {
  return toSimplified(foldLatin(asciiDigits(stripMarks(s)))).toLowerCase()
    .replace(/[_\-–—./\\()（）[\]:：,，#]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export const isBlank = (s: string | null | undefined) => !s || !String(s).trim();
