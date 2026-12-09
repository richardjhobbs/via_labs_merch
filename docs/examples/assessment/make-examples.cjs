// Example tech packs of different quality for testing the assessment (docs/examples/assessment).
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2];

const css = `
  @page { size: A4; margin: 14mm; }
  body { font: 11px/1.45 Helvetica, Arial, sans-serif; color: #111; }
  h1 { font-size: 18px; margin: 0 0 2px; } h2 { font-size: 12px; margin: 16px 0 5px; text-transform: uppercase; letter-spacing: .06em; border-bottom: 1px solid #111; padding-bottom: 2px; }
  .head { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px 14px; border: 1px solid #111; padding: 8px; margin-top: 8px; }
  .head b { display: block; font-size: 9px; text-transform: uppercase; color: #555; font-weight: 600; }
  table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #999; padding: 3px 5px; text-align: left; vertical-align: top; } th { background: #eee; font-size: 10px; }
  td.n, th.n { text-align: right; } .brand { font-size: 10px; letter-spacing: .18em; text-transform: uppercase; color: #555; }
  .page { page-break-after: always; } .sk { display: flex; gap: 12px; align-items: flex-start; } .sk svg { border: 1px solid #ccc; }
  ol { margin: 0; padding-left: 18px; } .note { font-family: "Comic Sans MS", "Segoe Print", cursive; font-size: 13px; }
  svg text { font: 9px Helvetica, Arial, sans-serif; } .sw { display: inline-block; width: 26px; height: 14px; border: 1px solid #555; vertical-align: -3px; margin-right: 5px; }
`;
const call = (x1, y1, x2, y2, text, anchor = 'start') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#c00" stroke-width=".7"/><circle cx="${x1}" cy="${y1}" r="1.6" fill="#c00"/><text x="${anchor === 'end' ? x2 - 3 : x2 + 3}" y="${y2 + 3}" fill="#c00" text-anchor="${anchor}">${text}</text>`;
const table = (cols, rows) => `<table><thead><tr>${cols.map((c) => `<th${/^\d|Tol|Base|^[SMLX]+$|Qty/.test(c) ? ' class="n"' : ''}>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i > 1 && /^[-+±\d. /]+$/.test(String(c)) ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const head = (o) => `<div class="head">${Object.entries(o).map(([k, v]) => `<div><b>${k}</b>${v}</div>`).join('')}</div>`;

// ---------- A: complete and consistent
const shirt = `<svg width="450" height="300" viewBox="0 0 450 300"><g fill="none" stroke="#111" stroke-width="1.3">
  <path d="M110 40 L70 60 L25 150 L55 165 L80 110 L80 270 L250 270 L250 110 L275 165 L305 150 L260 60 L220 40 L190 55 L165 62 L140 55 Z"/>
  <path d="M140 55 L165 80 L190 55"/><line x1="165" y1="80" x2="165" y2="270"/><rect x="185" y="105" width="40" height="44"/>
  ${[100, 130, 160, 190, 220, 250].map((y) => `<circle cx="165" cy="${y}" r="2.6"/>`).join('')}<circle cx="165" cy="72" r="2.6"/></g>
  ${call(165, 160, 20, 200, '7 buttons, 11.5 mm', 'start').replace('x="23"', 'x="6"')}
  ${call(205, 127, 280, 100, 'Chest pocket 11 x 12.5 cm')}${call(100, 268, 60, 290, 'Curved hem, 0.6 cm double turn', 'end').replace('text-anchor="end"', 'text-anchor="start"').replace('x="57"', 'x="6"')}
  ${call(152, 60, 250, 30, 'Button-down collar, 7.5 cm point')}</svg>`;
