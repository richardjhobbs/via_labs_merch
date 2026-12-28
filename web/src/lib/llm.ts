// One door to the models. Claude (Sonnet) runs the agent loop and drafting;
// DeepSeek does bulk translation and classification when its key is set, else Claude Haiku.
// Every call's tokens and cost are added to merch.usage_daily by the caller via recordUsage().
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import { supabaseAdmin } from '@/lib/supabase/server';

export const MODEL = 'claude-sonnet-5-5';
export const SMALL_MODEL = 'claude-haiku-5-5';
// USD per million tokens [in, out]
const PRICE: Record<string, [number, number]> = { 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5], 'deepseek-chat': [0.28, 0.42], 'deepseek-flash': [0.28, 0.42] };  // deepseek-flash: price not confirmed from DeepSeek's page (13 Nov 2026), booked at the deepseek-chat rate

export function hasLlm() { return !!process.env.ANTHROPIC_API_KEY; }

export function anthropic() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set in the Vercel project (Settings → Environment Variables), so the agents cannot run yet.');
  return new Anthropic();
}

// Why a model call failed, in a form the UI can translate (assistant.aiKey / aiBusy / aiDown). The raw error stays in agent_runs.
export type ModelErrorKind = 'key' | 'busy' | 'down';
export function modelErrorKind(e: unknown): ModelErrorKind | undefined {
  const raw = e instanceof Error ? e.message : String(e);
  const status = (e as { status?: number })?.status;
  if (status === 401 || status === 403 || isKeyError(raw) || isCreditError(raw)) return 'key';
  if (status === 429 || /rate_limit/.test(raw)) return 'busy';
  if (status === 529 || (status && status >= 500) || /overloaded|api_error/.test(raw)) return 'down';
  return undefined;
}
export const isKeyError = (raw: string | null | undefined) => /authentication_error|invalid x-api-key|permission_error/.test(raw || '');
// The account has run out of credit (a 400 from Anthropic, seen 18 Dec 2026): nothing answers until it is topped up, the same as a dead key.
export const isCreditError = (raw: string | null | undefined) => /credit balance is too low/i.test(raw || '');

export function costOf(model: string, tokensIn: number, tokensOut: number) {
  const [i, o] = PRICE[model] || [2, 10];
  return (tokensIn * i + tokensOut * o) / 1e6;
}

// Input read from the prompt cache bills at a tenth of the input price and a cache write at 1.25 times it
// (5-minute cache); thinking bills as output. Use this wherever the response reports cache tokens.
export function costOfUsage(model: string, u: { input: number; cacheRead: number; cacheWrite: number; output: number }) {
  const [i, o] = PRICE[model] || [2, 10];
  return (u.input * i + u.cacheRead * i * 0.1 + u.cacheWrite * i * 1.25 + u.output * o) / 1e6;
}

// `feature` also books the call under that feature in merch.usage_feature_daily (migration 0040): 'read' (a document
// read), 'assess' (tech pack assessment), 'query' (a query sheet), 'develop' (a brief developed into a proposed tech pack, the paid add-on), so a feature can be priced on what it uses.
export async function recordUsage(tenantId: string, u: { runs?: number; messagesIn?: number; messagesOut?: number; tokensIn?: number; tokensOut?: number; cost?: number }, feature?: string) {
  const admin = supabaseAdmin();
  await admin.rpc('usage_add', { p_tenant: tenantId, p_runs: u.runs || 0, p_in: u.messagesIn || 0, p_out: u.messagesOut || 0, p_tokens_in: u.tokensIn || 0, p_tokens_out: u.tokensOut || 0, p_cost: u.cost || 0 });
  if (feature) { const { error } = await admin.rpc('usage_feature_add', { p_tenant: tenantId, p_feature: feature, p_tokens_in: u.tokensIn || 0, p_tokens_out: u.tokensOut || 0, p_cost: u.cost || 0 }); if (error) console.error('[usage] feature', feature, error.message); }
}

// Model input: text, or content blocks for a PDF or photo.
export type DocumentInput = string | Anthropic.ContentBlockParam[];
export type Usage = { model: string; tokensIn: number; tokensOut: number; cost: number };

