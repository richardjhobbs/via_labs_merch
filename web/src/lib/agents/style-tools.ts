// Development track tools: styles, tech pack versions and the style file. Read-only except nothing:
// sample decisions, tech pack confirmation and style status are a person's actions in the workspace, so
// the agent has no tool that writes them. Drafting to a party goes through queue_draft with `style`.
import { marketSeries, latestCounters } from '@/lib/costing/market-db';
import { MARKET_KINDS, figure, relevant, standing } from '@/lib/costing/market';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { supabaseAdmin } from '@/lib/supabase/server';
import { listStyles, styleByCode, getStyle, styleBrief, styleFile, styleSignals } from '@/lib/styles';
import { customerPrecedent } from '@/lib/assess-job';
import { styleRecords, techPackVersions, diffTechPack, isTechPack, type RecordParsed, type TechPack } from '@/lib/records';
import { listSamples, listMaterials, listDevMilestones, sampleState } from '@/lib/samples';
import { computeDevPath } from '@/lib/dev-path';
import { isoOf } from '@/lib/core/path';
import { actorOf, channelOf, gateTagOf } from './tools';
import { partyByRef, type AgentCtx } from './tools';
import { customerRules } from './learning';
import { buildUp } from '@/lib/costing/calc';
import { review } from '@/lib/costing/quote';
import { listCm, libraryRows } from '@/lib/costing/library-db';
import { crossRef } from '@/lib/costing/library';
import { COSTING_ROLES, allSheets, askedTargets, quoteCols, quoteLines, quoteTotals, sheetLines } from '@/lib/costing/load';

const brief = (s: Awaited<ReturnType<typeof listStyles>>[number]) => ({ id: s.id, code: s.code, name: s.name, season: s.season, category: s.category, status: s.status, customer: s.customer?.name, target_price: s.target_price, currency: s.currency, target_delivery: s.target_delivery, plm_ref: s.plm_ref, updated_at: s.updated_at });