const A = `<div class="page"><div class="brand">Maison Corvelle SAS · Paris</div><h1>MC-2701 Chemise Oxford</h1>
  ${head({ 'Style code': 'MC-2701', 'Style name': 'Chemise Oxford', Season: 'AW27', Customer: 'Maison Corvelle SAS', Version: 'v2', Date: '2026-12-02', Category: "Men's woven shirt", 'Size range': 'S-XL (sample size M)', 'Target FOB': 'USD 14.50', 'Target delivery': '2027-06-15', Gender: 'Men', Fit: 'Regular' })}
  <h2>Front view</h2><div class="sk">${shirt}<div><b>Main fabric</b><br>Oxford, 100% cotton, 40s x 40s/2, 135 gsm, peached finish.<br><br><b>Colourways</b><br><span class="sw" style="background:#f4f5f0"></span>Blanc optique, Pantone 11-0601 TCX<br><span class="sw" style="background:#a9c1dd"></span>Bleu ciel, Pantone 14-4121 TCX<br><br><b>Artwork</b><br>None. No print or embroidery on this style.</div></div>
  <h2>Bill of materials</h2>${table(['Type', 'Item', 'Specification', 'Colour', 'Supplier', 'Placement', 'Qty'], [
    ['Fabric', 'Shell fabric', 'Oxford, 100% cotton, 40s x 40s/2, 135 gsm, peached', 'Per colourway', 'Nominated: Tessitura Albini ref OX-4402', 'Body, sleeves, collar, cuffs, pocket', '1.65 m'],
    ['Trim', 'Interlining', 'Fusible woven, 100% cotton, 95 gsm, Wendler 620', 'White', 'Wendler', 'Collar, collar stand, cuffs, front placket', '0.25 m'],
    ['Trim', 'Button', '4-hole, corozo look polyester, 11.5 mm (18L)', 'DTM, matte', 'Open', 'Front 7, cuffs 2, collar points 2, spare 1', '12'],
    ['Thread', 'Sewing thread', 'Polyester core spun, Tex 27', 'DTM', 'Coats Epic', 'All seams', 'as needed'],
    ['Label', 'Main label', 'Woven damask, 45 x 15 mm, artwork MC-ML-01', 'Navy on white', 'Nominated: Labeltex', 'Centre back yoke, 1 cm below collar seam', '1'],
    ['Label', 'Care and size label', 'Printed satin, 30 x 60 mm, FR/EN, artwork MC-CL-07', 'White', 'Nominated: Labeltex', 'Left side seam, 10 cm above hem', '1'],
    ['Packaging', 'Polybag', 'LDPE 40 micron, 30 x 40 cm, self-seal, recycling mark and suffocation warning', 'Clear', 'Open', 'One per shirt, folded with tissue', '1'],
  ])}</div>
  <div class="page"><div class="brand">MC-2701 Chemise Oxford · v2 · page 2</div>
  <h2>Measurement chart (cm, garment laid flat)</h2>${table(['Code', 'Point of measure', 'Tol -', 'Tol +', 'S', 'M', 'L', 'XL'], [
    ['A', 'Chest width, 2.5 cm below armhole', 1, 1, 53, 56, 59, 62], ['B', 'Waist width', 1, 1, 50, 53, 56, 59], ['C', 'Hem width', 1, 1, 52, 55, 58, 61],
    ['D', 'Body length, HPS to hem', 1, 1, 74, 76, 78, 80], ['E', 'Shoulder width, seam to seam', 0.5, 0.5, 44.5, 46, 47.5, 49], ['F', 'Sleeve length, shoulder to cuff edge', 1, 1, 64, 65, 66, 67],
    ['G', 'Bicep width, 2.5 cm below armhole', 0.5, 0.5, 20, 21, 22, 23], ['H', 'Cuff width, closed', 0.5, 0.5, 11, 11.5, 12, 12.5], ['I', 'Collar length, button to buttonhole', 0.5, 0.5, 39, 41, 43, 45],
    ['J', 'Collar point length', 0.3, 0.3, 7.5, 7.5, 7.5, 7.5], ['K', 'Chest pocket width', 0.3, 0.3, 11, 11, 11, 11], ['L', 'Chest pocket height', 0.3, 0.3, 12.5, 12.5, 12.5, 12.5],
  ])}
  <h2>Construction</h2><ol><li>Side seams and sleeve seams: flat felled, 0.6 cm, 5 stitches per cm.</li><li>Armhole: flat felled, 0.8 cm.</li><li>Collar and cuffs: 0.6 cm edge stitch, fused both plies.</li><li>Front placket: 3.2 cm wide, fused, edge stitched both sides.</li><li>Hem: curved, 0.6 cm double turn, single needle.</li><li>Chest pocket: left chest, 11 x 12.5 cm, top edge 20 cm below HPS, 5.5 cm from centre front, 2.5 cm top hem, bar tacks at both top corners.</li><li>Back: box pleat 3 cm at centre back yoke, locker loop.</li><li>Buttonholes: 14 mm, vertical on placket, horizontal on collar stand and cuffs.</li></ol>
  <h2>Labelling, packaging, testing</h2><p><b>Labelling:</b> main label at centre back yoke; care and size label at left side seam; composition and origin on the care label in French and English.<br><b>Packaging:</b> flat fold 26 x 36 cm with tissue and collar support, one per polybag, 20 pieces per carton, solid colour and size.<br><b>Testing:</b> dimensional stability to washing ISO 6330 4N (max 3%), colour fastness to washing ISO 105-C06 (min 4), to rubbing ISO 105-X12 (dry 4, wet 3), REACH Annex XVII, button pull 90 N.</p></div>`;