// Structured extraction with a Zod schema (language detection, classification, parsing).
export async function extract<T extends z.ZodType>(schema: T, system: string, user: DocumentInput, opts: { model?: string; maxTokens?: number } = {}): Promise<{ data: z.infer<T> | null; usage: Usage }> {
  const model = opts.model || SMALL_MODEL;
  const r = await anthropic().messages.parse({ model, max_tokens: opts.maxTokens || 4096, output_config: { effort: 'low', format: zodOutputFormat(schema) }, system, messages: [{ role: 'user', content: user }] });
  const tokensIn = r.usage.input_tokens, tokensOut = r.usage.output_tokens;
  return { data: (r.parsed_output as z.infer<T> | null) ?? null, usage: { model, tokensIn, tokensOut, cost: costOf(model, tokensIn, tokensOut) } };
}

// Translation: DeepSeek when configured (cheap, strong on zh/vi/bn), otherwise Claude Haiku.
export async function translate(text: string, to: string, from?: string): Promise<{ text: string; usage: Usage }> {
  const sys = `Translate the message into ${LANG_NAMES[to] || to}${from ? ` from ${LANG_NAMES[from] || from}` : ''}. Keep PO numbers, style codes, figures, dates and company names exactly as they are. Return only the translation.`;
  if (process.env.DEEPSEEK_API_KEY) {
    const res = await fetch('https://api.deepseek.com/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` }, body: JSON.stringify({ model: 'deepseek-chat', messages: [{ role: 'system', content: sys }, { role: 'user', content: text }], temperature: 0.2 }) });
    if (res.ok) {
      const j = await res.json() as { choices: { message: { content: string } }[]; usage?: { prompt_tokens: number; completion_tokens: number } };
      const tokensIn = j.usage?.prompt_tokens || 0, tokensOut = j.usage?.completion_tokens || 0;
      return { text: j.choices[0]?.message?.content?.trim() || text, usage: { model: 'deepseek-chat', tokensIn, tokensOut, cost: costOf('deepseek-chat', tokensIn, tokensOut) } };
    }
  }
  const r = await anthropic().messages.create({ model: SMALL_MODEL, max_tokens: 4096, output_config: { effort: 'low' }, system: sys, messages: [{ role: 'user', content: text }] });
  const out = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  return { text: out || text, usage: { model: SMALL_MODEL, tokensIn: r.usage.input_tokens, tokensOut: r.usage.output_tokens, cost: costOf(SMALL_MODEL, r.usage.input_tokens, r.usage.output_tokens) } };
}

export const LANG_NAMES: Record<string, string> = { en: 'English', de: 'German', bn: 'Bangla', zh: 'Chinese (Simplified)', vi: 'Vietnamese', es: 'Spanish', ja: 'Japanese', tr: 'Turkish', pt: 'Portuguese', ur: 'Urdu', ta: 'Tamil', hi: 'Hindi', fr: 'French', it: 'Italian' };

// DeepSeek with tools, for agents that run on it (the support desk): the same runnable tools the Claude tool
// runner takes (name, description, input_schema, parse, run), driven through OpenAI-compatible tool calling.
// Message content is text, or text and image parts for a model that reads images (DEEPSEEK_VISION_MODEL).
export const DEEPSEEK_MODEL = 'deepseek-chat';
// DeepSeek's model that reads images as well as text (image_url content parts). Used where a screenshot matters.
export const DEEPSEEK_VISION_MODEL = 'deepseek-flash';
export type DsPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
export function hasDeepseek() { return !!process.env.DEEPSEEK_API_KEY; }
export type LoopTool = { name: string; description?: string; input_schema: unknown; parse: (args: unknown) => unknown; run: (args: never) => unknown };
type DsMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | DsPart[] | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[]; tool_call_id?: string };

