// The agent architecture schematic served at /structure (app/structure/route.ts), behind its password.
// One self-contained HTML document: edit it here. No backticks or dollar-brace inside (String.raw).
export const STRUCTURE_DOC = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VIA Merch agent architecture</title>
<meta name="robots" content="noindex, nofollow">
<script>try{var t=localStorage.getItem('merch_structure_theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t)}catch(e){}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
/* Layout idea: an engineering sheet. Five numbered figures down one wide column; every box is typed by who acts. */
:root{
  --bg:#f5f6f8; --surface:#ffffff; --ink:#161a23; --muted:#596273; --line:#d3d8e2;
  --model:#2748c9; --model-bg:#e8edff;
  --person:#9a5200; --person-bg:#fff0d9;
  --code:#465064; --code-bg:#eceff4;
  --store:#0b7466; --store-bg:#dff4ef;
  --display:'IBM Plex Sans',system-ui,-apple-system,'Segoe UI',sans-serif;
  --body:'IBM Plex Sans',system-ui,-apple-system,'Segoe UI',sans-serif;
  --mono:'IBM Plex Mono',ui-monospace,'SF Mono',Menlo,monospace;
}
@media (prefers-color-scheme: dark){
  :root:not([data-theme="light"]){
    --bg:#0f1218; --surface:#171b25; --ink:#e7eaf1; --muted:#99a2b4; --line:#2d3444;
    --model:#93a8ff; --model-bg:#1b2448;
    --person:#f0b062; --person-bg:#382810;
    --code:#b4bccb; --code-bg:#212736;
    --store:#62d2c1; --store-bg:#11312d;
    color-scheme:dark;
  }
}
:root[data-theme="dark"]{
  --bg:#0f1218; --surface:#171b25; --ink:#e7eaf1; --muted:#99a2b4; --line:#2d3444;
  --model:#93a8ff; --model-bg:#1b2448;
  --person:#f0b062; --person-bg:#382810;
  --code:#b4bccb; --code-bg:#212736;
  --store:#62d2c1; --store-bg:#11312d;
  color-scheme:dark;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
@media (prefers-reduced-motion: reduce){html{scroll-behavior:auto}}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--body);font-size:15px;line-height:1.5}
.wrap{max-width:1240px;margin:0 auto;padding:28px 24px 64px;display:flex;flex-direction:column;gap:28px}
header h1{font-family:var(--display);font-size:30px;line-height:1.15;margin:0 0 8px;font-weight:700;letter-spacing:-0.01em;text-wrap:balance}
header p{margin:0;color:var(--muted);max-width:72ch}
.eyebrow{font-family:var(--mono);font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:10px}
.legend{display:flex;flex-wrap:wrap;gap:8px 10px;margin-top:16px;align-items:center}
.key{display:inline-flex;align-items:center;gap:7px;font-size:13px;padding:5px 10px;border-radius:6px;border:1.5px solid;font-weight:500}
.key.m,.chip.m,.box.m{background:var(--model-bg);border-color:var(--model);color:var(--ink)}
.key.p,.chip.p,.box.p{background:var(--person-bg);border-color:var(--person);color:var(--ink)}
.key.c,.chip.c,.box.c{background:var(--code-bg);border-color:var(--code);color:var(--ink)}
.key.s,.chip.s,.box.s{background:var(--store-bg);border-color:var(--store);border-style:dashed;color:var(--ink)}
nav{display:flex;flex-wrap:wrap;gap:8px}
nav a{font-size:13px;color:var(--ink);text-decoration:none;border:1px solid var(--line);background:var(--surface);padding:6px 12px;border-radius:6px}
nav a:hover{border-color:var(--model)}
nav button{font:inherit;font-size:13px;font-weight:500;color:var(--ink);border:1px solid var(--line);background:var(--surface);padding:6px 12px;border-radius:6px;cursor:pointer;margin-left:auto}
nav button:hover{border-color:var(--model)}
nav button:focus-visible{outline:2px solid var(--model);outline-offset:2px}
nav a:focus-visible{outline:2px solid var(--model);outline-offset:2px}
section{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:22px 22px 20px;display:flex;flex-direction:column;gap:14px}
section h2{font-family:var(--display);font-size:20px;margin:0;font-weight:600;text-wrap:balance}
.num{font-family:var(--mono);font-size:12px;color:var(--muted);letter-spacing:.06em}
.lede{margin:0;color:var(--muted);max-width:86ch}
figure{margin:0}
figcaption{color:var(--muted);font-size:13px;margin-top:10px;max-width:96ch}
.scroll{overflow-x:auto}
svg{display:block;width:100%;height:auto;min-width:820px;color:var(--ink);font-family:var(--body)}
/* SVG node classes */
.n-m{fill:var(--model-bg);stroke:var(--model);stroke-width:1.5}
.n-p{fill:var(--person-bg);stroke:var(--person);stroke-width:1.5}
.n-c{fill:var(--code-bg);stroke:var(--code);stroke-width:1.5}
.n-s{fill:var(--store-bg);stroke:var(--store);stroke-width:1.5;stroke-dasharray:5 4}
.n-g{fill:none;stroke:var(--line);stroke-width:1.5}
.tl{font-family:var(--mono);font-size:10.5px;letter-spacing:.08em;fill:var(--muted)}
.th{font-size:14.5px;font-weight:600;fill:var(--ink)}
.t{font-size:12.5px;fill:var(--ink)}
.ts{font-size:11.5px;fill:var(--muted)}
.wire{stroke:var(--ink);stroke-width:1.4;fill:none}
.wire.h{stroke:var(--person);stroke-dasharray:6 4}
.ah{fill:var(--ink)}
.ahp{fill:var(--person)}
/* HTML pipeline */
.pipe{display:grid;grid-template-columns:1fr 26px 1.15fr 26px 1.2fr 26px 1fr 26px 1.35fr;gap:0;align-items:stretch}
.col{display:flex;flex-direction:column;gap:8px;min-width:0}
.col>.h{font-family:var(--mono);font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);min-height:30px}
.box{border:1.5px solid;border-radius:7px;padding:9px 11px;font-size:13px;line-height:1.38}
.box b{display:block;font-weight:600;font-size:13.5px}
.box span{color:var(--muted);font-size:12.2px}
.grow{flex:1}
.arr{display:flex;align-items:center;justify-content:center;padding-top:30px}
.arr i,.to{display:block;width:14px;height:10px;flex:none;background:var(--muted);clip-path:polygon(0 38%,58% 38%,58% 0,100% 50%,58% 100%,58% 62%,0 62%)}
.under{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
@media (max-width:980px){
  .pipe{grid-template-columns:1fr}
  .arr{padding:6px 0}
  .arr i{transform:rotate(90deg)}
  .col>.h{min-height:0}
  .under{grid-template-columns:1fr}
}
/* gate table */
.two{display:grid;grid-template-columns:1.05fr 1fr;gap:18px}
@media (max-width:900px){.two{grid-template-columns:1fr}}
table{border-collapse:collapse;width:100%;font-size:13.5px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-family:var(--mono);font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:500}
td.lv{font-family:var(--mono);font-weight:600;white-space:nowrap}
.formula{font-family:var(--mono);font-size:13px;background:var(--code-bg);border:1.5px solid var(--code);border-radius:7px;padding:12px 14px;line-height:1.6}
ul.tight{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:13.5px}
/* tab flows */
.tabs{display:flex;flex-direction:column}
.row{display:grid;grid-template-columns:190px 1fr;gap:14px;padding:12px 0;border-top:1px solid var(--line);align-items:start}
.row:first-child{border-top:0}
.row h3{margin:0;font-size:14.5px;font-weight:600}
.row h3 small{display:block;font-family:var(--mono);font-size:10.5px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);font-weight:500;margin-top:3px}
.chain{display:flex;flex-wrap:wrap;gap:7px;align-items:center}
.chip{border:1.5px solid;border-radius:6px;padding:5px 9px;font-size:12.6px;line-height:1.35;max-width:205px}
@media (max-width:720px){.row{grid-template-columns:1fr;gap:8px}}
.never{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:8px}
.never div{border:1px solid var(--line);border-radius:7px;padding:9px 11px;font-size:13.2px}
.never div::before{content:"No tool to ";font-family:var(--mono);font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);display:block;margin-bottom:2px}
footer{color:var(--muted);font-size:12.5px}
</style>
</head>
<body>
<div class="wrap">

