// Builds src/lib/setup-guide-i18n/<locale>.json from the English guide in src/lib/setup-guide.ts, through
// DeepSeek (DEEPSEEK_API_KEY). Page and button names are taken from messages/<locale>.json so the guide names
// what the person sees. Run after any change to the English guide:  node scripts/translate-setup-guide.cjs [locale...]
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/lib/setup-guide.ts'), 'utf8');
const body = src.slice(src.indexOf('export const GUIDE'), src.indexOf('const OVERLAYS'));
const GUIDE = new Function(`${body.replace('export const GUIDE: GuideSection[] =', 'return').replace(/;\s*$/, '')}`)();
const LANG = { de: 'German', bn: 'Bangla', zh: 'Simplified Chinese', vi: 'Vietnamese', es: 'Spanish', ja: 'Japanese' };
const en = require('../messages/en.json');
const get = (o, k) => k.split('.').reduce((a, b) => (a == null ? a : a[b]), o);
const KEYS = [...Object.keys(en.nav).map((k) => `nav.${k}`), 'settings.names.title', 'settings.names.save', 'agents.tree.open', 'agents.tree.soulCompany', 'agents.desks.title', 'agents.desks.add', 'agents.desks.save', 'agents.desks.ceilings', 'settings.support', 'help.title', 'roles.owner', 'roles.manager', 'roles.merchandiser', 'roles.viewer', 'roles.partner', 'queue.title', 'styles.startFromTechPack'];
(async () => {
  for (const l of (process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LANG))) {
    const m = require(`../messages/${l}.json`);
    const gloss = KEYS.map((k) => [get(en, k), get(m, k)]).filter(([a, b]) => typeof a === 'string' && typeof b === 'string' && a !== b).map(([a, b]) => `${a} = ${b}`).join('\n');
    const input = Object.fromEntries(GUIDE.map((g) => [g.id, { title: g.title, what: g.what, who: g.who, steps: g.steps, outcome: g.outcome }]));
    const sys = `You translate a set-up guide for a merchandising software product (garment sourcing) from English into ${LANG[l]}. The readers are company owners and managers, not engineers: plain, polite, natural ${LANG[l]}, short sentences. Return ONLY JSON with exactly the same keys and the same number of steps in each section. Keep "{agent}" exactly as written. Keep unchanged: VIA Labs, VIA Merch, Gmail, Microsoft 365, Google Drive, Sheets, WhatsApp Business, Zalo, WeChat, MCP, ESG, PO, QC, L0, L1, L2, L3, and "Ask" when it names the Ask panel. No dashes used as punctuation. Where the text names a page, card or button of the product, use the product's own ${LANG[l]} label from this list (English = ${LANG[l]}):\n${gloss}`;
    const res = await fetch('https://api.deepseek.com/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.DEEPSEEK_API_KEY || 'sk-proxy'}` }, body: JSON.stringify({ model: 'deepseek-chat', temperature: 0.2, max_tokens: 8000, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify(input) }] }) });
    if (!res.ok) throw new Error(`${l}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    const out = JSON.parse((await res.json()).choices[0].message.content);
    for (const g of GUIDE) { const x = out[g.id]; if (!x || !Array.isArray(x.steps) || x.steps.length !== g.steps.length || !x.title || !x.what || !x.who || !x.outcome) throw new Error(`${l}: section ${g.id} does not line up`); if (JSON.stringify(g).includes('{agent}') !== JSON.stringify(x).includes('{agent}')) throw new Error(`${l}: {agent} lost in ${g.id}`); }
    fs.writeFileSync(path.join(__dirname, `../src/lib/setup-guide-i18n/${l}.json`), JSON.stringify(Object.fromEntries(GUIDE.map((g) => [g.id, out[g.id]])), null, 2) + '\n');
    console.log(l, 'ok');
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
