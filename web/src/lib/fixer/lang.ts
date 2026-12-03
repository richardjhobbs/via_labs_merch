// Which language and script a person writes in, from their messages. Pure.
// Chinese splits into Traditional and Simplified; kana (with or without kanji) is Japanese; Bangla and Hindi into native script and romanised.
import { chineseScript } from './text';

export type Lang = { code: 'en' | 'zh-Hant' | 'zh-Hans' | 'bn' | 'hi' | 'vi' | 'ja'; script: 'native' | 'roman' };
export const LANG_LABEL: Record<Lang['code'], string> = { en: 'English', 'zh-Hant': 'Traditional Chinese', 'zh-Hans': 'Simplified Chinese', bn: 'Bangla', hi: 'Hindi', vi: 'Vietnamese', ja: 'Japanese' };

const HINGLISH = /\b(hai|hain|ka|ki|ke|kya|karo|kar|ji|aa jayega|mil gaya|kab|tak|bhi|nahi|nahin|haan|abhi|kal|aaj|ho gaya|hoga|bhej|dekh|lekin|sab|thoda|jaldi|bata|batao)\b/gi;
const BANGLISH = /\b(ami|apni|apa|apu|bhai|vai|korben|korbo|hobe|ache|achhe|kobe|pathabo|pathiye|dicchi|dibo|hoye|hoyeche|na|ekhono|kalke|ajke|taratari|jodi|kintu|shob|bolen|janaben)\b/gi;
const VI_MARKS = /[ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/i;

export function detectLang(text: string): Lang {
  const han = (text.match(/[一-鿿]/g) || []).length;
  const kana = (text.match(/[ぁ-ゟァ-ヿ]/g) || []).length;
  const bn = (text.match(/[ঀ-৿]/g) || []).length;
  const hi = (text.match(/[ऀ-ॿ]/g) || []).length;
  const latin = (text.match(/[a-z]/gi) || []).length;
  const vi = (text.match(new RegExp(VI_MARKS.source, 'gi')) || []).length;
  const top = Math.max(han + kana, bn, hi);
  if (top && top * 2 >= latin * 0.5) {
    // kanji alone reads as Chinese; any real share of kana makes it Japanese
    if (top === han + kana && kana && kana >= Math.max(2, (han + kana) * 0.1)) return { code: 'ja', script: 'native' };
    if (top === bn) return { code: 'bn', script: 'native' };
    if (top === hi) return { code: 'hi', script: 'native' };
    if (top !== han + kana || !han) return { code: 'en', script: 'native' };
    return { code: chineseScript(text) === 'trad' ? 'zh-Hant' : 'zh-Hans', script: 'native' };
  }
  if (vi >= 3 || (vi && vi / Math.max(latin, 1) > 0.03)) return { code: 'vi', script: 'native' };
  const words = Math.max(1, (text.match(/\b[a-z]+\b/gi) || []).length);
  const h = (text.match(HINGLISH) || []).length, b = (text.match(BANGLISH) || []).length;
  if (h / words > 0.08 && h > b) return { code: 'hi', script: 'roman' };
  if (b / words > 0.08) return { code: 'bn', script: 'roman' };
  return { code: 'en', script: 'native' };
}

export const langKey = (l: Lang) => (l.script === 'roman' ? `${l.code}-Latn` : l.code);