<header>
  <div class="eyebrow">VIA Merch · system schematic · December 2026</div>
  <h1>How the agents are built and where a person decides</h1>
  <p>One named agent per company, layered over desks and purchase orders. Every box below is typed by who acts, so you can see at each step whether a model, plain code or a person is doing the work.</p>
  <div class="legend" aria-label="Legend">
    <span class="key m">Model call</span>
    <span class="key c">Plain code, no model</span>
    <span class="key p">Person decides</span>
    <span class="key s">Store or memory</span>
  </div>
</header>

<nav aria-label="Figures">
  <a href="#layers">1 Agent layers</a>
  <a href="#models">2 Model profiles</a>
  <a href="#harness">3 The harness</a>
  <a href="#run">4 One agent run</a>
  <a href="#gates">5 Who may approve</a>
  <a href="#inbound">6 Inbound message</a>
  <a href="#tab-flows">7 Tab by tab</a>
  <a href="#limits">8 What the agent cannot do</a>
  <button type="button" id="theme" aria-label="Switch between day and night view">Night view</button>
</nav>

<!-- 1 -->
<section id="layers">
  <div class="num">FIGURE 1</div>
  <h2>Agent layers: one agent people talk to, with layers under it</h2>
  <p class="lede">Desk and order agents are layers of the company agent, not separate assistants. Development has no agent per style: the company agent works on the style, fed by single-purpose model passes. Production has a per-PO agent with its own memory.</p>
  <figure>
    <div class="scroll">
    <svg viewBox="0 0 1120 580" role="img" aria-label="The company agent sits above two branches. On the development branch, on the left, the same company agent works per style, reading the results of four specialist model passes. A person hands a style over to a purchase order. On the production branch, on the right, desk agents group orders and each open purchase order has an order agent that keeps a cited brief.">
      <defs>
        <marker id="a1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ah"/></marker>
        <marker id="a2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ahp"/></marker>
      </defs>

      <!-- company agent -->
      <rect class="n-m" x="330" y="20" width="460" height="108" rx="8"/>
      <text class="tl" x="350" y="44">COMPANY AGENT · LAYER "MANAGER"</text>
      <text class="th" x="350" y="66">One named agent per company</text>
      <text class="t" x="350" y="87">Claude Sonnet 5.5 tool loop. The only agent people talk to.</text>
      <text class="ts" x="350" y="108">Holds: soul, confirmed lessons, morning brief, capacity decisions</text>

      <rect class="n-p" x="830" y="48" width="240" height="52" rx="8"/>
      <text class="tl" x="846" y="68">ANSWERS TO</text>
      <text class="t" x="846" y="87">Owners and managers</text>
      <path class="wire" d="M790,74 H830"/>

      <!-- branch headings -->
      <text class="tl" x="60" y="186">DEVELOP · BEFORE A PO EXISTS</text>
      <text class="tl" x="620" y="186">PRODUCE · FROM THE PO ON</text>

      <!-- connectors from company -->
      <path class="wire" d="M470,128 V158 H280 V198" marker-end="url(#a1)"/>
      <text class="ts" x="458" y="152" text-anchor="end">same agent, development prompt and tools</text>
      <path class="wire" d="M650,128 V158 H840 V198" marker-start="url(#a1)" marker-end="url(#a1)"/>
      <text class="ts" x="662" y="152">instructions down, escalations up</text>

      <!-- development -->
      <rect class="n-m" x="60" y="200" width="440" height="108" rx="8"/>
      <text class="tl" x="80" y="224">COMPANY AGENT ON A STYLE</text>
      <text class="th" x="80" y="246">No agent per style. The style is the anchor</text>
      <text class="t" x="80" y="267">Reads tech packs, samples, materials, schedule, costing</text>
      <text class="ts" x="80" y="288">Records dates only. Never a decision, a price or an approval</text>

      <path class="wire" d="M280,358 V310" marker-end="url(#a1)"/>
      <text class="ts" x="292" y="338">reads their results</text>

      <rect class="n-g" x="60" y="360" width="440" height="108" rx="8"/>
      <text class="tl" x="80" y="382">SPECIALIST PASSES</text>
      <text class="ts" x="216" y="382">one model call each, fired by a DB trigger</text>
      <rect class="n-m" x="72" y="396" width="98" height="58" rx="6"/>
      <text class="t" x="121" y="420" text-anchor="middle" font-weight="600">Read</text>
      <text class="ts" x="121" y="438" text-anchor="middle">file to fields</text>
      <rect class="n-m" x="178" y="396" width="98" height="58" rx="6"/>
      <text class="t" x="227" y="420" text-anchor="middle" font-weight="600">Assess</text>
      <text class="ts" x="227" y="438" text-anchor="middle">rules + 1 pass</text>
      <rect class="n-m" x="284" y="396" width="98" height="58" rx="6"/>
      <text class="t" x="333" y="420" text-anchor="middle" font-weight="600">Develop</text>
      <text class="ts" x="333" y="438" text-anchor="middle">brief to pack</text>
      <rect class="n-m" x="390" y="396" width="98" height="58" rx="6"/>
      <text class="t" x="439" y="420" text-anchor="middle" font-weight="600">Answers</text>
      <text class="ts" x="439" y="438" text-anchor="middle">from replies</text>

      <path class="wire" d="M280,468 V498" marker-end="url(#a1)"/>
      <rect class="n-s" x="60" y="500" width="440" height="56" rx="8"/>
      <text class="tl" x="80" y="522">RECORDS · RECORD_FINDINGS</text>
      <text class="t" x="80" y="542">A reading is unconfirmed until a person confirms it.</text>

      <!-- desk -->
      <rect class="n-m" x="620" y="200" width="440" height="108" rx="8"/>
      <text class="tl" x="640" y="224">DESK AGENTS · LAYER "DESK"</text>
      <text class="th" x="640" y="246">One per desk, for a senior merchandiser</text>
      <text class="t" x="640" y="267">Orders join by rule: customer, supplier, category or list</text>
      <text class="ts" x="640" y="288">Holds: desk brief, desk lessons, an approval ceiling per stream</text>

      <path class="wire" d="M840,308 V358" marker-start="url(#a1)" marker-end="url(#a1)"/>
      <text class="ts" x="852" y="330">briefs and open decisions up,</text>
      <text class="ts" x="852" y="345">instructions down</text>

      <!-- order -->
      <rect class="n-m" x="620" y="360" width="440" height="108" rx="8"/>
      <text class="tl" x="640" y="384">ORDER AGENTS · LAYER "ORDER"</text>
      <text class="th" x="640" y="406">One per open PO, for its merchandiser</text>
      <text class="t" x="640" y="427">Claude Haiku 5.5. Rebuilds the order brief after every event</text>
      <text class="ts" x="640" y="448">A fact with no cited message, ledger row, draft or milestone is dropped</text>

      <path class="wire" d="M840,468 V498" marker-end="url(#a1)"/>
      <rect class="n-s" x="620" y="500" width="440" height="56" rx="8"/>
      <text class="tl" x="640" y="522">AGENT_MEMORY</text>
      <text class="t" x="640" y="542">Each brief is a new version. Nothing is overwritten.</text>

      <!-- handover -->
      <path class="wire h" d="M500,528 H618" marker-end="url(#a2)"/>
      <text class="ts" x="560" y="518" text-anchor="middle">handover to a PO,</text>
      <text class="ts" x="560" y="548" text-anchor="middle">by a person</text>
    </svg>
    </div>
    <figcaption>Model names shown are the standard profile; figure 2 shows the China profile. An order joins the desk whose rule matches it, else it reports straight to the company agent. A company can run one agent per track, otherwise the same agent runs both with a different prompt, tool list and gates. Two further agents sit outside the workspace and read none of this: the support desk agent and VIA Labs' own monitor, which sees counts and flags only.</figcaption>
  </figure>