export function styleTools(ctx: AgentCtx, wrap: <I, O>(name: string, fn: (i: I) => Promise<O>) => (i: I) => Promise<string>) {
  const sb = supabaseAdmin(), T = ctx.tenantId;
  // Every tool that takes a style goes through here: a style of a customer outside the person's scope is not found
  // (scope audit, 9 Dec 2026). get_style keeps its own clearer message.
  const find = async (ref: string) => (/^[0-9a-f-]{36}$/i.test(ref.trim()) ? getStyle(T, ref.trim(), sb) : styleByCode(T, ref, sb));
  const mine = (customerId?: string | null) => !ctx.scope || !customerId || ctx.scope.includes(customerId);
  const resolve = async (ref: string) => { const s = await find(ref); return s && mine(s.customer?.id) ? s : null; };

  const search_styles = betaZodTool({
    name: 'search_styles',
    description: 'Development track: list styles in development with customer, season, status (brief, developing, sampling, costing, adopted, handed_over, dropped), the latest confirmed tech pack version and records awaiting a check. Filter by free text, customer, season or status.',
    inputSchema: z.object({ query: z.string().optional().describe('style code, name or description text'), customer: z.string().optional(), season: z.string().optional(), status: z.string().optional() }),
    run: wrap('search_styles', async (a) => {
      let L = await listStyles(T, { customers: ctx.scope, status: a.status, season: a.season }, sb);
      const q = (a.query || '').toLowerCase();
      if (q) L = L.filter((s) => `${s.code} ${s.name || ''} ${s.description || ''} ${s.category || ''}`.toLowerCase().includes(q));
      if (a.customer) { const p = await partyByRef(T, a.customer); L = L.filter((s) => s.customer?.id === p?.id || (s.customer?.name || '').toLowerCase().includes(a.customer!.toLowerCase())); }
      L = L.slice(0, 40);
      const sig = await styleSignals(T, L.map((s) => s.id), sb);
      return L.map((s) => ({ ...brief(s), tech_pack_version: sig.get(s.id)?.techPack?.version ?? null, records_awaiting_check: sig.get(s.id)?.pending ?? 0 }));
    }),
  });

  const get_style = betaZodTool({
    name: 'get_style',
    description: 'Development track: one style in full: the record, the latest confirmed tech pack (fabric, BOM, colourways, points of measure with tolerances, construction notes, labelling, packaging, testing), every tech pack version, the latest confirmed costing (quoted price against the target, cost lines, validity), and other records (briefs, photos, 3D files, comments from the customer portal) with whether a person has confirmed them, awaiting_check: the newest tech pack, spec or BOM that was read but not yet confirmed by a person (say so whenever you quote it), materials_against_library (owners, managers and merchandisers in chat): each material of that reading against the company materials library, approved quality, on file without approval, possible match or new, for the person in the workspace and never as a statement to a customer or supplier unless it says approved, and open_questions: what the assessment of its tech packs found missing, unclear or contradictory and is still open or asked of the customer (a person sends, answers or dismisses these on the record page; you may quote them, never mark them answered; customer_reply_unchecked on one is what VIA read from the customer\'s reply and no person has confirmed yet), and clarifications: the answers a person has confirmed, which stand beside the tech pack and complete it.',
    inputSchema: z.object({ style: z.string().describe('style code as the customer writes it, or the style id') }),
    run: wrap('get_style', async ({ style }) => {
      const s = await find(style);
      if (!s) return { error: `No style matching "${style}"` };
      if (ctx.scope && s.customer && !ctx.scope.includes(s.customer.id)) return { error: 'This style belongs to a customer outside your scope.' };
      const b = await styleBrief(T, s.id);
      if (!b) return { error: 'not found' };
      const tp = b.techPack?.parsed || null;
      // what the assessment found missing or contradictory and nobody has answered yet (migration 0040)
      const { data: qs } = await sb.from('record_findings').select('severity, area, ref, detail, question, status, proposed_answer, proposed_quote').eq('tenant_id', T).eq('style_id', s.id).in('status', ['open', 'asked']).order('created_at').limit(40);
      // what the customer has answered and a person has confirmed: it stands beside the tech pack, which is never rewritten
      const { data: ans } = await sb.from('record_findings').select('area, ref, detail, answer, decided_at').eq('tenant_id', T).eq('style_id', s.id).eq('status', 'answered').order('decided_at').limit(60);
      // the newest reading nobody has confirmed yet: what a person is about to check (never the agreed spec)
      const { data: wait } = await sb.from('records').select('id, kind, filename, parsed, assessment, created_at').eq('tenant_id', T).eq('style_id', s.id).in('kind', ['tech_pack', 'spec', 'bom']).is('confirmed_at', null).eq('read_status', 'done').order('created_at', { ascending: false }).limit(1).maybeSingle();
      const wp = wait && isTechPack(wait.parsed as RecordParsed | null) ? (wait.parsed as TechPack) : null;
      const awaiting_check = wait && wp ? { record_id: wait.id, kind: wait.kind, filename: wait.filename, received: wait.created_at, status: wp.proposed_from ? 'PROPOSED by VIA from the customer\'s brief: every value the brief did not give is our suggestion, not the customer\'s; a person has not confirmed it' : 'read from the document by the model; a person has not confirmed it, so it is not the agreed spec yet', proposed_from_brief: !!wp.proposed_from, label: wp.version_label, date: wp.date, customer: wp.customer, season: wp.season, fabric: wp.fabric_summary, sizes: wp.sizes, colourways: wp.colourways, bom: wp.bom, poms: wp.poms, construction: wp.construction, labelling: wp.labelling, packaging: wp.packaging, testing: wp.testing, notes: wp.notes, assessment: wait.assessment } : null;
      // what this customer's other confirmed tech packs state: the only source the agent may cite an earlier style from
      const customer_precedent = await customerPrecedent(sb, T, s.id, wait?.id || '00000000-0000-0000-0000-000000000000');
      // a costing file's figures and the customer's target price follow the costing rule: chat, owner, manager or merchandiser, never inbound or MCP
      const mayCost = ctx.trigger === 'chat' && !!ctx.userId && COSTING_ROLES.includes(ctx.role || '');
      const c = mayCost ? b.costing?.parsed || null : null;
      const customer_rules = await customerRules(sb, T, s.customer, ctx.scope);
      // the materials of the newest reading against the library, for the roles that read the library, in chat only: no prices here
      const libBom = ctx.trigger === 'chat' && ctx.userId && COSTING_ROLES.includes(ctx.role || '') ? (wait && wp ? wp.bom : tp?.bom) || [] : [];
      const materials_against_library = libBom.length ? crossRef(libBom, await libraryRows(sb, T), s.customer?.id || null).map((r, k) => ({ material: libBom[k].item, quality: r.state === 'approved' ? `approved quality (approved by ${r.source === 'customer' ? 'the customer' : 'us'})` : r.state === 'rejected' ? 'not approved for use' : r.state === 'on_file' ? 'in the library, quality not yet approved by a person' : r.state === 'possible' ? `not matched; may be the same as "${r.row?.item}", a person must say` : 'new: not in the library' })) : undefined;
      return { ...brief(s), ...(customer_rules ? { customer_rules } : {}), ...(materials_against_library ? { materials_against_library } : {}), awaiting_check, customer_precedent, description: s.description, costing: c ? { version: b.costing!.version, label: c.version_label, supplier: c.supplier, currency: c.currency, incoterm: c.incoterm, price: c.price, target_price: s.target_price, total_cost: c.total_cost, materials_total: c.materials_total, labour_total: c.labour_total, margin_pct: c.margin_pct, quantity: c.quantity, moq: c.moq, lead_time: c.lead_time, valid_until: c.valid_until, lines: c.lines, notes: c.notes } : null, tech_pack: tp ? { version: b.techPack!.version, label: tp.version_label, date: tp.date, lang: tp.lang, fabric: tp.fabric_summary, sizes: tp.sizes, colourways: tp.colourways, bom: tp.bom, poms: tp.poms, construction: tp.construction, labelling: tp.labelling, packaging: tp.packaging, testing: tp.testing, notes: tp.notes, translations: Object.keys(tp.translations || {}) } : null, tech_pack_versions: b.techPackVersions, other_records: b.records, open_questions: (qs || []).map((q) => ({ severity: q.severity, area: q.area, about: q.ref, finding: q.detail, question: q.question, status: q.status, ...(q.proposed_answer ? { customer_reply_unchecked: { their_words: q.proposed_quote, read_as: q.proposed_answer, note: 'matched from the customer\'s reply by VIA; a person has not confirmed it, so it is not the answer yet' } } : {}) })), clarifications: (ans || []).map((a) => ({ area: a.area, about: a.ref, point: a.detail, answer: a.answer, confirmed: a.decided_at })) };
    }),
  });

  const get_style_file = betaZodTool({
    name: 'get_style_file',
    description: 'Development track: every conversation on a style with the customer\'s design, tech and buying people, the mills, the sample room and the factory, who said what and when. Use for "where are we with the customer on 2201", "what did the mill say about the swatch".',
    inputSchema: z.object({ style: z.string() }),
    run: wrap('get_style_file', async ({ style }) => {
      const s = await resolve(style);
      if (!s) return { error: `No style matching "${style}"` };
      const file = await styleFile(T, s.id);
      return { style: s.code, customer: s.customer?.name, threads: file.map((t) => ({ party: t.party?.name, kind: t.party?.kind, subject: t.subject, channel: t.channel, summary: t.summary, messages: t.messages.slice(-12) })) };
    }),
  });

  const diff_tech_pack = betaZodTool({
    name: 'diff_tech_pack',
    description: 'Development track: what changed between two confirmed tech pack versions of a style (BOM lines, points of measure and tolerances, colourways, construction notes, fabric, sizes, labelling, packaging, price, delivery). Defaults to the latest version against the one before it.',
    inputSchema: z.object({ style: z.string(), from_version: z.number().int().optional(), to_version: z.number().int().optional() }),
    run: wrap('diff_tech_pack', async (a) => {
      const s = await resolve(a.style);
      if (!s) return { error: `No style matching "${a.style}"` };
      const tps = techPackVersions(await styleRecords(sb, T, s.id));
      if (tps.length < 2 && a.from_version == null) return { error: 'Only one confirmed tech pack version so far.', versions: tps.map((r) => r.version) };
      const to = a.to_version != null ? tps.find((r) => r.version === a.to_version) : tps[0];
      const from = a.from_version != null ? tps.find((r) => r.version === a.from_version) : tps[1];
      if (!to || !from) return { error: 'No such version', versions: tps.map((r) => r.version) };
      return { style: s.code, from: { version: from.version, label: from.parsed?.version_label, confirmed_at: from.confirmed_at }, to: { version: to.version, label: to.parsed?.version_label, confirmed_at: to.confirmed_at }, changes: diffTechPack(from.parsed, to.parsed) };
    }),
  });

  const get_samples = betaZodTool({
    name: 'get_samples',
    description: 'Development track: sample rounds (proto, fit, size set, SMS, PP, lab dip, strike-off...) for one style or across all styles: maker, due, sent with courier and AWB, received, state (planned, overdue, in transit, awaiting a decision, approved, rejected, resubmit), decision and who made it, comments. Decisions are only ever made by a person in the workspace.',
    inputSchema: z.object({ style: z.string().optional().describe('style code or id; omit for every open round'), open_only: z.boolean().optional() }),
    run: wrap('get_samples', async (a) => {
      const st = a.style ? await resolve(a.style) : null;
      if (a.style && !st) return { error: `No style matching "${a.style}"` };
      // across all styles, a person with a customer scope sees only rounds of their customers' styles and orders
      const L = (await listSamples(T, { styleId: st?.id, open: a.open_only }, sb)).filter((x) => !ctx.scope || [x.style?.customer_id, x.order?.customer_id].some((c) => c && ctx.scope!.includes(c)));
      return L.slice(0, 60).map((x) => ({ id: x.id, style: x.style?.code, po: x.order?.po, type: x.type, round: x.round, size: x.size, colourway: x.colourway, maker: x.maker?.name, requested: x.requested_at, due: x.due_at, sent: x.sent_at, courier: x.courier, awb: x.awb, received: x.received_at, state: sampleState(x), decision: x.decision, decided_by: x.decided_by_name, comments: x.comments, note: x.note }));
    }),
  });

  const record_sample_event = betaZodTool({
    name: 'record_sample_event',
    description: 'Development track: record that a sample round was sent (with courier and AWB) or received, or a new due date, when the maker or a person clearly states it. Never records a decision: approvals and rejections are a person\'s action in the workspace.',
    inputSchema: z.object({ sample_id: z.string().describe('id from get_samples'), event: z.enum(['sent', 'received', 'due']), date: z.string().describe('YYYY-MM-DD'), courier: z.string().optional(), awb: z.string().optional(), note: z.string().optional() }),
    run: wrap('record_sample_event', async (a) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date)) return { error: 'date must be YYYY-MM-DD' };
      const { data: smp } = await sb.from('samples').select('id, style_id, type, round, decision, styles(customer_id), orders(customer_id)').eq('tenant_id', T).eq('id', a.sample_id).maybeSingle();
      if (!smp) return { error: 'No such sample round' };
      const own = [(smp.styles as unknown as { customer_id: string | null } | null)?.customer_id, (smp.orders as unknown as { customer_id: string | null } | null)?.customer_id];
      if (ctx.scope && !own.some((c) => c && ctx.scope!.includes(c))) return { error: 'This sample round belongs to a customer outside your scope.' };
      const patch = a.event === 'sent' ? { sent_at: a.date, courier: a.courier || null, awb: a.awb || null } : a.event === 'received' ? { received_at: a.date } : { due_at: a.date };
      const { error } = await sb.from('samples').update({ ...patch, ...(a.note ? { note: a.note.slice(0, 500) } : {}) }).eq('id', smp.id);
      if (error) throw new Error(error.message);
      await sb.rpc('ledger_append', { p_tenant: T, p_channel: channelOf(ctx), p_actor: actorOf(ctx), p_actor_user: ctx.userId, p_counterparty: null, p_stream: 'Sample schedule', p_order: null, p_what: `${smp.type} round ${smp.round} ${a.event === 'due' ? 'due date' : a.event} ${a.date}${a.courier ? ` ${a.courier} ${a.awb || ''}` : ''}${a.note ? ` (${a.note})` : ''}`, p_gate: gateTagOf(ctx), p_gated: false, p_ref: { sample_id: smp.id, event: a.event, date: a.date }, p_track: 'development', p_style: smp.style_id });
      return { ok: true, sample_id: smp.id, event: a.event, date: a.date };
    }),
  });

  const get_materials = betaZodTool({
    name: 'get_materials',
    description: 'Development track: the bill of materials of a style with sourcing status per line (to source, swatch requested, swatch received, lab dip pending, approved, rejected), supplier, MOQ, lead time and price.',
    inputSchema: z.object({ style: z.string() }),
    run: wrap('get_materials', async ({ style }) => {
      const st = await resolve(style);
      if (!st) return { error: `No style matching "${style}"` };
      const L = await listMaterials(T, st.id, sb);
      return L.map((m) => ({ id: m.id, kind: m.kind, item: m.item, description: m.description, composition: m.composition, weight: m.weight, colour: m.colour, placement: m.placement, qty: m.qty, supplier: m.supplier?.name || m.supplier_name, status: m.status, moq: m.moq, lead_days: m.lead_days, price: m.price, currency: m.currency, note: m.note }));
    }),
  });

  const get_schedule = betaZodTool({
    name: 'get_schedule',
    description: 'Development track: the development schedule of a style (brief, tech pack, materials, proto, fits, size set, cost, adoption) with plan, forecast, slip and status per step. The forecast moves when an upstream step slips.',
    inputSchema: z.object({ style: z.string() }),
    run: wrap('get_schedule', async ({ style }) => {
      const st = await resolve(style);
      if (!st) return { error: `No style matching "${style}"` };
      const rows = await listDevMilestones(T, st.id, sb);
      if (!rows.length) return { style: st.code, schedule: [], note: 'No schedule yet; a person builds it from the target delivery date on the style page.' };
      return { style: st.code, target_delivery: st.target_delivery, schedule: computeDevPath(rows).map((p) => ({ step: p.label, key: p.key, owner: p.owner, plan: isoOf(p.plan), forecast: isoOf(p.f), actual: p.actual != null ? isoOf(p.actual) : null, status: p.status, slip_days: p.status === 'done' ? 0 : p.slip })) };
    }),
  });

  // Costing (docs/costing.md): read only, chat only, and only for the three roles that may read a sheet. The agent
  // never approves a sheet, sets a price or promises one, and nothing here may be repeated to a customer or supplier.
  const get_costing = betaZodTool({
    name: 'get_costing',
    description: 'Development track: the company\'s own costing of a style for the person you are talking to: the build-up (cost per group, total cost, price at the company margin), each factory quote beside it with what stands out, the CM accepted from factory quotes for the category, each material of the style against the materials library (whether its quality is approved and by whom, us or the customer, and the price on file; the brand library of that customer first), and the quote to the customer with its status (waiting for approval, approved). CONFIDENTIAL to the company: never put our cost, our margin, a factory\'s name or a factory\'s price in a draft to a customer, and never one factory\'s price in a draft to another. You cannot change, confirm or approve a sheet, or set or promise a price: those are a person\'s steps on the style\'s Costing page, and approval is an owner\'s or manager\'s. A quality is approved only when this says so; you never approve one or call a material approved on your own reading: a person does that in the Materials library.',
    inputSchema: z.object({ style: z.string() }),
    run: wrap('get_costing', async ({ style }) => {
      if (ctx.trigger !== 'chat' || !ctx.userId || !COSTING_ROLES.includes(ctx.role || '')) return { error: 'The costing is open only to owners, managers and merchandisers, in the workspace.' };
      const st = await resolve(style);
      if (!st) return { error: `No style matching "${style}"` };
      const sheets = await allSheets(sb, T, st.id);
      const internal = sheets.filter((x) => x.kind === 'internal');
      const ours = internal.find((x) => x.status === 'confirmed' || x.status === 'approved') || internal[0] || null;
      if (!ours && !sheets.length) return { style: st.code, costing: null, note: 'No costing yet. A person starts it on the style page, Open costing.' };
      const fq = sheets.filter((x) => x.kind === 'factory_quote' && x.status === 'confirmed');
      const [lines, ql, askedBy] = await Promise.all([ours ? sheetLines(sb, T, ours.id) : Promise.resolve([]), quoteLines(sb, T, fq.map((x) => x.id)), askedTargets(sb, T, st.id)]);
      const cur = ours?.currency || st.currency, target = st.target_price != null && st.currency === cur ? st.target_price : null;
      const b = ours ? buildUp(lines, ours.rules, { qty: ours.quantity }) : null;
      const r = ours ? review(b, quoteCols(sheets, ql).map((c) => { const a = c.party_id ? askedBy.get(c.party_id) : null; return a ? { ...c, asked: a.target, asked_currency: a.currency } : c; }), ours.rules, cur, { qty: ours.quantity, target }) : null;
      const cq = sheets.find((x) => x.kind === 'customer_quote' && (x.status === 'confirmed' || x.status === 'approved'));
      return {
        style: st.code, currency: cur, target_price: target, confidential: 'For the person in this chat only. Never to a customer or supplier.',
        ours: ours && b ? { version: ours.version, status: ours.status, quantity: ours.quantity, incoterm: ours.incoterm, cost_by_group: b.groups, direct_cost: b.direct, total_cost: b.cost, price_at_company_margin: b.price, company_margin_pct: ours.rules.margin_pct, lines_without_a_price: b.unpriced } : null,
        factory_quotes: (r?.cols || []).map((c) => ({ factory: c.party, version: c.version, currency: c.currency, price: c.price, price_in_our_currency: c.price_ours, target_we_gave_them: c.asked_ours, moq: c.moq, lead_time: c.lead_time, valid_until: c.valid_until, against_ours: c.rows?.filter((x) => x.theirs != null).map((x) => ({ group: x.key, ours: x.ours, theirs: x.theirs, diff: x.diff })) })),
        observations: r?.flags || [],
        accepted_cm_for_this_category: st.category ? (await listCm(sb, T, { category: st.category, status: ['accepted'] })).map((c) => ({ factory: c.party?.name, currency: c.currency, cm_per_piece: c.cm, low: c.low, high: c.high, styles_quoted: c.samples })) : [],
        // each material against the library: is the quality approved, by whom, and the price on file
        materials_library: await (async () => { const rows = await libraryRows(sb, T), mats = (await listMaterials(T, st.id, sb)).filter((m) => !['rejected', 'not_needed'].includes(m.status)); return crossRef(mats, rows, st.customer?.id || null).map((r, k) => ({ material: mats[k].item, quality: r.state === 'approved' ? 'approved quality' : r.state === 'rejected' ? 'quality not approved for use' : r.state === 'on_file' ? 'on file, quality not yet approved' : r.state === 'possible' ? `not matched; may be the same as "${r.row?.item}", a person must say` : 'new: not in the library', approved_by: r.source === 'customer' ? 'the customer' : r.source === 'us' ? 'us' : null, ...(r.row && r.state !== 'possible' && r.row.price != null ? { library_price: r.row.price, currency: r.row.currency, unit: r.row.unit, from: r.row.price_party, date: r.row.price_at?.slice(0, 10) || null } : {}), brand_library: r.brand })); })(),
        // where each factory stands against the counter a person set. The limit's figure is never given here.
        negotiation: await (async () => { const cs = await latestCounters(sb, T, st.id); return (r?.cols || []).filter((c) => c.party_id && cs.has(c.party_id)).map((c) => { const k = cs.get(c.party_id!)!, same = k.currency === c.currency; return { factory: c.party, our_target_stated_to_them: k.counter, currency: k.currency, countered_on: k.created_at.slice(0, 10), set_by: k.created_by_name, their_latest_price: c.price, against_the_limit_a_person_set: !same ? 'not comparable: another currency' : { met: 'at or below our target', within: 'above our target but within the limit a person set: tell the person, who decides; never tell the factory', over: 'above the limit a person set', none: 'no price' }[standing(c.price, k)] }; }); })(),
        negotiation_rule: 'A counter to a factory states only the target a person set (our_target_stated_to_them) or the target we gave them. You are not given the limit and never state, hint at or guess one. You never accept, agree or concede a price, and never say a price is acceptable: a person decides. A person drafts a counter on the Costing page, Review and quote, card "Counter a factory\'s price".',
        quote_to_customer: cq ? { version: cq.version, status: cq.status === 'approved' ? 'approved' : 'waiting for an owner or manager to approve', ...quoteTotals(cq), incoterm: cq.incoterm, quantity: cq.quantity, approved_by: cq.approved_by_name } : null,
      };
    }),
  });

  const get_market_reference = betaZodTool({
    name: 'get_market_reference',
    description: 'Development track: published market references VIA Labs keeps for every company: fibre, yarn and fabric prices, wages, exchange rates, freight, energy, duty and country notes, each with its date and source, from public or licensed sources. They are NOT any supplier\'s or company\'s price and say nothing about what a factory should charge: use them as background and always give the date and the source with a figure. Never work out a cost, margin or price from them. Pass style to get those that bear on that style, or kind, country (ISO code) or words to search. An empty answer means none is published for that: say so, never supply a figure from your own knowledge as if it were a reference.',
    inputSchema: z.object({ style: z.string().optional(), kind: z.enum(MARKET_KINDS).optional(), country: z.string().optional().describe('ISO two-letter country code'), words: z.string().optional().describe('material or series words, e.g. cotton yarn') }),
    run: wrap('get_market_reference', async (a) => {
      if (ctx.trigger !== 'chat' || !ctx.userId || !COSTING_ROLES.includes(ctx.role || '')) return { error: 'Market references are open to owners, managers and merchandisers, in the workspace.' };
      let list = await marketSeries();
      if (!list.length) return { references: [], note: 'No market reference is published yet.' };
      if (a.style) {
        const st = await resolve(a.style);
        if (!st) return { error: `No style matching "${a.style}"` };
        const [mats, sheets] = await Promise.all([listMaterials(T, st.id, sb), allSheets(sb, T, st.id)]);
        const fq = sheets.filter((x) => x.kind === 'factory_quote' && x.status === 'confirmed' && x.party_id);
        const { data: ps } = fq.length ? await sb.from('parties').select('country').eq('tenant_id', T).in('id', fq.map((x) => x.party_id)) : { data: [] };
        list = relevant(list, { countries: (ps || []).map((p) => p.country || ''), currencies: [st.currency || '', ...sheets.map((x) => x.currency)], materials: mats.filter((m) => !['rejected', 'not_needed'].includes(m.status)).map((m) => `${m.item} ${m.composition || ''}`) });
      }
      if (a.kind) list = list.filter((x) => x.kind === a.kind);
      if (a.country) list = list.filter((x) => !x.region || x.region === a.country!.toUpperCase());
      if (a.words) { const w = a.words.toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 2); list = list.filter((x) => w.some((k) => `${x.name} ${x.series} ${x.match.join(' ')}`.toLowerCase().includes(k))); }
      return { references: list.slice(0, 40).map((x) => ({ name: x.name, kind: x.kind, country: x.region || 'world', latest: figure(x.latest) || null, note: x.latest.note, date: x.latest.as_of, source: x.latest.source, source_link: x.latest.source_url, before: x.prev ? { value: figure(x.prev), date: x.prev.as_of } : null, change_pct: x.change_pct })), rule: 'Background only, with date and source. Not a supplier\'s price.' };
    }),
  });

  return [search_styles, get_style, get_style_file, diff_tech_pack, get_samples, record_sample_event, get_materials, get_schedule, ...(ctx.trigger === 'chat' && ctx.userId && COSTING_ROLES.includes(ctx.role || '') ? [get_costing, get_market_reference] : [])];
}