// ---------- B: workable but with gaps and contradictions
const jacket = `<svg width="450" height="300" viewBox="0 0 450 300"><g fill="none" stroke="#111" stroke-width="1.3">
  <path d="M112 38 L68 58 L22 170 L54 184 L82 120 L82 272 L248 272 L248 120 L276 184 L308 170 L262 58 L218 38 L190 60 L165 70 L140 60 Z"/>
  <path d="M140 60 L165 95 L190 60"/><line x1="165" y1="95" x2="165" y2="272"/>
  <rect x="96" y="110" width="44" height="46"/><rect x="92" y="196" width="52" height="56"/><rect x="186" y="196" width="52" height="56"/>
  ${[115, 155, 195, 235].map((y) => `<circle cx="165" cy="${y}" r="3.2"/>`).join('')}<rect x="104" y="120" width="26" height="9" stroke-dasharray="2 2"/></g>
  ${call(165, 195, 262, 150, '4 boutons / 4 buttons')}${call(117, 124, 262, 100, 'Logo embroidery')}${call(200, 272, 262, 290, 'Ourlet 3 cm / hem 3 cm')}${call(84, 262, 40, 288, 'Contrast binding inside', 'start').replace('x="43"', 'x="2"')}</svg>`;
const B = `<div class="page"><div class="brand">Maison Corvelle SAS</div><h1>MC-2714 Veste Atelier</h1>
  ${head({ Style: 'MC-2714', Name: 'Veste Atelier (chore jacket)', Season: 'AW27', Customer: 'Maison Corvelle SAS', Version: 'Rev A', Date: '2026-12-05', Category: 'Unisex woven jacket', Sizes: 'S-XL', 'Target price': 'USD 28', 'Delivery': '2027-07-01' })}
  <h2>Sketch</h2><div class="sk">${jacket}<div><b>Fabric</b><br>Cotton twill, 100% cotton, garment washed.<br><br><b>Colours</b><br><span class="sw" style="background:#2f5d9b"></span>Bleu de travail<br><span class="sw" style="background:#ece5d3"></span>Écru, Pantone 11-0107 TCX<br><br><b>Reference</b><br>Fit and wash as per reference sample.</div></div>
  <h2>BOM</h2>${table(['Type', 'Item', 'Description', 'Colour', 'Supplier', 'Qty'], [
    ['Fabric', 'Shell', 'Cotton twill 3/1, 100% cotton', 'Per colourway', '', '2.1 m'],
    ['Trim', 'Button', 'Metal shank button 20 mm, antique brass, logo engraved', 'Antique brass', '', '5 front + 1 spare'],
    ['Trim', 'Binding', '', '', '', ''],
    ['Trim', 'Hanger loop', '', '', '', '1'],
    ['Label', 'Main label', 'Woven, 50 x 20 mm', 'Black / gold', 'Labeltex', '1'],
  ])}
  <h2>Measurements</h2>${table(['POM', 'Description', 'Tol +/-', 'S', 'M', 'L', 'XL'], [
    ['A', 'Chest width 2.5 cm below armhole (cm)', '1', 56, 59, 62, 65], ['B', 'Hem width (cm)', '1', 54, 57, 60, 63], ['C', 'Body length from HPS (cm)', '', 68, 70, 72, 74],
    ['D', 'Shoulder width (cm)', '', 46, 48, 50, 52], ['E', 'Sleeve length (cm)', '1', 63, 64.5, 63.5, 67], ['F', 'Cuff opening (cm)', '0.5', 13, 13.5, 14, 14.5], ['G', 'Lower pocket width (in)', '', 6, 6, 6.5, 6.5],
  ])}
  <h2>Construction notes</h2><ol><li>All main seams twin needle felled.</li><li>Hem 2 cm, twin needle.</li><li>Three patch pockets with bar tacks: one chest, two lower.</li><li>Centre front: buttons and buttonholes, placket 4 cm.</li><li>Inside seams bound with contrast binding.</li><li>Garment wash as reference.</li></ol>
  <p><b>Packaging:</b> hanging, one per polybag.</p></div>`;