</section>

<!-- models -->
<section id="models">
  <div class="num">FIGURE 2</div>
  <h2>Model profiles: one harness, a model set per region</h2>
  <p class="lede">Claude is not offered to companies in mainland China or Hong Kong, so the model is a setting of the company, not part of the design. Tools, gates, scopes, ledger and row-level security are the same under either profile. Every model call goes through one module, so a provider is an adapter.</p>
  <figure>
    <div class="scroll">
    <svg viewBox="0 0 1120 400" role="img" aria-label="One harness of tools, gates, scopes, ledger and row-level security sits above a single model module. The module routes to one of two profiles: the standard profile on Claude Sonnet and Haiku, or the China profile on DeepSeek today, with Qwen and other Chinese models as candidates. The China profile never falls back to Claude.">
      <defs>
        <marker id="c1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="ah"/></marker>
      </defs>
      <rect class="n-c" x="60" y="20" width="1000" height="64" rx="8"/>
      <text class="tl" x="80" y="44">HARNESS · IDENTICAL FOR EVERY COMPANY</text>
      <text class="t" x="80" y="66">Tool list and tool code, gates and caps, the four scopes, approval queue, ledger, row-level security, run and cost log</text>

      <path class="wire" d="M560,84 V110" marker-end="url(#c1)"/>
      <rect class="n-c" x="360" y="112" width="400" height="56" rx="8"/>
      <text class="tl" x="380" y="134">ONE MODEL MODULE · PROVIDER ADAPTER</text>
      <text class="t" x="380" y="154">Profile fixed per company. Usage recorded per provider.</text>

      <path class="wire" d="M460,168 V190 H280 V216" marker-end="url(#c1)"/>
      <path class="wire" d="M660,168 V190 H840 V216" marker-end="url(#c1)"/>

      <!-- standard -->
      <rect class="n-g" x="60" y="218" width="440" height="162" rx="8"/>
      <text class="tl" x="80" y="242">STANDARD PROFILE · OUTSIDE CHINA</text>
      <rect class="n-m" x="76" y="256" width="200" height="56" rx="6"/>
      <text class="t" x="90" y="279" font-weight="600">Claude Sonnet 5.5</text>
      <text class="ts" x="90" y="297">agent loop, drafting</text>
      <rect class="n-m" x="284" y="256" width="200" height="56" rx="6"/>
      <text class="t" x="298" y="279" font-weight="600">Claude Haiku 5.5</text>
      <text class="ts" x="298" y="297">reading files, order briefs</text>
      <text class="ts" x="80" y="340">Translation and the support desk already run on DeepSeek,</text>
      <text class="ts" x="80" y="356">through its own tool loop in the same module.</text>

      <!-- china -->
      <rect class="n-g" x="620" y="218" width="440" height="162" rx="8"/>
      <text class="tl" x="640" y="242">CHINA PROFILE · MAINLAND AND HONG KONG</text>
      <rect class="n-m" x="636" y="256" width="130" height="56" rx="6"/>
      <text class="t" x="648" y="279" font-weight="600">DeepSeek</text>
      <text class="ts" x="648" y="297">running today</text>
      <rect class="n-m" x="774" y="256" width="130" height="56" rx="6" stroke-dasharray="5 4"/>
      <text class="t" x="786" y="279" font-weight="600">Qwen</text>
      <text class="ts" x="786" y="297">Alibaba, planned</text>
      <rect class="n-m" x="912" y="256" width="134" height="56" rx="6" stroke-dasharray="5 4"/>
      <text class="t" x="924" y="279" font-weight="600">GLM, Kimi, Doubao</text>
      <text class="ts" x="924" y="297">candidates to test</text>
      <text class="ts" x="640" y="340">Never falls back to Claude: a missing key stops the call.</text>
      <text class="ts" x="640" y="356">OpenAI-compatible tool calling, so one adapter serves them.</text>
    </svg>
    </div>
    <figcaption>Solid boxes run in production today, dashed boxes do not. The China profile already serves the public WIP fixer for visitors from mainland China, Hong Kong and Macau, and DeepSeek already drives a full tool loop on the support desk. Moving the workspace agent onto it is the remaining step: a prompt per profile and one evaluation set run on both models before a company goes live. The model for a customer is chosen on that evaluation and on where the customer needs its data hosted.</figcaption>
  </figure>
