// Finding the header row(s) of a WIP sheet and mapping columns to canonical fields with the words merchandisers
// use in English, Chinese (either script), Japanese, Vietnamese (with or without marks), Bangla and Hindi. Pure.
// This dictionary pass maps most sheets on its own; the model is asked only about columns it leaves unsure.
import { dateOrder } from './dates';
import { headerKey } from './text';
import type { ColumnMap, Field, IdentityField, MilestoneKey, Sheet, SheetMap } from './types';

// Keys are written already folded (headerKey): lower case, Simplified Chinese, no Vietnamese marks.
const IDENT: Record<IdentityField, string[]> = {
  po: ['po', 'po no', 'po number', 'po num', 'purchase order', 'order no', 'order number', 'order', 'p o', 'so po', 'po so', 'buyer po', 'cust po',
    '订单号', '订单', '单号', 'po号', '合同号', 'so don hang', 'don hang', 'ma don hang', 'পিও', 'অর্ডার', 'অর্ডার নং', 'पीओ', 'ऑर्डर', 'आर्डर', 'ऑर्डर नं'],
  style: ['style', 'style no', 'style number', 'style code', 'article', 'art no', 'item', 'item no', 'model', '款号', '款式', '款', '货号', '型号', 'ma hang', 'ma sp', 'kieu', 'স্টাইল', 'स्टाइल'],
  customer: ['customer', 'buyer', 'brand', 'client', 'account', '客人', '客户', '品牌', 'khach hang', 'khach', 'ক্রেতা', 'বায়ার', 'खरीदार', 'बायर', 'ग्राहक'],
  colour: ['colour', 'color', 'colorway', 'col', 'shade', '颜色', '色', '颜色 色号', 'mau', 'mau sac', 'রং', 'রঙ', 'कलर', 'रंग'],
  qty: ['qty', 'quantity', 'units', 'pcs', 'pieces', 'order qty', 'total qty', '数量', '件数', '订单数量', 'so luong', 'sl', 'পরিমাণ', 'মোট', 'मात्रा', 'संख्या'],
  factory: ['factory', 'vendor', 'supplier', 'maker', 'manufacturer', 'unit', 'mfr', '工厂', '厂', '加工厂', '生产厂', '厂家', 'nha may', 'xuong', 'cong ty may', 'কারখানা', 'ফ্যাক্টরি', 'फैक्ट्री', 'कारखाना'],
  fabric_supplier: ['fabric supplier', 'fabric mill', 'mill', 'fabric vendor', 'fabric source', '面料厂', '布厂', '面料供应商', '织厂', 'nha cung cap vai', 'ncc vai', 'nha may vai', 'ফেব্রিক সাপ্লায়ার', 'मिल'],
  trims_supplier: ['trims supplier', 'trim supplier', 'accessories supplier', 'acc supplier', '辅料厂', '辅料供应商', 'ncc phu lieu'],
  remarks: ['remarks', 'remark', 'comments', 'comment', 'notes', 'note', 'status', 'issues', '备注', '说明', '状态', 'ghi chu', 'tinh trang', 'মন্তব্য', 'टिप्पणी', 'रिमार्क'],
};
const MILE: Record<MilestoneKey, string[]> = {
  labdip: ['lab dip', 'labdip', 'l d', 'ld', 'ld approval', 'colour approval', 'color approval', 'strike off', '色卡', '色卡批', '色办', '色样', '打色', 'lab dip duyet', 'duyet mau', 'duyet lab dip', 'ল্যাব ডিপ', 'लैब डिप'],
  fabric_booking: ['fabric booking', 'fabric order', 'fabric po', 'booking', 'yarn booking', '订布', '面料下单', '落布', 'dat vai', 'ফেব্রিক বুকিং', 'फैब्रिक बुकिंग'],
  fabric_in: ['fabric in', 'fabric inhouse', 'fabric in house', 'fabric ih', 'fabric eta', 'fabric arrival', 'fabric delivery', 'fabric rcvd', 'fabric', 'bulk fabric',
    '面料到厂', '面料到', '到布', '面料', '大货布', 'vai ve', 'vai ve kho', 'vai', 'ফেব্রিক', 'ফেব্রিক ইন হাউস', 'फैब्रिक', 'कपड़ा'],
  trims_in: ['trims', 'trims in', 'trim in', 'trims inhouse', 'accessories', 'acc in', '辅料', '辅料到厂', '物料', 'phu lieu', 'phu lieu ve', 'ট্রিমস', 'ट्रिम्स'],
  pp_sent: ['pp sent', 'pp sample sent', 'pp submit', 'pp submission', 'pp send', '产前板寄', '寄产前板', 'gui mau pp', 'পিপি পাঠানো'],
  pp_approved: ['pp', 'pp approval', 'pp approved', 'pp sample', 'pp sample approved', 'pp appr', 'pp ok', 'pre production', '产前板', '产前样', '批办', '产前', 'mau pp', 'duyet mau pp', 'duyet pp', 'পিপি', 'पीपी', 'पीपी सैंपल'],
  cutting: ['cutting', 'cut', 'cutting start', 'cut date', 'pcd', '开裁', '裁床', '裁剪', '开裁日', 'cat', 'ngay cat', 'কাটিং', 'कटिंग'],
  sewing: ['sewing', 'stitching', 'line', 'sewing start', 'line loading', 'inline', 'inline inspection', 'inline qc', 'mid inspection', '中查', '上线', '车缝', '中期', 'may', 'len chuyen', 'সেলাই', 'सिलाई'],
  finishing: ['finishing', 'packing', 'pack', 'washing', '整烫', '包装', '后整', 'hoan thien', 'dong goi', 'ফিনিশিং', 'फिनिशिंग'],
  final: ['final', 'final inspection', 'fri', 'final qc', 'final audit', 'inspection', 'aql', '尾查', '终查', '验货', '尾期', 'kiem hang', 'kiem cuoi', 'ফাইনাল', 'ফাইনাল ইন্সপেকশন', 'फाइनल', 'फाइनल इंस्पेक्शन'],
  exf: ['ex factory', 'exfactory', 'ex fty', 'exf', 'x factory', 'xf', 'xfty', 'ex mill', 'ex fact', 'delivery', 'delivery date', '走货期', '走货', '出货期', '出货', '交期', '货期', '交货期',
    'ngay xuat xuong', 'xuat xuong', 'xuat hang', 'ngay giao', 'এক্স ফ্যাক্টরি', 'এক্স-ফ্যাক্টরি', 'एक्स फैक्ट्री'],
  etd: ['etd', 'ship date', 'shipment', 'shipment date', 'sailing', 'vessel', 'shipping date', 'ship', '船期', '开船', '离港', 'ngay tau chay', 'etd', 'শিপমেন্ট', 'शिपमेंट'],
  eta: ['eta', 'arrival', 'in store', '到港', '到货', 'ngay den', 'eta'],
};
// plan, revised or actual: the words around a milestone in its header
const KIND: Record<'plan' | 'revised' | 'actual', string[]> = {
  plan: ['plan', 'planned', 'target', 'original', 'orig', 'sched', 'scheduled', 'due', 'tna', '计划', '预计', '原', '目标', 'ke hoach', 'du kien', 'পরিকল্পনা', 'योजना'],
  revised: ['revised', 'rev', 'new', 'latest', 'updated', 'estimate', 'est', 'forecast', 'expected', '更新', '新', '修改', '改', '最新', 'dieu chinh', 'moi', 'সংশোধিত', 'संशोधित'],
  actual: ['actual', 'act', 'done', 'date done', 'completed', 'approved date', 'date approved', 'received', 'rcvd', 'sent date', '实际', '完成', '已', 'thuc te', 'হয়েছে', 'वास्तविक'],
};