// ---------- C: a creator brand's one-pager
const hoodie = `<svg width="300" height="290" viewBox="0 0 300 290"><g fill="none" stroke="#111" stroke-width="1.6" stroke-linecap="round">
  <path d="M100 52 C60 60 40 90 22 190 L54 200 L76 130 L74 266 L226 266 L224 130 L246 200 L278 190 C260 90 240 60 200 52"/>
  <path d="M100 52 C110 18 190 18 200 52 C180 78 120 78 100 52"/><path d="M106 196 L194 196 L204 242 L96 242 Z"/><path d="M140 70 L136 110 M160 70 L164 110"/></g>
  <text x="150" y="150" text-anchor="middle" style="font: 700 26px Helvetica" fill="#111">KORVO</text></svg>`;
const C = `<div class="page"><h1 class="note" style="font-size:24px">KORVO x Maison Corvelle: hoodie drop 3</h1>
  <p class="note">hey! here's the hoodie for the collab with Maison Corvelle SAS. style no. MC-2720. need samples asap pls, launch is March</p>
  <div class="sk">${hoodie}<div class="note"><p>• heavy cotton fleece, really thick and soft like the reference one<br>• oversized boxy fit, dropped shoulder<br>• length about 70<br>• colours: black, sand<br>• big KORVO logo on the front, small one on the back neck<br>• kangaroo pocket<br>• no drawcords!! (the drawing shows them, ignore)<br>• sizes XS to XXL<br>• woven label on the hem somewhere<br>• price target under $18</p></div></div>
  <p class="note">logo files coming later. thx!!</p></div>`;

(async () => {
  const b = await chromium.launch();
  for (const [name, html] of [['MC-2701 Chemise Oxford tech pack v2.pdf', A], ['MC-2714 Veste Atelier tech pack Rev A.pdf', B], ['MC-2720 KORVO hoodie.pdf', C]]) {
    const p = await b.newPage();
    await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${html.replace(/<div class="page">(?![\s\S]*<div class="page">)/, '<div>')}</body></html>`);
    await p.pdf({ path: path.join(out, name), format: 'A4', printBackground: true });
    await p.close();
  }
  await b.close();
})();