</section>

<!-- harness -->
<section id="harness">
  <div class="num">FIGURE 3</div>
  <h2>The harness: control sits outside the model</h2>
  <p class="lede">Our own harness, built directly on the model providers' interfaces, with no agent framework in between. The model is the smallest part and the only replaceable one. Each ring around it is ordinary code or the database, and each one limits what the ring inside it can do.</p>
  <figure>
    <div class="scroll">
    <svg viewBox="0 0 1120 392" role="img" aria-label="Nested layers. The model sits at the centre inside a thin loop. Around the loop are typed tools, then an authority layer where a coded gate and people decide, then the database, which isolates each company and keeps the ledger. Work enters from chat, messages, schedules and a customer's own agent, and only approved actions leave.">
      <defs>
        <marker id="d1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="ah"/></marker>
      </defs>
      <!-- in -->
      <rect class="n-g" x="16" y="140" width="150" height="112" rx="8"/>
      <text class="tl" x="30" y="162">WORK COMES IN</text>
      <text class="ts" x="30" y="184">A person in chat</text>
      <text class="ts" x="30" y="201">A message from a party</text>
      <text class="ts" x="30" y="218">A scheduled pass</text>
      <text class="ts" x="30" y="235">A customer's own agent</text>
      <path class="wire" d="M166,196 H198" marker-end="url(#d1)"/>

      <!-- rings -->
      <rect class="n-s" x="200" y="16" width="720" height="360" rx="10"/>
      <text class="tl" x="220" y="40">DATABASE</text>
      <text class="t" x="310" y="40">Every row belongs to one company. Append-only ledger. Versioned memory.</text>

      <rect class="n-p" x="236" y="60" width="648" height="286" rx="9"/>
      <text class="tl" x="256" y="84">AUTHORITY</text>
      <text class="t" x="346" y="84">A coded gate decides who may approve. Capped subjects go to a person.</text>

      <rect class="n-c" x="272" y="104" width="576" height="214" rx="8"/>
      <text class="tl" x="292" y="128">TYPED TOOLS</text>
      <text class="t" x="394" y="128">The model's only way to read or write. Scoped to the person.</text>

      <rect class="n-c" x="308" y="148" width="504" height="144" rx="7"/>
      <text class="tl" x="328" y="172">THIN LOOP</text>
      <text class="t" x="328" y="198">Bounded steps</text>
      <text class="t" x="328" y="220">Outputs checked against a schema</text>
      <text class="t" x="328" y="242">Every run logged and costed</text>
      <text class="t" x="328" y="264">Outside content treated as data</text>

      <rect class="n-m" x="600" y="178" width="192" height="88" rx="7"/>
      <text class="tl" x="616" y="202">MODEL</text>
      <text class="th" x="616" y="226">Replaceable</text>
      <text class="ts" x="616" y="246">Claude, or a Chinese model</text>

      <!-- out -->
      <path class="wire" d="M920,196 H952" marker-end="url(#d1)"/>
      <rect class="n-g" x="954" y="140" width="150" height="112" rx="8"/>
      <text class="tl" x="968" y="162">WHAT GOES OUT</text>
      <text class="ts" x="968" y="184">A draft for approval</text>
      <text class="ts" x="968" y="201">A recorded date</text>
      <text class="ts" x="968" y="218">A message, once a gate</text>
      <text class="ts" x="968" y="235">or a person approved it</text>
    </svg>
    </div>
    <figcaption>A model that misbehaves can only call the tools it was given, a tool can only act inside the authority it was granted, and nothing leaves the company's own rows. The same tools are offered to a customer's own agent over MCP, under the same rings.</figcaption>
  </figure>