// Japanese words, written as people type them and folded here (some kanji share a Traditional form, 縫 → 缝)
const JA_IDENT: Record<IdentityField, string[]> = {
  po: ['発注番号', '発注no', '注文番号', 'オーダー番号', 'オーダーno', '発注書', 'po番号'],
  style: ['品番', '品番号', 'スタイル', 'スタイル番号', '型番'],
  customer: ['得意先', '取引先', '客先', '顧客', 'ブランド'],
  colour: ['カラー', '色番', '色名'],
  qty: ['数量', '枚数', '発注数', '発注数量', '合計数'],
  factory: ['工場', '縫製工場', '生産工場', 'メーカー', '仕入先'],
  fabric_supplier: ['生地メーカー', '生地屋', '生地仕入先', '機屋'],
  trims_supplier: ['付属メーカー', '付属仕入先', '資材メーカー'],
  remarks: ['備考', 'コメント', 'メモ', '状況', 'ステータス', '進捗'],
};
const JA_MILE: Record<MilestoneKey, string[]> = {
  labdip: ['ビーカー', 'ラボディップ', 'ビーカー承認', '色出し'],
  fabric_booking: ['生地手配', '生地発注', '生地オーダー'],
  fabric_in: ['生地入荷', '生地納期', '生地', '本生地', '生地着'],
  trims_in: ['付属', '付属入荷', '資材', '付属納期'],
  pp_sent: ['先上げ送付', 'pp送付', '先上げ発送'],
  pp_approved: ['先上げ', '先上げサンプル', '量産前サンプル', '先上げ承認', 'pp承認'],
  cutting: ['裁断', '裁断日', '裁断開始'],
  sewing: ['縫製', '縫製開始', 'ライン投入', '中間検品'],
  finishing: ['仕上げ', '梱包', 'プレス', '洗い'],
  final: ['検品', '最終検品', '出荷検品', '本検品'],
  exf: ['工場出荷', '出荷', '出荷日', '納期', '工場納期', '出荷予定日'],
  etd: ['船積', '船積日', '出港', '出港日', '本船'],
  eta: ['入港', '到着', '店頭', '入荷日'],
};
const JA_KIND: Record<'plan' | 'revised' | 'actual', string[]> = {
  plan: ['予定', '計画', '当初'], revised: ['変更', '修正', '最新', '見込'], actual: ['実績', '実際', '完了', '済'],
};
for (const [m, ws] of [[IDENT, JA_IDENT], [MILE, JA_MILE], [KIND, JA_KIND]] as [Record<string, string[]>, Record<string, string[]>][]) {
  for (const k of Object.keys(ws)) m[k].push(...ws[k].map(headerKey));
}

