// Shapes shared by the fixer's browser reader, the run route and the result pages.

// ---- the WIP as read in the browser: cell text, the raw number for numeric cells, the fill colour as a hint
export type Cell = { t: string; n?: number; date?: boolean; fill?: string };
export type Sheet = { name: string; rows: Cell[][]; merges?: { s: { r: number; c: number }; e: { r: number; c: number } }[] };
export type Grid = { file: string; kind: 'xlsx' | 'xls' | 'csv'; sheets: Sheet[] };

// ---- canonical fields
export const IDENTITY = ['customer', 'po', 'style', 'colour', 'qty', 'factory', 'fabric_supplier', 'trims_supplier', 'remarks'] as const;
export type IdentityField = (typeof IDENTITY)[number];
export const MILESTONE_KEYS = ['labdip', 'fabric_booking', 'fabric_in', 'trims_in', 'pp_sent', 'pp_approved', 'cutting', 'sewing', 'finishing', 'final', 'exf', 'etd', 'eta'] as const;
export type MilestoneKey = (typeof MILESTONE_KEYS)[number];
export type DateKind = 'plan' | 'revised' | 'actual';
export type Field = IdentityField | `${MilestoneKey}.${DateKind}` | 'ignore';

export type ColumnMap = { index: number; header: string; field: Field; confidence: number; source: 'dictionary' | 'model' | 'person' };
export type SheetMap = { sheet: string; headerRows: number[]; dataStart: number; columns: ColumnMap[]; dateOrder: 'dm' | 'md' };

// ---- a parsed date cell
export type ParsedDate = { iso: string | null; text: string; kind: 'date' | 'week' | 'pair' | 'note' | 'blank'; first?: string | null };

// ---- one WIP row as canonical fields, original text kept beside every value
export type SourceCell = { sheet: string; ref: string; text: string };
export type WipRow = {
  id: string; sheet: string; row: number; block?: string;
  ident: Partial<Record<IdentityField, string>>;
  dates: Partial<Record<MilestoneKey, Partial<Record<DateKind, ParsedDate & { ref: string }>>>>;
  fills: Record<string, string>;
};

// ---- chat
export type ChatMessage = { i: number; at: string; day: string; sender: string; text: string };
export type Chat = { platform: 'whatsapp' | 'wechat' | 'screenshot' | 'text'; messages: ChatMessage[]; people: string[]; dateOrder?: 'dm' | 'md'; dropped: number };
export type ChatEventKind = 'date_given' | 'done' | 'problem' | 'question' | 'promise' | 'approval';
export type ChatEvent = { msg: number; po: string | null; milestone: MilestoneKey | null; kind: ChatEventKind; date: string | null; dateText?: string; problem?: string; sender: string; at: string; text: string; source: 'rules' | 'model' };

// ---- analysis
export type DotStatus = 'done' | 'on_track' | 'at_risk' | 'late' | 'estimated' | 'unclear';
export type Milestone = {
  key: MilestoneKey; plan: string | null; revised: string | null; actual: string | null; chat: string | null; chatDone?: boolean; assumed?: boolean;
  estimated: boolean; eff: string | null; forecast: string | null; status: DotStatus; cells: SourceCell[]; note?: string;
};
export type FlagKind = 'exf_risk' | 'late' | 'at_risk' | 'wip_out_of_date' | 'unanswered' | 'unclear';
export type Flag = {
  id: string; kind: FlagKind; severity: 'red' | 'amber' | 'grey'; po: string; poId: string; factory: string | null; milestone: MilestoneKey | null;
  date: string | null; days: number; detail: string; cell?: SourceCell; quote?: { sender: string; at: string; text: string };
  /** for exf_risk: planned and forecast ex-factory */ planned?: string | null; forecast?: string | null;
};
export type PoCard = {
  id: string; po: string; style: string | null; colour: string | null; customer: string | null; qty: string | null; factory: string | null; supplier: string | null;
  sheet: string; row: number; milestones: Milestone[]; flags: string[]; exfRisk: boolean; daysLate: number;
};
export type Draft = { party: string; language: string; script: 'native' | 'roman'; text: string; english: string; flagIds: string[]; pos: string[]; source: 'model' | 'template' };
export type Counts = { pos: number; late: number; atRisk: number; exfRisk: number; chatNotInWip: number; unanswered: number; unclear: number; factories: number; flags: number };

export type FixResult = {
  v: 1; today: string; tz: string; locale: string; profile: 'standard' | 'hk_cn';
  wip: { file: string; sheets: SheetMap[]; rows: number };
  /** the visitor's sheets as parsed text, for the xlsx download and a re-run after a mapping fix (never the file) */
  table: { sheet: string; header: string[]; rows: { r: number; cells: string[] }[] }[];
  pos: PoCard[]; flags: Flag[]; drafts: Draft[];
  chat: { platform: string | null; messages: number; people: string[]; events: ChatEvent[]; languages: string[] } | null;
  counts: Counts; languages: string[]; notes: string[];
};