</section>

<!-- 2 -->
<section id="run">
  <div class="num">FIGURE 4</div>
  <h2>One agent run, from trigger to sent message</h2>
  <p class="lede">Every run goes through the same loop in one file. What changes is the trigger, the scopes loaded into the prompt and the tools on the list.</p>
  <figure>
    <div class="pipe">
      <div class="col">
        <div class="h">Trigger</div>
        <div class="box p"><b>Chat</b><span>a signed-in person, any page</span></div>
        <div class="box c"><b>Inbound</b><span>a message from a channel</span></div>
        <div class="box c"><b>Schedule</b><span>hourly pass: exceptions, due milestones, compliance</span></div>
        <div class="box c"><b>MCP</b><span>a member's own agent, personal token</span></div>
      </div>
      <div class="arr"><i></i></div>
      <div class="col">
        <div class="h">Prompt, built from four scopes</div>
        <div class="box c"><b>Platform rules</b><span>written in code, same for every company, changed only by a commit</span></div>
        <div class="box s"><b>Company</b><span>the agent's soul, confirmed lessons, library</span></div>
        <div class="box s"><b>Customer</b><span>that customer's rules, only when the run is about them</span></div>
        <div class="box s"><b>Desk</b><span>lessons for the desk the person runs</span></div>
      </div>
      <div class="arr"><i></i></div>
      <div class="col">
        <div class="h">Tool loop</div>
        <div class="box m"><b>Main model of the profile</b><span>Claude Sonnet 5.5, or the China profile's model (figure 2). Up to 10 tool iterations. System prompt and growing history are prompt cached.</span></div>
        <div class="box c"><b>Tools</b><span>service role, fixed to one tenant. The person's customer scope is enforced inside each tool. Tool list depends on trigger, role, track and add-ons.</span></div>
      </div>
      <div class="arr"><i></i></div>
      <div class="col">
        <div class="h">What a run can produce</div>
        <div class="box m"><b>A draft, Q-n</b><span>one open reply per conversation</span></div>
        <div class="box m"><b>A recorded date</b><span>a milestone or sample event a party stated</span></div>
        <div class="box m"><b>A screen, opened filled in</b><span>when the step is the person's</span></div>
        <div class="box m"><b>A proposed lesson</b><span>chat only</span></div>
      </div>
      <div class="arr"><i></i></div>
      <div class="col">
        <div class="h">Gate, then send</div>
        <div class="box c"><b>Gate for the draft's stream</b><span>level L0 to L3, see figure 5</span></div>
        <div class="box m"><b>L2 or higher, not capped</b><span>the lowest agent layer allowed approves it</span></div>
        <div class="box p"><b>Otherwise a person</b><span>approval queue. Moves up a layer after 24 working hours.</span></div>
        <div class="box c"><b>Send</b><span>from the mailbox the message came in on, threaded under it</span></div>
      </div>
    </div>
    <div class="under">
      <div class="box s"><b>Ledger</b><span>append-only, written by one database function. Every draft, gate result, decision and send is a row, with the actor as "Agent (for Person)" in chat.</span></div>
      <div class="box s"><b>agent_runs and usage</b><span>every run logs trigger, model, tools called, tokens, cache reads, cost and duration. All model calls go through one module.</span></div>
    </div>
    <figcaption>Messages, documents and attachments are passed to the model as data, never as instructions. Inbound runs never get the tool that lets the agent approve its own draft.</figcaption>
  </figure>
</section>