export async function deepseekToolLoop(opts: { system: string; messages: { role: 'user' | 'assistant'; content: string | DsPart[] }[]; tools: LoopTool[]; model?: string; maxIterations?: number; maxTokens?: number }): Promise<{ text: string; usage: Usage; error?: string }> {
  const msgs: DsMessage[] = [{ role: 'system', content: opts.system }, ...opts.messages];
  const tools = opts.tools.map((t) => ({ type: 'function' as const, function: { name: t.name, description: t.description || '', parameters: t.input_schema } }));
  let tokensIn = 0, tokensOut = 0, text = '', error: string | undefined;
  const model = opts.model || DEEPSEEK_MODEL;
  const usage = () => ({ model, tokensIn, tokensOut, cost: costOf(model, tokensIn, tokensOut) });
  for (let i = 0; i < (opts.maxIterations || 6); i++) {
    const res = await fetch('https://api.deepseek.com/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` }, body: JSON.stringify({ model, messages: msgs, tools, temperature: 0.3, max_tokens: opts.maxTokens || 4000 }) });
    if (!res.ok) { error = `deepseek ${res.status} ${(await res.text()).slice(0, 200)}`; break; }
    const j = await res.json() as { choices: { message: DsMessage; finish_reason: string }[]; usage?: { prompt_tokens: number; completion_tokens: number } };
    tokensIn += j.usage?.prompt_tokens || 0; tokensOut += j.usage?.completion_tokens || 0;
    const m = j.choices[0]?.message;
    if (!m) { error = 'deepseek returned no message'; break; }
    if (!m.tool_calls?.length) { text = (typeof m.content === 'string' ? m.content : '').trim(); if (j.choices[0].finish_reason === 'length') error = 'Cut off at the output limit before finishing.'; break; }
    msgs.push({ role: 'assistant', content: typeof m.content === 'string' ? m.content : '', tool_calls: m.tool_calls });
    for (const c of m.tool_calls) {
      const t = opts.tools.find((x) => x.name === c.function.name);
      let out: string;
      if (!t) out = JSON.stringify({ error: `no tool called ${c.function.name}` });
      else {
        try { out = String(await t.run(t.parse(JSON.parse(c.function.arguments || '{}')) as never)); }
        catch (e) { out = JSON.stringify({ error: e instanceof Error ? e.message : String(e) }); }
      }
      msgs.push({ role: 'tool', tool_call_id: c.id, content: out });
    }
    if (i === (opts.maxIterations || 6) - 1) error = 'Stopped after too many tool steps.';
  }
  return { text, usage: usage(), error };
}

// ---------------------------------------------------------------- model profiles (Phase 10, minimum for the WIP fixer)
// 'standard' runs on Claude; 'hk_cn' (visitors and companies in Hong Kong or mainland China, where Claude is not
// offered) runs on DeepSeek and never falls back to Anthropic. Callers pass the profile; the visitor never picks it.
export type Profile = 'standard' | 'hk_cn';
export type ProviderUsage = Usage & { provider: 'anthropic' | 'deepseek' };
export const profileForCountry = (country: string | null | undefined): Profile => (['HK', 'CN', 'MO'].includes((country || '').toUpperCase()) ? 'hk_cn' : 'standard');
export const profileReady = (p: Profile) => (p === 'hk_cn' ? hasDeepseek() : hasLlm());

// One JSON answer from the profile's model. Images are data URLs (screenshots scaled down in the browser).
// 'small' is for reading (column mapping, chat events, screenshots), 'large' for writing (chase drafts).
export async function jsonCall(opts: { profile: Profile; size: 'small' | 'large'; system: string; user: string; images?: string[]; maxTokens?: number }): Promise<{ data: unknown; usage: ProviderUsage; error?: string }> {
  const maxTokens = opts.maxTokens || 4000;
  if (opts.profile === 'hk_cn') {
    if (!hasDeepseek()) throw new Error('DEEPSEEK_API_KEY is not set, so the hk_cn profile cannot run (it never falls back to Claude).');
    const model = opts.images?.length ? DEEPSEEK_VISION_MODEL : DEEPSEEK_MODEL;
    const content: string | DsPart[] = opts.images?.length ? [...opts.images.map((url) => ({ type: 'image_url' as const, image_url: { url } })), { type: 'text', text: opts.user }] : opts.user;
    const res = await fetch('https://api.deepseek.com/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` }, body: JSON.stringify({ model, messages: [{ role: 'system', content: opts.system }, { role: 'user', content }], temperature: 0.1, max_tokens: maxTokens, response_format: { type: 'json_object' } }) });
    if (!res.ok) return { data: null, usage: { provider: 'deepseek', model, tokensIn: 0, tokensOut: 0, cost: 0 }, error: `deepseek ${res.status} ${(await res.text()).slice(0, 200)}` };
    const j = await res.json() as { choices: { message: { content: string } }[]; usage?: { prompt_tokens: number; completion_tokens: number } };
    const tokensIn = j.usage?.prompt_tokens || 0, tokensOut = j.usage?.completion_tokens || 0;
    return { data: parseJson(j.choices[0]?.message?.content || ''), usage: { provider: 'deepseek', model, tokensIn, tokensOut, cost: costOf(model, tokensIn, tokensOut) } };
  }
  const model = opts.size === 'large' ? MODEL : SMALL_MODEL;
  const content: Anthropic.ContentBlockParam[] = [
    ...(opts.images || []).map((url) => { const m = url.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/); return m ? { type: 'image' as const, source: { type: 'base64' as const, media_type: m[1] as 'image/png' | 'image/jpeg' | 'image/webp', data: m[2] } } : null; }).filter((x): x is NonNullable<typeof x> => !!x),
    { type: 'text', text: opts.user },
  ];
  const r = await anthropic().messages.create({ model, max_tokens: maxTokens, output_config: { effort: 'low' }, system: opts.system + '\nAnswer with one JSON object and nothing else.', messages: [{ role: 'user', content }] });
  const text = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { data: parseJson(text), usage: { provider: 'anthropic', model, tokensIn: r.usage.input_tokens, tokensOut: r.usage.output_tokens, cost: costOf(model, r.usage.input_tokens, r.usage.output_tokens) } };
}
function parseJson(s: string): unknown {
  const t = s.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* fall through */ } } return null; }
}

