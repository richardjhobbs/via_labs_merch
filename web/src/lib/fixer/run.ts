// One fixer run from parsed inputs to a saved result, reporting each step as it finishes (the run route streams
// these over SSE; the drain runs queued ones with no listener). Model steps run only while the time budget and the
// profile allow; without them the result still stands on the rules and plain drafts, and says so.
import { profileReady, type Profile } from '@/lib/llm';
import { RUN_BUDGET_MS } from './constants';
import { partiesFor, templateDraft } from './drafts';
import { mapUnsure, mergeEvents, modelEvents, readShots, writeDrafts, type Spend } from './model';
import { mergeChats } from './chat';
import { deterministic, mapGrid } from './pipeline';
import { unsure } from './headers';
import { recordSpend, saveResult } from './store';
import type { Chat, FixResult, Grid } from './types';

export type Step = { step: 'wip' | 'chat' | 'path' | 'check' | 'drafts'; n?: number; people?: number; messages?: number };
export type RunInput = { runId: string; grid: Grid; chat: Chat | null; shots: string[]; today: string; tz: string; locale: string; profile: Profile; notes?: string[]; budgetMs?: number; modelOff?: boolean };

export async function executeRun(inp: RunInput, onStep: (s: Step) => void = () => {}): Promise<FixResult> {
  const t0 = Date.now();
  const left = () => (inp.budgetMs ?? RUN_BUDGET_MS) - (Date.now() - t0);
  const spend: Spend = [];
  const notes = [...(inp.notes || [])];
  const useModel = !inp.modelOff && profileReady(inp.profile);
  if (!useModel) notes.push('model_off');

  // 1. the WIP: dictionary mapping, then the model for columns it left unsure
  const first = mapGrid(inp.grid);
  const poCount = deterministic(inp.grid, null, inp.today).pos.length;
  onStep({ step: 'wip', n: poCount });
  const unsureCols = first.flatMap(unsure);
  const mapping = useModel && unsureCols.length ? mapUnsure(inp.profile, inp.grid.sheets, first, spend).catch(() => ({})) : Promise.resolve({});

  // 2. the chat: screenshots read by the vision model join the text chats
  const shotChat = useModel && inp.shots.length ? await readShots(inp.profile, inp.shots, inp.today, spend).catch(() => null) : null;
  if (inp.shots.length && !shotChat) notes.push('shots_unread');
  const chat = mergeChats([inp.chat, shotChat].filter(Boolean) as Chat[]);
  onStep({ step: 'chat', messages: chat?.messages.length || 0, people: chat?.people.length || 0 });

  // 3. the critical path on the settled mapping
  const overrides = await mapping;
  let d = deterministic(inp.grid, chat, inp.today, { overrides });
  onStep({ step: 'path', n: d.pos.length });

  // 4. the chat against the sheet: the model adds events the rules missed
  if (chat && useModel && left() > 25_000) {
    const pos = [...new Set(d.rows.map((r) => r.ident.po).filter(Boolean) as string[])];
    const styles = new Map(d.rows.filter((r) => r.ident.style && r.ident.po).map((r) => [r.ident.style!, r.ident.po!]));
    const factories = [...new Set(d.rows.map((r) => r.ident.factory).filter(Boolean) as string[])];
    const extra = await modelEvents(inp.profile, chat, pos, styles, factories, inp.today, spend).catch(() => []);
    if (extra.length) {
      const merged = mergeEvents(d.events, extra);
      d = deterministic(inp.grid, chat, inp.today, { overrides, extraEvents: merged.slice(d.events.length) });
    }
  }
  onStep({ step: 'check', n: d.counts.chatNotInWip });

  // 5. one chase draft per factory or supplier
  const parties = partiesFor(d.pos, d.flags, d.partyLang, inp.locale);
  let drafts = parties.map((p) => templateDraft(p, d.pos, inp.today));
  if (useModel && parties.length && left() > 12_000) drafts = await writeDrafts(inp.profile, parties, d.pos, inp.today, spend).catch(() => drafts);
  if (drafts.some((x) => x.source === 'template')) notes.push('template_drafts');
  onStep({ step: 'drafts', n: drafts.length });

  const result: FixResult = {
    v: 1, today: inp.today, tz: inp.tz, locale: inp.locale, profile: inp.profile,
    wip: { file: inp.grid.file, sheets: d.maps, rows: d.rows.length }, table: d.table, pos: d.pos, flags: d.flags, drafts,
    chat: chat ? { platform: chat.platform, messages: chat.messages.length, people: chat.people, events: d.events, languages: d.languages } : null,
    counts: d.counts, languages: d.languages, notes: [...new Set(notes)],
  };
  await recordSpend(spend);
  await saveResult(inp.runId, result, spend.reduce((n, u) => n + u.cost, 0));
  return result;
}