const LATIN = /^[a-z0-9 ]+$/;
function hit(key: string, kw: string): boolean {
  if (!LATIN.test(kw)) return key.includes(kw);
  return new RegExp(`(^|[^a-z0-9])${kw.replace(/ /g, '\\s')}($|[^a-z0-9])`).test(key);
}
const longest = (key: string, words: string[]) => words.reduce((n, w) => (hit(key, w) && w.length > n ? w.length : n), 0);

// Best field for one header label, with a confidence: 0.95 for a long specific match, less for short words.
export function fieldOf(label: string): { field: Field; confidence: number } {
  const key = headerKey(label);
  if (!key) return { field: 'ignore', confidence: 0 };
  let best: Field = 'ignore', len = 0;
  for (const [f, ws] of Object.entries(IDENT)) { const l = longest(key, ws); if (l > len) { len = l; best = f as Field; } }
  let mile: MilestoneKey | null = null, mlen = 0;
  for (const [m, ws] of Object.entries(MILE)) { const l = longest(key, ws); if (l > mlen) { mlen = l; mile = m as MilestoneKey; } }
  if (mile && mlen >= len) {
    const kp = longest(key, KIND.plan), kr = longest(key, KIND.revised), ka = longest(key, KIND.actual);
    // "PP Sample Approved (Plan)" is a plan; "PP Approved Date" with no plan word is the actual
    const kind = kp ? 'plan' : ka ? 'actual' : kr ? 'revised' : (/approved date|date approved/.test(key) ? 'actual' : 'plan');
    const conf = mlen >= 6 || MILE[mile].includes(key) || /[ঀ-৿ऀ-ॿ一-鿿ぁ-ヿ]/.test(key) ? 0.95 : mlen >= 3 ? 0.85 : 0.6;
    return { field: `${mile}.${kind}` as Field, confidence: conf };
  }
  if (!len) return { field: 'ignore', confidence: 0 };
  const exact = IDENT[best as IdentityField].includes(key);
  return { field: best, confidence: exact || len >= 5 || /[^\x00-\x7f]/.test(key) ? 0.95 : len >= 3 ? 0.85 : 0.7 };
}

