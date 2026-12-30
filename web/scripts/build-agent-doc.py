import re,base64,html,sys
# Builds web/src/lib/agent-doc.ts (the page at /how-it-works) from docs/how-the-agent-works.md. Run: python3 web/scripts/build-agent-doc.py
import os, json
ROOT=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
src=open(ROOT+'/docs/how-the-agent-works.md').read()
logo=base64.b64encode(open(ROOT+'/web/public/via-logo.png','rb').read()).decode()
lines=src.split('\n')
def inl(t):
    t=html.escape(t,quote=False)
    t=re.sub(r'\*\*(.+?)\*\*',r'<strong>\1</strong>',t)
    return re.sub(r'`(.+?)`',r'<code>\1</code>',t)
out=[];nav=[];i=0;sec=0;open_sec=False
# skip the title and the repo note under it
while not lines[i].startswith('## '): i+=1
while i<len(lines):
    l=lines[i]
    if l.startswith('## '):
        if open_sec: out.append('</section>')
        sec+=1; t=l[3:]; sid='s%d'%sec; nav.append((sid,t))
        cls=' class="hard"' if t.startswith('What is already built') else ''
        out.append(f'<section id="{sid}"{cls}><p class="num">{sec:02d}</p><h2>{inl(t)}</h2>'); open_sec=True; i+=1
    elif l.startswith('### '):
        out.append(f'<h3>{inl(l[4:])}</h3>'); i+=1
    elif re.match(r'\d+\. ',l):
        out.append('<ol class="steps">')
        while i<len(lines) and re.match(r'\d+\. ',lines[i]):
            out.append('<li><span>'+inl(re.sub(r'^\d+\. ','',lines[i]))+'</span></li>'); i+=1
        out.append('</ol>')
    elif l.startswith('- '):
        out.append('<ul>')
        while i<len(lines) and lines[i].startswith('- '):
            out.append('<li>'+inl(lines[i][2:])+'</li>'); i+=1
        out.append('</ul>')
    elif l.startswith('|'):
        rows=[]
        while i<len(lines) and lines[i].startswith('|'):
            rows.append([c.strip() for c in lines[i].strip('|').split('|')]); i+=1
        out.append('<div class="tablewrap"><table><thead><tr>'+''.join(f'<th>{inl(c)}</th>' for c in rows[0])+'</tr></thead><tbody>')
        for r in rows[2:]: out.append('<tr>'+''.join(f'<td>{inl(c)}</td>' for c in r)+'</tr>')
        out.append('</tbody></table></div>')
    elif l.strip()=='' : i+=1
    else:
        out.append(f'<p>{inl(l)}</p>'); i+=1
