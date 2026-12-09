// Two test documents: a handwritten tech pack "photographed" on paper (JPG) and a typed French tech pack (PDF).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const out = process.argv[2];
const b64 = (p) => fs.readFileSync(path.join(__dirname, 'node_modules/@fontsource', p)).toString('base64');
const fonts = `
@font-face{font-family:Hand;src:url(data:font/woff2;base64,${b64('caveat/files/caveat-latin-400-normal.woff2')})}
@font-face{font-family:Hand;font-weight:700;src:url(data:font/woff2;base64,${b64('caveat/files/caveat-latin-700-normal.woff2')})}
@font-face{font-family:Scrawl;src:url(data:font/woff2;base64,${b64('reenie-beanie/files/reenie-beanie-latin-400-normal.woff2')})}`;

// ---------- 1. Handwritten: Northfold camp shirt NF-S27-114 ----------
const row = (c, n, s, m, l, xl, note = '') => `<tr><td>${c}</td><td class="l">${n}</td><td>${s}</td><td>${m}</td><td>${l}</td><td>${xl}</td><td class="l s">${note}</td></tr>`;
const hand = `<!doctype html><html><head><meta charset="utf8"><style>${fonts}
body{margin:0;background:#3b3632;width:1500px;height:2050px;overflow:hidden}
.desk{position:absolute;inset:0;background:radial-gradient(ellipse at 30% 20%,#6b5d50,#2a2522 75%)}
.page{position:absolute;left:110px;top:90px;width:1270px;height:1840px;background:#f6f1e4;transform:rotate(-1.6deg) perspective(2600px) rotateX(2.2deg) rotateY(-1.4deg);box-shadow:18px 26px 60px rgba(0,0,0,.55);
 background-image:linear-gradient(#f6f1e4 0 0),repeating-linear-gradient(#0000 0 51px,#9fb7cf66 51px 53px);background-blend-mode:normal;background-size:100% 150px,100% 53px;background-repeat:no-repeat,repeat;font-family:Hand;color:#1d2b6b;font-size:35px;line-height:53px}
.page:before{content:"";position:absolute;left:118px;top:0;bottom:0;width:3px;background:#d9828288}
.in{position:absolute;left:150px;right:50px;top:150px}
h1{font-size:60px;margin:0;font-weight:700;line-height:64px}
.sub{font-family:Scrawl;font-size:40px;color:#26347a}
.pen2{color:#2b2b2b}.red{color:#b3261e}
.x{text-decoration:line-through;text-decoration-thickness:3px;opacity:.75}
table{border-collapse:collapse;margin-top:6px}td{padding:0 14px;text-align:center;border-bottom:2px solid #1d2b6b55;height:53px}td.l{text-align:left}td.s{font-family:Scrawl;font-size:33px;color:#2b2b2b}
tr.h td{font-weight:700;border-bottom:3px solid #1d2b6b}
.sk{position:absolute;right:20px;top:120px;width:520px}
.note{position:absolute;font-family:Scrawl;font-size:36px;color:#2b2b2b;line-height:38px}
.ring{position:absolute;left:820px;top:1480px;width:230px;height:230px;border-radius:50%;border:13px solid #7a4a1a30;box-shadow:inset 0 0 18px #7a4a1a26}
.smudge{position:absolute;width:96px;height:44px;border-radius:40%;background:radial-gradient(#1d2b6bf2,#1d2b6b99 60%,#0000);filter:blur(2.5px);transform:rotate(-8deg)}
.grain{position:absolute;inset:0;mix-blend-mode:multiply;opacity:.5}
.light{position:absolute;inset:0;background:linear-gradient(115deg,#fff3 0%,#0000 40%,#0003 100%)}
</style></head><body><div class="desk"></div><div class="page"><div class="in">
<h1>NORTHFOLD — Camp shirt</h1>
<div class="sub">style NF-S27-114 "Harbour" &nbsp; SS27 &nbsp; mens &nbsp;&nbsp; from Hannah, 7/12</div>
<div style="width:640px;margin-top:20px">
short sleeve, boxy, open (camp) collar, 1 chest pkt left<br>
straight hem w/ side vents <span class="x">6cm</span> 8cm<br>
<b>Fabric:</b> cotton / linen 55/45, plain weave, <span class="red">~160gsm?</span> garment washed, soft<br>
<b>Colours:</b> Olive (like last years swatch) + Ecru<br>
<b>Buttons:</b> coconut 2 hole, 18L — 5 front + 1 spare<br>
<b>Labels:</b> woven main lbl CB neck, care lbl side seam<br>
sizes S–XL, sample in <b>M</b> pls
</div>
<div style="margin-top:22px;font-weight:700;font-size:40px">Measurements (cm, flat) :</div>
<table>
<tr class="h"><td></td><td class="l">point</td><td>S</td><td>M</td><td>L</td><td>XL</td><td class="l"></td></tr>
${row('A', '1/2 chest', '56', '59', '62', '65', '')}
${row('B', 'length HPS', '70', '72', '74', '76', '')}
${row('C', 'shoulder', '47', '49', '51', '53', '')}
${row('D', 'sleeve length', '23', '24', '25', '26', '')}
${row('E', 'sleeve opening', '19', '<span style="letter-spacing:2px">2</span><span id="sm">0</span>', '21', '22', 'check!')}
${row('F', '1/2 hem', '56', '59', '62', '56', '')}
${row('G', 'collar point', '7.5', '7.5', '7.5', '7.5', 'all sizes')}
${row('H', 'pocket w x h', '', '11 x 13', '', '', '4½" from HPS?')}
</table>
<div style="margin-top:18px;width:760px">
<b>Make:</b> french seams at sides if poss (else flat fell), clean finish armhole, DTM thread, 1cm dbl turn hem<br>
tol: <span class="pen2">+/- 1 body, ½ on small bits</span><br>
target <span class="x">$11</span> <b>$9.50 FOB</b> &nbsp; 1,500 pcs &nbsp; need proto by <span class="red">end Jan</span>
</div>
</div>
<svg class="sk" viewBox="0 0 520 560" fill="none" stroke="#2b2b2b" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
<defs><filter id="w"><feTurbulence baseFrequency=".035" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="7"/></filter></defs>
<g filter="url(#w)">
<path d="M150 70 L60 120 L20 240 L95 262 L118 200 L118 520 L402 520 L402 200 L425 262 L500 240 L460 120 L370 70"/>
<path d="M150 70 Q200 96 260 150 Q320 96 370 70 Q320 50 260 52 Q200 50 150 70"/>
<path d="M150 70 L215 150 L260 150 L305 150 L370 70"/>
<path d="M260 150 L260 520"/><path d="M276 150 L276 520" stroke-dasharray="7 9"/>
<circle cx="268" cy="200" r="6"/><circle cx="268" cy="270" r="6"/><circle cx="268" cy="340" r="6"/><circle cx="268" cy="410" r="6"/>
<path d="M300 215 L378 215 L378 290 L339 305 L300 290 Z"/>
<path d="M118 470 L118 520 M402 470 L402 520" stroke-width="6"/>
<path d="M22 240 L96 262 M424 262 L498 240" stroke-dasharray="6 7"/>
</g>
<g font-family="Scrawl" font-size="30" fill="#b3261e" stroke="none"><text x="300" y="330">pkt</text><text x="408" y="500">vent</text><text x="285" y="188">4 btns</text><text x="170" y="40">open collar, no stand</text></g>
<path d="M392 492 L404 505" stroke="#b3261e"/>
</svg>
<div class="note" style="left:860px;top:760px;transform:rotate(3deg);width:330px">logo emb on pkt?<br>ask Tom — tbc</div>
<div class="smudge" style="left:462px;top:1035px"></div>
<div class="ring"></div>
<svg class="grain" width="100%" height="100%"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" seed="3"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .47  0 0 0 0 .4  0 0 0 .55 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>
<div class="light"></div>
</div></body></html>`;