const sameRow = (row: { t: string }[]) => { const v = row.map((c) => c.t).filter(Boolean); return v.length > 1 && v.every((x) => x === v[0]); };
const looksData = (t: string) => /^\d{4,}$/.test(t) || /^[A-Z]{1,4}[- ]?\d{3,}/i.test(t);

// Header detection: the row (in the first 15) whose cells name the most distinct fields; a row whose cells are all
// the same text (a merged title) never counts. Then a second header row: the row below when it holds plan and
// actual words (計劃 / 實際), or the row above when it groups columns (a milestone over two columns).
export function detectHeader(sheet: Sheet): { headerRows: number[]; labels: string[] } | null {
  const rows = sheet.rows.slice(0, 15);
  let best = -1, score = 0;
  rows.forEach((row, i) => {
    if (sameRow(row)) return;
    const fields = new Set(row.map((c) => fieldOf(c.t).field).filter((f) => f !== 'ignore').map((f) => f.split('.')[0]));
    const dataish = row.filter((c) => looksData(c.t) || c.n !== undefined).length;
    const s = fields.size - dataish * 0.5;
    if (s > score) { score = s; best = i; }
  });
  if (best < 0 || score < 3) return null;
  const width = Math.max(...sheet.rows.slice(0, 40).map((r) => r.length));
  const text = (i: number, c: number) => sheet.rows[i]?.[c]?.t || '';
  const kindWords = (i: number) => (sheet.rows[i] || []).filter((c) => c.t && headerKey(c.t).split(' ').length <= 3 && Object.values(KIND).some((ws) => longest(headerKey(c.t), ws) > 0)).length;
  let headerRows = [best];
  if (best + 1 < sheet.rows.length && kindWords(best + 1) >= 2 && !(sheet.rows[best + 1] || []).some((c) => looksData(c.t))) headerRows = [best, best + 1];
  else if (best > 0 && !sameRow(sheet.rows[best - 1]) && kindWords(best) >= 2) headerRows = [best - 1, best];
  const labels: string[] = [];
  for (let c = 0; c < width; c++) {
    const parts = headerRows.map((r) => text(r, c)).filter(Boolean);
    labels.push([...new Set(parts)].join(' ').trim());
  }
  // a sub-header cell like "Actual" under an empty group cell takes the group from the nearest filled cell to its left
  if (headerRows.length === 2) {
    let group = '';
    for (let c = 0; c < width; c++) {
      const top = text(headerRows[0], c), bottom = text(headerRows[1], c);
      if (top) group = top;
      else if (bottom && group && fieldOf(bottom).field === 'ignore') labels[c] = `${group} ${bottom}`;
    }
  }
  return { headerRows, labels };
}

// The dictionary mapping of one sheet. A field claimed by two columns keeps the more confident one; the other
// becomes a low-confidence guess for the model to settle (or "ignore"). The date order comes from the date columns.
export function mapSheet(sheet: Sheet, opts: { fallbackOrder?: 'dm' | 'md' } = {}): SheetMap | null {
  const h = detectHeader(sheet); if (!h) return null;
  const columns: ColumnMap[] = h.labels.map((label, index) => ({ index, header: label, ...fieldOf(label), source: 'dictionary' as const }));
  const seen = new Map<Field, ColumnMap>();
  for (const c of columns) {
    if (c.field === 'ignore') continue;
    const prev = seen.get(c.field);
    if (!prev) { seen.set(c.field, c); continue; }
    // a second "factory" after "fabric supplier" etc.: the later, less specific one steps down
    const loser = prev.confidence >= c.confidence ? c : prev;
    if (loser === prev) seen.set(c.field, c);
    loser.confidence = Math.min(loser.confidence, 0.4);
  }
  const dataStart = h.headerRows[h.headerRows.length - 1] + 1;
  const dateCols = columns.filter((c) => c.field.includes('.'));
  const values = dateCols.flatMap((c) => sheet.rows.slice(dataStart).map((r) => (r[c.index]?.n === undefined ? r[c.index]?.t || '' : '')));
  return { sheet: sheet.name, headerRows: h.headerRows, dataStart, columns, dateOrder: dateOrder(values, opts.fallbackOrder || 'dm') };
}

export const unsure = (m: SheetMap) => m.columns.filter((c) => c.header && c.confidence < 0.8);