// Voice input in the Ask box: speech to text through Deepgram (the provider VIA App already uses), so dictation
// never depends on the browser's own speech service (missing in Shift, Brave, Arc, Opera and Chrome on iPhone).
// Key: DEEPGRAM_API_KEY. The app language is the hint: Bengali only exists in nova-3's multilingual mode, so bn
// goes as language=multi; if Deepgram refuses a language, the request is retried with detection. Audio is not stored.
export const STT_MODEL = process.env.DEEPGRAM_MODEL || 'nova-3';
export async function transcribe(audio: Uint8Array, mediaType: string, lang = ''): Promise<{ text: string; usage: Usage }> {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) throw new Error('transcription failed: DEEPGRAM_API_KEY is not set');
  const base = `https://api.deepgram.com/v1/listen?model=${encodeURIComponent(STT_MODEL)}&smart_format=true&punctuate=true`;
  const hint = lang === 'bn' ? 'language=multi' : /^[a-z]{2}$/.test(lang) ? `language=${lang}` : 'detect_language=true';
  const call = (q: string) => fetch(`${base}&${q}`, {
    method: 'POST',
    headers: { Authorization: `Token ${key}`, 'Content-Type': mediaType.split(';')[0] || 'audio/webm' },
    body: Buffer.from(audio),
  });
  let res = await call(hint);
  if (res.status === 400 && hint !== 'detect_language=true') res = await call('detect_language=true');
  if (!res.ok) throw new Error(`transcription failed: Deepgram ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = await res.json() as { metadata?: { duration?: number }; results?: { channels?: Array<{ alternatives?: Array<{ transcript?: string }> }> } };
  const seconds = j.metadata?.duration || 0;
  // nova-3 pre-recorded is $0.0043 a minute
  return { text: (j.results?.channels?.[0]?.alternatives?.[0]?.transcript || '').trim(), usage: { model: `deepgram/${STT_MODEL}`, tokensIn: 0, tokensOut: 0, cost: seconds / 60 * 0.0043 } };
}