// ---------- 2. Typed, French, middling: Maison Corvelle half-zip MC-2745 ----------
const pr = (c, n, tm, tp, v) => `<tr><td>${c}</td><td class="l">${n}</td><td>${tm}</td><td>${tp}</td>${v.map((x) => `<td>${x}</td>`).join('')}</tr>`;
const typed = `<!doctype html><html><head><meta charset="utf8"><style>
@page{size:A4;margin:14mm}body{font-family:Helvetica,Arial,sans-serif;font-size:9.6pt;color:#111;margin:0}
h1{font-size:15pt;margin:0}h2{font-size:10.5pt;margin:14px 0 5px;border-bottom:1.5px solid #111;padding-bottom:2px;text-transform:uppercase;letter-spacing:.5px}
.hd{display:flex;justify-content:space-between;border-bottom:3px solid #111;padding-bottom:6px}.m{color:#555;font-size:8.6pt}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:3px 5px;text-align:center}td.l,th.l{text-align:left}th{background:#eee;font-size:8.6pt}
.g{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px}.pb{page-break-before:always}ol{margin:4px 0;padding-left:18px}li{margin:2px 0}
</style></head><body>
<div class="hd"><div><h1>MAISON CORVELLE</h1><div class="m">Fiche technique / Dossier de développement</div></div>
<div style="text-align:right"><b>MC-2745 Sweat demi-zip « Atelier »</b><br><span class="m">Rév. A · 08/12/2026 · Saison AH27 · Page 1/2</span></div></div>
<div class="g" style="margin-top:8px">
<div><b>Catégorie :</b> Maille, sweat col montant demi-zip</div><div><b>Genre :</b> Mixte</div>
<div><b>Tailles :</b> XS – XXL (taille de base M)</div><div><b>Marché :</b> France / UE</div>
<div><b>Contact :</b> Camille Rousseau, Sourcing</div><div><b>Livraison souhaitée :</b> 15/07/2027</div>
<div><b>Prix cible :</b> 16,50 USD FOB</div><div><b>Quantité prévue :</b> 900 pièces</div></div>
<h2>Croquis</h2>
<svg viewBox="0 0 700 300" width="100%" height="230" fill="none" stroke="#111" stroke-width="1.6" stroke-linejoin="round">
<path d="M130 40 L60 70 L20 230 L60 240 L95 120 L95 270 L255 270 L255 120 L290 240 L330 230 L290 70 L220 40"/>
<path d="M130 40 Q130 12 175 10 Q220 12 220 40 Q175 62 130 40"/><path d="M175 30 L175 130" stroke-width="3"/><path d="M168 130 h14"/>
<path d="M95 250 H255 M22 218 L62 228 M288 228 L328 218" stroke-dasharray="3 3"/>
<path d="M120 185 H230 V235 H120 Z" stroke-dasharray="5 3"/>
<g font-size="10" fill="#111" stroke="none" font-family="Helvetica"><text x="185" y="80">Zip 20 cm, tirette métal</text><text x="235" y="200">Poche kangourou</text><text x="262" y="262">Bord-côte 2x2, 7 cm</text><text x="110" y="24">Col montant 8 cm</text>
<text x="420" y="60">DOS</text></g>
<path d="M510 40 L440 70 L400 230 L440 240 L475 120 L475 270 L635 270 L635 120 L670 240 L710 230 L670 70 L600 40 Q555 20 510 40"/>
<path d="M475 250 H635" stroke-dasharray="3 3"/><rect x="540" y="52" width="30" height="8"/>
<g font-size="10" fill="#111" stroke="none" font-family="Helvetica"><text x="530" y="78">Broderie dos col 3 cm</text></g>
</svg>
<h2>Matières et fournitures</h2>
<table><tr><th class="l">Élément</th><th class="l">Description</th><th>Composition</th><th>Poids</th><th class="l">Coloris</th><th class="l">Emplacement</th><th>Qté</th></tr>
<tr><td class="l">Molleton principal</td><td class="l">Molleton gratté 3 fils, lavage enzymatique</td><td>100 % coton</td><td>340 g/m²</td><td class="l">selon coloris</td><td class="l">Corps, manches, col</td><td>0,90 kg</td></tr>
<tr><td class="l">Bord-côte</td><td class="l">Côte 1x1</td><td>95 % coton 5 % élasthanne</td><td>380 g/m²</td><td class="l">ton sur ton</td><td class="l">Poignets, bas</td><td>0,11 kg</td></tr>
<tr><td class="l">Zip</td><td class="l">YKK n° 5 métal, laiton vieilli</td><td>—</td><td>—</td><td class="l">ruban ton sur ton</td><td class="l">Demi-patte devant</td><td>1</td></tr>
<tr><td class="l">Ruban de col</td><td class="l">Sergé coton chevron 10 mm</td><td>100 % coton</td><td>—</td><td class="l">Écru</td><td class="l">Couture dos col</td><td>0,30 m</td></tr>
<tr><td class="l">Étiquette principale</td><td class="l">Tissée damassée 45 x 15 mm</td><td>Polyester recyclé</td><td>—</td><td class="l">Fond écru, texte noir</td><td class="l">Milieu dos col</td><td>1</td></tr>
<tr><td class="l">Étiquette d'entretien</td><td class="l">Satin imprimé FR/EN</td><td>Polyester</td><td>—</td><td class="l">Blanc</td><td class="l">Couture côté gauche</td><td>1</td></tr>
<tr><td class="l">Fil</td><td class="l">Polyester âme, Tex 27</td><td>Polyester</td><td>—</td><td class="l">ton sur ton</td><td class="l">Toutes coutures</td><td>—</td></tr>
<tr><td class="l">Doublure poche</td><td class="l">à définir</td><td></td><td></td><td class="l"></td><td class="l">Poche kangourou</td><td></td></tr></table>
<h2>Coloris</h2>
<table><tr><th class="l">Nom</th><th>Code</th><th class="l">Référence</th></tr>
<tr><td class="l">Marine</td><td>MC-410</td><td class="l">Pantone 19-4024 TCX</td></tr>
<tr><td class="l">Écru</td><td>MC-101</td><td class="l">Pantone 11-0105 TCX</td></tr>
<tr><td class="l">Rouille</td><td>MC-560</td><td class="l">selon échantillon envoyé en octobre</td></tr></table>
<div class="pb hd"><div><h1>MAISON CORVELLE</h1></div><div style="text-align:right"><b>MC-2745 Sweat demi-zip « Atelier »</b><br><span class="m">Rév. A · 08/12/2026 · Page 2/2</span></div></div>
<h2>Tableau de mesures (cm, à plat, après lavage)</h2>
<table><tr><th>Code</th><th class="l">Point de mesure</th><th>Tol −</th><th>Tol +</th><th>XS</th><th>S</th><th>M</th><th>L</th><th>XL</th><th>XXL</th></tr>
${pr('A', 'Largeur poitrine, 2,5 cm sous emmanchure', 1, 1, [56, 59, 62, 65, 68, 71])}
${pr('B', 'Longueur totale, point d’épaule au bas', 1, 1, [65, 67, 69, 71, 73, 75])}
${pr('C', 'Longueur manche depuis l’épaule', 1, 1, [59, 60, 61, 62, 63, 64])}
${pr('D', 'Largeur d’épaules', 1, 1, [53, 55, 57, 59, 61, 63])}
${pr('E', 'Largeur bas, détendu', 1, 1, [47, 50, 53, 56, 59, 62])}
${pr('F', 'Largeur poignet, détendu', 0.5, 0.5, [9, 9, 9.5, 10, 10, 10.5])}
${pr('G', 'Hauteur de col', 0.5, 0.5, [8, 8, 8, 8, 8, 8])}
${pr('H', 'Longueur du zip', 0.5, 0.5, [18, 18, 18, 18, 20, 20])}
${pr('I', 'Ouverture poche kangourou', '', '', [15, 15, 16, 16, 17, 17])}
</table>
<h2>Montage</h2><ol>
<li>Coutures côtés, épaules et manches : surjet 4 fils, puis recouvrement 2 aiguilles 6 mm sur épaules et emmanchures.</li>
<li>Col montant double, hauteur 8 cm, zip pris en sandwich ; garde de zip intérieure en molleton.</li>
<li>Poignets et bas : bord-côte 2x2 hauteur 7 cm, surjet puis recouvrement.</li>
<li>Poche kangourou : brides d'arrêt aux quatre coins de l'ouverture.</li>
<li>Dos col : ruban chevron recouvrant la couture.</li>
<li>Broderie : logo dos col 3 cm de large, ton sur ton. Broderie poitrine selon fichier.</li>
<li>Lavage enzymatique en pièce après montage ; mesurer après lavage.</li></ol>
<h2>Étiquetage, emballage, tests</h2>
<p><b>Étiquetage :</b> étiquette tissée milieu dos col sur le ruban ; étiquette d'entretien et taille couture côté gauche à 10 cm du bas, français et anglais, composition selon règlement UE 1007/2011.<br>
<b>Emballage :</b> plié à plat, un sachet recyclé par pièce avec avertissement FR/EN, 24 pièces par carton, carton 15 kg max.<br>
<b>Tests :</b> REACH, OEKO-TEX Standard 100 classe II ; stabilité dimensionnelle ISO 6330 4N à 30 °C max 5 % ; boulochage ISO 12945-2 note 4 ; solidité des teintes au lavage ISO 105-C06 note 4.</p>
</body></html>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1500, height: 2050 }, deviceScaleFactor: 1 });
  await p.setContent(hand); await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(out, 'IMG_4471 Northfold camp shirt notes.jpg'), type: 'jpeg', quality: 78 });
  const q = await b.newPage(); await q.setContent(typed);
  await q.pdf({ path: path.join(out, 'MC-2745 Sweat demi-zip fiche technique Rev A.pdf'), format: 'A4', printBackground: true });
  await b.close();
})();