out.append('</section>')
body='\n'.join(out)
navh=''.join(f'<li><a href="#{a}">{html.escape(b)}</a></li>' for a,b in nav)
page=f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>How your VIA Merch agent works</title>
<meta name="claude:search" content="A client document that explains how a company's merchandising agent on VIA Merch works: what it is for, what happens when a message arrives, how it sticks to facts, how a person approves, how company data is kept separate, what it connects to, and why this is hard to build alone. A single reading page with a contents list, numbered sections and one table.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Newsreader:opsz,wght@6..72,500;6..72,600&display=swap" rel="stylesheet">
<style>
:root {{
  /* A printed brief: white sheet, VIA Merch's deep green for structure, brass for the one thing to remember. One reading column with the contents beside it on a wide screen. */
  --sheet: #ffffff; --wash: #f5f6f3; --ink: #17201c; --soft: #58635d; --rule: #dfe3dd;
  --green: #0a4a3a; --green-wash: #e6ede9; --brass: #8a651c;
  --display: "Newsreader", Georgia, serif; --body: "IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif;
  color-scheme: light;
}}
* {{ box-sizing: border-box; }}
html {{ scroll-behavior: smooth; }}
@media (prefers-reduced-motion: reduce) {{ html {{ scroll-behavior: auto; }} }}
body {{ margin: 0; background: var(--wash); color: var(--ink); font: 16px/1.62 var(--body); -webkit-font-smoothing: antialiased; }}
.wrap {{ max-width: 1120px; margin: 0 auto; padding: 0 20px 72px; }}
header {{ padding: 40px 0 32px; border-bottom: 2px solid var(--green); }}
header img {{ height: 30px; width: auto; display: block; }}
h1 {{ font: 600 clamp(32px, 5.4vw, 52px)/1.08 var(--display); letter-spacing: -.01em; margin: 28px 0 14px; max-width: 16ch; text-wrap: balance; color: var(--green); }}
.lede {{ font-size: 19px; line-height: 1.5; max-width: 60ch; margin: 0; color: var(--ink); }}
.who {{ margin: 18px 0 0; font-size: 13.5px; color: var(--soft); }}
.cols {{ display: grid; grid-template-columns: minmax(0, 1fr); gap: 40px; margin-top: 36px; }}
@media (min-width: 940px) {{ .cols {{ grid-template-columns: 232px minmax(0, 1fr); gap: 56px; }} nav {{ position: sticky; top: 24px; align-self: start; }} }}
nav p {{ margin: 0 0 10px; font-size: 12px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--soft); }}
nav ol {{ list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; counter-reset: n; }}
nav li {{ counter-increment: n; }}
nav a {{ display: grid; grid-template-columns: 26px 1fr; padding: 5px 8px 5px 0; font-size: 14px; line-height: 1.35; color: var(--ink); text-decoration: none; border-radius: 4px; }}
nav a::before {{ content: counter(n, decimal-leading-zero); font-variant-numeric: tabular-nums; color: var(--soft); font-size: 12px; padding-top: 2px; }}
nav a:hover {{ color: var(--green); background: var(--green-wash); }}
a:focus-visible {{ outline: 2px solid var(--green); outline-offset: 2px; }}
main {{ display: grid; gap: 20px; min-width: 0; }}
section {{ min-width: 0; background: var(--sheet); border: 1px solid var(--rule); border-radius: 6px; padding: 28px clamp(18px, 4vw, 40px) 30px; scroll-margin-top: 16px; }}
section > * {{ max-width: 66ch; }}
.num {{ margin: 0 0 4px; font-size: 12px; font-weight: 600; letter-spacing: .08em; color: var(--brass); font-variant-numeric: tabular-nums; }}
h2 {{ font: 600 28px/1.18 var(--display); margin: 0 0 14px; text-wrap: balance; color: var(--green); }}
h3 {{ font: 600 13px/1.3 var(--body); letter-spacing: .08em; text-transform: uppercase; color: var(--soft); margin: 26px 0 8px; padding-top: 18px; border-top: 1px solid var(--rule); }}
p {{ margin: 0 0 12px; }}
section > p:last-child, section > ul:last-child, section > ol:last-child {{ margin-bottom: 0; }}
ul {{ margin: 0 0 12px; padding: 0; list-style: none; display: grid; gap: 9px; }}
ul li {{ padding-left: 18px; position: relative; }}
ul li::before {{ content: ""; position: absolute; left: 0; top: .68em; width: 8px; height: 2px; background: var(--green); }}
strong {{ font-weight: 600; }}
ol.steps {{ margin: 4px 0 12px; padding: 0; list-style: none; counter-reset: s; display: grid; gap: 0; border-top: 1px solid var(--rule); }}
ol.steps li {{ counter-increment: s; display: grid; grid-template-columns: 38px 1fr; gap: 0 6px; padding: 11px 0; border-bottom: 1px solid var(--rule); }}
ol.steps li::before {{ content: counter(s); font: 600 22px/1.2 var(--display); color: var(--green); font-variant-numeric: tabular-nums; }}
ol.steps li > strong:first-child {{ display: inline; }}
.tablewrap {{ overflow-x: auto; max-width: none; margin: 4px 0 16px; }}
table {{ border-collapse: collapse; width: 100%; min-width: 520px; font-size: 14.5px; line-height: 1.45; }}
th {{ text-align: left; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--soft); font-weight: 600; padding: 0 14px 8px 0; border-bottom: 2px solid var(--green); }}
td {{ padding: 10px 14px 10px 0; border-bottom: 1px solid var(--rule); vertical-align: top; }}
td:first-child {{ font-weight: 600; white-space: nowrap; color: var(--green); }}
section.hard {{ background: var(--green); border-color: var(--green); color: #f1f5f2; }}
section.hard h2 {{ color: #ffffff; }} section.hard .num {{ color: #e3c47e; }}
section.hard ul li::before {{ background: #e3c47e; }}
section.hard h3 {{ color: #cfe0d8; border-top-color: rgba(255,255,255,.22); }} section.hard th {{ color: #cfe0d8; border-bottom-color: #e3c47e; }} section.hard td {{ border-bottom-color: rgba(255,255,255,.18); }} section.hard td:first-child {{ color: #ffffff; white-space: normal; }} section.hard td:last-child {{ font-variant-numeric: tabular-nums; white-space: nowrap; }}
footer {{ margin-top: 28px; font-size: 13px; color: var(--soft); max-width: 66ch; }}
footer a {{ color: var(--green); }}
@media print {{ body {{ background: #fff; }} nav {{ display: none; }} section {{ break-inside: avoid; border: 0; padding: 12px 0; }} }}
</style>
</head>
<body>
<div class="wrap">
<header>
<img alt="VIA" src="data:image/png;base64,{logo}">
<h1>How your VIA Merch agent works</h1>
<p class="lede">An agent that reads, checks and prepares the work of merchandising across your customers and suppliers. It states only what it can point to, and a person approves what goes out.</p>
<p class="who">For owners, managers and merchandisers at buying offices, brands, factories and trading companies. VIA Labs, December 2026.</p>
</header>
<div class="cols">
<nav aria-label="Contents"><p>Contents</p><ol>{navh}</ol></nav>
<main>
{body}
</main>
</div>
<footer>VIA Merch is at <a href="https://merch.getvia.xyz">merch.getvia.xyz</a>. How we handle your data is set out at <a href="https://merch.getvia.xyz/trust">merch.getvia.xyz/trust</a> and <a href="https://merch.getvia.xyz/privacy">merch.getvia.xyz/privacy</a>.</footer>
</div>
</body>
</html>'''
page=re.sub(r'<meta name="claude:search"[^>]*>\n','',page).replace('<title>','<meta name="robots" content="noindex">\n<title>',1)
open(ROOT+'/web/src/lib/agent-doc.ts','w').write('// The client guide "How your VIA Merch agent works" as one self-contained page, served by app/how-it-works/route.ts.\n// Built from docs/how-the-agent-works.md by scripts/build-agent-doc.py: change the markdown, rerun the script, commit both.\nexport const AGENT_DOC = '+json.dumps(page)+';\n'); print(len(page))