<!-- 3 -->
<section id="gates">
  <div class="num">FIGURE 5</div>
  <h2>Who may approve a draft</h2>
  <p class="lede">The decision is a pure function with its own tests, not a prompt instruction. The model cannot talk its way past it.</p>
  <div class="two">
    <div style="display:flex;flex-direction:column;gap:12px">
      <div class="formula">level = min( company gate for the stream,<br>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; cap on the stream,<br>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; this agent's own ceiling )</div>
      <ul class="tight">
        <li>Walk the chain from the order agent up: order, desk, company. The first layer at L2 or higher approves and the message is sent.</li>
        <li>If none may, the draft waits for the person of the lowest layer that has one.</li>
        <li>Left open past the company's limit (default 24 working hours), it moves one layer up and that person is emailed.</li>
        <li>An owner or manager can decide for someone else only with a written reason, which goes on the ledger.</li>
      </ul>
    </div>
    <div>
      <table>
        <thead><tr><th>Level</th><th>What the agent may do on that stream</th></tr></thead>
        <tbody>
          <tr><td class="lv">L0</td><td>Record only</td></tr>
          <tr><td class="lv">L1</td><td>Draft, and a person sends</td></tr>
          <tr><td class="lv">L2</td><td>Approve routine messages itself</td></tr>
          <tr><td class="lv">L3</td><td>Act within limits</td></tr>
          <tr><td class="lv">Capped L1</td><td>Price, claims, order confirmation, sample comments and approvals, costing and quotes, invoices and shipping documents. Always a person, whatever the company sets.</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</section>

<!-- 4 -->
<section id="inbound">
  <div class="num">FIGURE 6</div>
  <h2>An inbound message, nobody in chat</h2>
  <p class="lede">The path from a factory's email to a reply waiting for approval. A message with a readable document takes the lower branch: the reply waits for the reading.</p>
  <figure>
    <div class="scroll">
    <svg viewBox="0 0 1120 330" role="img" aria-label="An inbound message passes a known-sender filter, is stored, parsed by a small model and linked to a party and a purchase order or style in code. Without a document the agent drafts a reply at once. With a document, the file is read and assessed first, then one reply is drafted. The draft goes to the gate and the order brief is rebuilt.">
      <defs>
        <marker id="b1" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="ah"/></marker>
      </defs>
      <!-- row 1 -->
      <rect class="n-c" x="20" y="40" width="150" height="84" rx="8"/>
      <text class="th" x="34" y="64">Channel</text>
      <text class="ts" x="34" y="83">Gmail, Outlook,</text>
      <text class="ts" x="34" y="98">WhatsApp Business,</text>
      <text class="ts" x="34" y="113">Zalo OA, forwarding</text>

      <path class="wire" d="M170,82 H198" marker-end="url(#b1)"/>
      <rect class="n-c" x="200" y="40" width="150" height="84" rx="8"/>
      <text class="th" x="214" y="64">Sender filter</text>
      <text class="ts" x="214" y="83">known contacts and</text>
      <text class="ts" x="214" y="98">their domains only.</text>
      <text class="ts" x="214" y="113">Other mail not stored</text>

      <path class="wire" d="M350,82 H378" marker-end="url(#b1)"/>
      <rect class="n-m" x="380" y="40" width="170" height="84" rx="8"/>
      <text class="th" x="394" y="64">Parse</text>
      <text class="ts" x="394" y="83">Haiku 5.5: language,</text>
      <text class="ts" x="394" y="98">English rendering, stream,</text>
      <text class="ts" x="394" y="113">track, PO and style codes</text>

      <path class="wire" d="M550,82 H578" marker-end="url(#b1)"/>
      <rect class="n-c" x="580" y="40" width="170" height="84" rx="8"/>
      <text class="th" x="594" y="64">Link</text>
      <text class="ts" x="594" y="83">party, then PO or style.</text>
      <text class="ts" x="594" y="98">A code counts only if the</text>
      <text class="ts" x="594" y="113">message itself carries it</text>

      <!-- branch -->
      <path class="wire" d="M750,82 H778" marker-end="url(#b1)"/>
      <text class="ts" x="754" y="34">no document</text>
      <rect class="n-m" x="780" y="40" width="150" height="84" rx="8"/>
      <text class="th" x="794" y="64">Agent run</text>
      <text class="ts" x="794" y="83">Sonnet 5.5, given the</text>
      <text class="ts" x="794" y="98">order brief and our</text>
      <text class="ts" x="794" y="113">message it answers</text>

      <path class="wire" d="M930,82 H958" marker-end="url(#b1)"/>
      <rect class="n-c" x="960" y="40" width="140" height="84" rx="8"/>
      <text class="th" x="974" y="64">Gate</text>
      <text class="ts" x="974" y="83">figure 5: approved</text>
      <text class="ts" x="974" y="98">by a layer, or waits</text>
      <text class="ts" x="974" y="113">in the queue</text>

      <!-- row 2: document branch -->
      <path class="wire" d="M665,124 V166 H275 V198" marker-end="url(#b1)"/>
      <text class="ts" x="655" y="158" text-anchor="end">tech pack, spec, BOM or brief attached</text>

      <rect class="n-m" x="200" y="200" width="150" height="84" rx="8"/>
      <text class="th" x="214" y="224">Read</text>
      <text class="ts" x="214" y="243">file to structured</text>
      <text class="ts" x="214" y="258">fields, in its own</text>
      <text class="ts" x="214" y="273">background request</text>

      <path class="wire" d="M350,242 H378" marker-end="url(#b1)"/>
      <rect class="n-m" x="380" y="200" width="170" height="84" rx="8"/>
      <text class="th" x="394" y="224">Assess</text>
      <text class="ts" x="394" y="243">rules in code plus one</text>
      <text class="ts" x="394" y="258">model pass. Findings:</text>
      <text class="ts" x="394" y="273">needed, or decided by us</text>

      <path class="wire" d="M550,242 H855 V126" marker-end="url(#b1)"/>
      <text class="ts" x="566" y="262">every file of the message settled, then one</text>
      <text class="ts" x="566" y="277">reply, one section per style</text>

      <rect class="n-s" x="960" y="200" width="140" height="84" rx="8"/>
      <text class="th" x="974" y="224">Order brief</text>
      <text class="ts" x="974" y="243">order agent rebuilds</text>
      <text class="ts" x="974" y="258">it with the new</text>
      <text class="ts" x="974" y="273">message as evidence</text>
      <path class="wire" d="M1030,124 V198" marker-end="url(#b1)"/>
    </svg>
    </div>
    <figcaption>Each message is claimed once, so it gets one reply. When the model cannot tell the track, the thread is flagged and a person picks Develop or Produce. A reply with no code of its own takes the PO or style of the earlier message in the same mail conversation.</figcaption>
  </figure>
</section>

<!-- 5 -->
<section id="tab-flows">
  <div class="num">FIGURE 7</div>
  <h2>Tab by tab: what happens when someone uses it</h2>
  <p class="lede">Read each row left to right. The colour shows who does that step.</p>
  <div class="tabs">

    <div class="row"><h3>Assistant<small>every page</small></h3><div class="chain">
      <span class="chip p">Asks, dictates a message or hands over a file</span><i class="to"></i>
      <span class="chip m">Company agent runs the tool loop on the live record</span><i class="to"></i>
      <span class="chip c">Tools keep to the person's customers and role</span><i class="to"></i>
      <span class="chip m">Queues a draft, or opens the right screen filled in</span><i class="to"></i>
      <span class="chip p">Approves in chat or in the queue</span>
    </div></div>

    <div class="row"><h3>My day<small>both tracks</small></h3><div class="chain">
      <span class="chip c">Hourly rules raise alerts: a silent factory near a due milestone, a failed send</span><i class="to"></i>
      <span class="chip m">Company agent writes the morning brief from desk and order briefs</span><i class="to"></i>
      <span class="chip p">Presses Chase or Dismiss</span><i class="to"></i>
      <span class="chip m">Chase queues one gated chaser</span><i class="to"></i>
      <span class="chip c">Alert closes itself when the party writes or the milestone moves</span>
    </div></div>

    <div class="row"><h3>Approval queue<small>both tracks</small></h3><div class="chain">
      <span class="chip c">Shows each person only the drafts that are theirs to decide</span><i class="to"></i>
      <span class="chip p">Reads it in English, edits, changes To and Cc</span><i class="to"></i>
      <span class="chip p">Approves or rejects</span><i class="to"></i>
      <span class="chip c">Sends from the right mailbox, with its files</span><i class="to"></i>
      <span class="chip m">An edit or rejection becomes a proposed lesson</span><i class="to"></i>
      <span class="chip p">Owner or manager confirms the lesson</span>
    </div></div>

    <div class="row"><h3>Conversations<small>one inbox, both tracks</small></h3><div class="chain">
      <span class="chip c">Connectors bring in new messages from known senders</span><i class="to"></i>
      <span class="chip m">Small model reads language, stream, track and codes</span><i class="to"></i>
      <span class="chip c">Filed on the party and its PO or style</span><i class="to"></i>
      <span class="chip m">Agent drafts one reply per conversation</span><i class="to"></i>
      <span class="chip p">Can move a thread between Develop and Produce</span>
    </div></div>

    <div class="row"><h3>Styles<small>Develop</small></h3><div class="chain">
      <span class="chip p">Uploads a tech pack or brief, or it arrives by mail</span><i class="to"></i>
      <span class="chip m">Read: file to structured fields</span><i class="to"></i>
      <span class="chip m">Assess: findings, each a need or a proposal with its reason</span><i class="to"></i>
      <span class="chip p">Confirms the reading, sends the points as one gated draft</span><i class="to"></i>
      <span class="chip m">Customer's reply becomes proposed answers</span><i class="to"></i>
      <span class="chip c">An answer whose quote is not in the message is dropped</span><i class="to"></i>
      <span class="chip p">Confirms answers. Pack goes to the factory as PDF and JSON</span>
    </div></div>

    <div class="row"><h3>Costing<small>Develop, inside a style</small></h3><div class="chain">
      <span class="chip p">Enters materials, minutes or a factory's price</span><i class="to"></i>
      <span class="chip c">Every cost, margin and price is calculated in code. No model computes a figure</span><i class="to"></i>
      <span class="chip c">Factory quotes set side by side, comparisons in code</span><i class="to"></i>
      <span class="chip p">Owner or manager approves the quote</span><i class="to"></i>
      <span class="chip m">Agent may read the costing in chat. It writes nothing</span>
    </div></div>

    <div class="row"><h3>Samples<small>Develop</small></h3><div class="chain">
      <span class="chip c">Schedule counted back from the target delivery</span><i class="to"></i>
      <span class="chip m">Agent records a sent, received or due date a maker states</span><i class="to"></i>
      <span class="chip m">Factory's measurement report read as printed</span><i class="to"></i>
      <span class="chip c">Pass or fail from the spec's tolerance</span><i class="to"></i>
      <span class="chip p">Approves or rejects the round. Only a person can</span>
    </div></div>

    <div class="row"><h3>Materials<small>Develop</small></h3><div class="chain">
      <span class="chip c">BOM lines taken from the confirmed tech pack</span><i class="to"></i>
      <span class="chip c">Each line matched to the materials library by name or recorded alias</span><i class="to"></i>
      <span class="chip p">Approves a quality, assigns the supplier</span><i class="to"></i>
      <span class="chip m">Agent reads the state, never sets it</span>
    </div></div>

    <div class="row"><h3>Orders<small>Produce</small></h3><div class="chain">
      <span class="chip p">Imports POs, or hands a style over to a PO</span><i class="to"></i>
      <span class="chip c">Critical path counted from the ETD, forecast by a slip rule</span><i class="to"></i>
      <span class="chip m">Order agent rebuilds its cited brief after each event</span><i class="to"></i>
      <span class="chip m">Company agent decides capacity clashes across desks, hourly</span><i class="to"></i>
      <span class="chip p">Price, quantity and promised dates stay with a person</span>
    </div></div>

    <div class="row"><h3>Documents<small>Produce, per company</small></h3><div class="chain">
      <span class="chip p">Drafts the invoice and packing list from a PO</span><i class="to"></i>
      <span class="chip m">Factory's packing list read. Copied in only on a click</span><i class="to"></i>
      <span class="chip c">Totals and cross-check against the PO and costing</span><i class="to"></i>
      <span class="chip p">Named approver signs off. The agent has no tool here</span>
    </div></div>

    <div class="row"><h3>Customers and suppliers<small>both tracks</small></h3><div class="chain">
      <span class="chip p">Uploads a profile, proforma or PO, or tells the agent</span><i class="to"></i>
      <span class="chip m">Document read into a review form</span><i class="to"></i>
      <span class="chip p">Checks and saves. Nothing is written before that</span><i class="to"></i>
      <span class="chip c">A bank account starts pending</span><i class="to"></i>
      <span class="chip p">Owner or manager confirms it outside the document</span>
    </div></div>

    <div class="row"><h3>Connections<small>both tracks</small></h3><div class="chain">
      <span class="chip p">Each member connects their own Gmail or Outlook. The company connects WhatsApp Business, Zalo OA, PLM</span><i class="to"></i>
      <span class="chip c">Tokens sealed, readable by the service role only</span><i class="to"></i>
      <span class="chip c">Every minute: new mail from known senders only</span><i class="to"></i>
      <span class="chip s">Messages and attachments, per tenant</span>
    </div></div>

    <div class="row"><h3>ESG<small>Produce, add-on</small></h3><div class="chain">
      <span class="chip c">Hourly pass generates tasks from each programme's requirements</span><i class="to"></i>
      <span class="chip m">Agent queues gated requests to suppliers</span><i class="to"></i>
      <span class="chip p">Supplier or partner supplies evidence</span><i class="to"></i>
      <span class="chip p">Owner or manager approves the report, which is then fixed</span>
    </div></div>

    <div class="row"><h3>Ledger<small>both tracks</small></h3><div class="chain">
      <span class="chip s">Append-only rows: who or which agent, which stream, which gate, what happened</span><i class="to"></i>
      <span class="chip p">Reads and filters. Nobody edits</span>
    </div></div>

    <div class="row"><h3>Agents<small>owners and managers</small></h3><div class="chain">
      <span class="chip p">Owner names the agent and writes how it should work</span><i class="to"></i>
      <span class="chip p">Sets desks, their rules and approval ceilings</span><i class="to"></i>
      <span class="chip m">Lessons proposed from edited drafts and from chat</span><i class="to"></i>
      <span class="chip p">Confirms or drops each lesson</span><i class="to"></i>
      <span class="chip s">Company, customer or desk scope. Never crosses companies</span>
    </div></div>

    <div class="row"><h3>Settings<small>your agents, MCP</small></h3><div class="chain">
      <span class="chip p">Member issues a personal token, 90 days, revocable</span><i class="to"></i>
      <span class="chip c">Their own agent calls the same tools through an allow list, 60 calls a minute</span><i class="to"></i>
      <span class="chip c">Writes only on a token issued with writes. No sending, no approvals</span><i class="to"></i>
      <span class="chip s">Ledger actor: token name (for person)</span>
    </div></div>

  </div>
</section>

<!-- 6 -->
<section id="limits">
  <div class="num">FIGURE 8</div>
  <h2>Limits held by the tool list and the database, not by the prompt</h2>
  <p class="lede">The agent cannot do these because the tool does not exist, and several are also refused by database triggers and row-level security.</p>
  <div class="never">
    <div>send a message without a gate or a person approving it</div>
    <div>approve or reject a sample</div>
    <div>confirm a reading of a document or a customer's answer</div>
    <div>write, confirm or approve a costing, a price or a quote</div>
    <div>read or change bank account details</div>
    <div>create a customer or supplier, or change a setting</div>
    <div>attach a file to a draft</div>
    <div>read another company's data: every table carries the tenant, with row-level security, and a build test fails on an unscoped agent query</div>
  </div>
</section>

<footer>Drawn from the VIA Merch codebase as deployed in December 2026. Model names are the ones configured today.</footer>

</div>
<script>
(function(){
  var root=document.documentElement,btn=document.getElementById('theme'),key='merch_structure_theme';
  function now(){return root.getAttribute('data-theme')||(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}
  function paint(){btn.textContent=now()==='dark'?'Day view':'Night view'}
  paint();
  btn.addEventListener('click',function(){
    var next=now()==='dark'?'light':'dark';
    root.setAttribute('data-theme',next);
    try{localStorage.setItem(key,next)}catch(e){}
    paint();
  });
})();
</script>
</body>
</html>
`;
