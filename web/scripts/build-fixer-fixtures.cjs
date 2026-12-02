// Test files for the WIP fixer (/fix), written to web/test/fixtures/fixer/ and copied to web/public/fix-samples/
// for the "Try it with sample files" link. Every company, person and PO here is invented.
// The fixtures are dated around 2 December 2026 (the tests pin "today" to that day), so the late and at-risk
// items are stable. Re-run after changing a fixture: node scripts/build-fixer-fixtures.cjs (from web/).
// Screenshots need Playwright's Chromium (pre-installed in the build sandbox); pass --no-shots to skip them.
const fs = require('fs'), path = require('path');
const ExcelJS = require('exceljs');

const OUT = path.join(__dirname, '..', 'test', 'fixtures', 'fixer');
const PUB = path.join(__dirname, '..', 'public', 'fix-samples');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(PUB, { recursive: true });
const d = (iso) => new Date(iso + 'T00:00:00Z');
const GREEN = 'FFC6EFCE', RED = 'FFFFC7CE', YELLOW = 'FFFFEB9C';

// ---------------------------------------------------------------- 1. clean English WIP, 20 POs
// Columns in one header row, real Excel dates. Dhaka Knit and Tiruppur match the Bangla, iOS and Hindi chats;
// Saigon Garment matches the Android and Vietnamese-phone chats; Ningbo Hongda matches the WeChat chat.
const FACT = { DK: 'Dhaka Knit Ltd', SG: 'Saigon Garment Co', NH: 'Ningbo Hongda Apparel', TT: 'Tiruppur Textiles' };
const clean = [
  // po, customer, style, colour, qty, factory, mill, labdipPlan, labdipAct, fabricPlan, fabricAct, ppPlan, ppAct, cutPlan, finalPlan, exfPlan, exfRev, etd, remarks
  ['PO-5101', 'Northwind', 'NW-TEE-01', 'Navy', 3000, 'DK', 'Square Fabrics', '2026-10-20', '2026-10-19', '2026-11-18', '2026-11-20', '2026-11-25', '', '2026-11-30', '2026-12-14', '2026-12-18', '', '2026-12-22', 'PP comments sent 26/11'],
  ['PO-5102', 'Northwind', 'NW-TEE-02', 'White', 2500, 'DK', 'Square Fabrics', '2026-10-20', '2026-10-21', '2026-11-25', '', '2026-12-01', '', '2026-12-06', '2026-12-20', '2026-12-24', '', '2026-12-28', ''],
  ['PO-5103', 'Northwind', 'NW-POLO-07', 'Red', 1800, 'DK', 'Envoy Textiles', '2026-11-01', '2026-11-02', '2026-11-28', '2026-11-27', '2026-12-04', '', '2026-12-08', '2026-12-26', '2026-12-30', '', '2027-01-03', ''],
  ['PO-5104', 'Bluebird', 'BB-HOOD-11', 'Grey Marl', 2200, 'DK', 'Envoy Textiles', '2026-10-25', '2026-10-25', '2026-11-20', '2026-11-19', '2026-11-27', '2026-11-28', '2026-12-02', '2026-12-16', '2026-12-19', '', '2026-12-23', ''],
  ['PO-5105', 'Bluebird', 'BB-JOG-03', 'Black', 4000, 'DK', 'Square Fabrics', '2026-11-05', '', '2026-12-03', '', '2026-12-10', '', '2026-12-14', '2027-01-04', '2027-01-08', '', '2027-01-12', 'Lab dip resubmit'],
  ['PO-5201', 'Northwind', 'NW-DRS-21', 'Floral', 1200, 'SG', 'Phong Phu', '2026-10-10', '2026-10-12', '2026-11-10', '2026-11-12', '2026-11-20', '2026-11-22', '2026-11-26', '2026-12-08', '2026-12-11', '', '2026-12-15', ''],
  ['PO-5202', 'Northwind', 'NW-SKT-04', 'Khaki', 1500, 'SG', 'Phong Phu', '2026-10-18', '2026-10-18', '2026-11-22', '', '2026-11-29', '', '2026-12-03', '2026-12-15', '2026-12-18', '', '2026-12-22', ''],
  ['PO-5203', 'Bluebird', 'BB-SHRT-09', 'Sky', 2000, 'SG', 'Viet Thang', '2026-10-28', '2026-10-29', '2026-11-26', '2026-11-26', '2026-12-03', '', '2026-12-07', '2026-12-21', '2026-12-24', '', '2026-12-29', ''],
  ['PO-5204', 'Bluebird', 'BB-PANT-02', 'Olive', 2600, 'SG', 'Viet Thang', '2026-11-08', '', '2026-12-05', '', '2026-12-12', '', '2026-12-16', '2027-01-06', '2027-01-09', '', '2027-01-14', ''],
  ['PO-5205', 'Westway', 'WW-BLZ-01', 'Charcoal', 900, 'SG', 'Phong Phu', '2026-10-05', '2026-10-05', '2026-11-05', '2026-11-04', '2026-11-15', '2026-11-16', '2026-11-20', '2026-11-30', '2026-12-04', '', '2026-12-08', ''],
  ['PO-5301', 'Westway', 'WW-PUF-05', 'Black', 1600, 'NH', 'Ningbo Weave', '2026-10-15', '2026-10-15', '2026-11-15', '2026-11-18', '2026-11-24', '2026-11-25', '2026-11-28', '2026-12-10', '2026-12-13', '', '2026-12-16', ''],
  ['PO-5302', 'Westway', 'WW-PUF-06', 'Camel', 1400, 'NH', 'Ningbo Weave', '2026-10-22', '2026-10-22', '2026-11-24', '', '2026-12-01', '', '2026-12-05', '2026-12-17', '2026-12-20', '', '2026-12-23', ''],
  ['PO-5303', 'Northwind', 'NW-PARKA-2', 'Olive', 1100, 'NH', 'Ningbo Weave', '2026-11-02', '2026-11-03', '2026-12-01', '', '2026-12-08', '', '2026-12-12', '2026-12-28', '2027-01-02', '', '2027-01-06', ''],
  ['PO-5304', 'Northwind', 'NW-VEST-03', 'Navy', 1300, 'NH', 'Shaoxing Dyeing', '2026-11-10', '', '2026-12-08', '', '2026-12-15', '', '2026-12-19', '2027-01-08', '2027-01-12', '', '2027-01-15', ''],
  ['PO-5305', 'Bluebird', 'BB-COAT-01', 'Ecru', 800, 'NH', 'Shaoxing Dyeing', '2026-10-12', '2026-10-12', '2026-11-12', '2026-11-12', '2026-11-22', '2026-11-21', '2026-11-26', '2026-12-05', '2026-12-09', '', '2026-12-12', ''],
  ['PO-5401', 'Bluebird', 'BB-TEE-30', 'White', 5000, 'TT', 'Arvind', '2026-10-15', '2026-10-16', '2026-11-16', '2026-11-16', '2026-11-26', '', '2026-11-30', '2026-12-12', '2026-12-15', '', '2026-12-19', ''],
  ['PO-5402', 'Bluebird', 'BB-TEE-31', 'Black', 4500, 'TT', 'Arvind', '2026-10-18', '2026-10-18', '2026-11-20', '', '2026-11-28', '', '2026-12-02', '2026-12-14', '2026-12-17', '', '2026-12-21', ''],
  ['PO-5403', 'Westway', 'WW-HEN-02', 'Oatmeal', 2400, 'TT', 'Vardhman', '2026-11-01', '2026-11-01', '2026-11-30', '', '2026-12-06', '', '2026-12-10', '2026-12-24', '2026-12-28', '', '2027-01-01', ''],
  ['PO-5404', 'Westway', 'WW-HEN-03', 'Rust', 2400, 'TT', 'Vardhman', '2026-11-12', '', '2026-12-10', '', '2026-12-16', '', '2026-12-20', '2027-01-09', '2027-01-13', '', '2027-01-16', ''],
  ['PO-5405', 'Northwind', 'NW-LS-11', 'Stripe', 3200, 'TT', 'Arvind', '2026-10-08', '2026-10-08', '2026-11-08', '2026-11-09', '2026-11-18', '2026-11-18', '2026-11-22', '2026-12-02', '2026-12-05', '2026-12-09', '2026-12-12', 'Exf moved by buyer'],
];
const CLEAN_HEAD = ['Customer', 'PO No', 'Style', 'Colour', 'Qty', 'Factory', 'Fabric Supplier', 'Lab Dip Approval (Plan)', 'Lab Dip Approval (Actual)', 'Fabric In-house (Plan)', 'Fabric In-house (Actual)', 'PP Sample Approved (Plan)', 'PP Sample Approved (Actual)', 'Cutting Start', 'Final Inspection', 'Ex-Factory (Plan)', 'Ex-Factory (Revised)', 'ETD', 'Remarks'];

async function cleanWip() {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('WIP');
  ws.addRow(CLEAN_HEAD);
  for (const r0 of clean) { const r = [r0[1], r0[0], ...r0.slice(2)]; ws.addRow(r.map((v, i) => i === 5 ? FACT[v] : (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? d(v) : v))); }
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c, i) => { c.width = i < 7 ? 16 : 14; if (i >= 7 && i <= 17) c.numFmt = 'dd-mmm-yy'; });
  await wb.xlsx.writeFile(path.join(OUT, 'wip-clean-en.xlsx'));
}

// ---------------------------------------------------------------- 2. messy HK-style WIP
// Two tabs, merged title rows, two-row headers (milestone over 計劃 / 實際), Traditional Chinese, notes in date
// cells, colour fills (green done, red late, yellow pending), dates typed as d/m text without a year.
async function messyHk() {
  const wb = new ExcelJS.Workbook();
  const tabs = [
    { name: 'AW26 客人Northwind', customer: 'Northwind', rows: [
      // 款號, 訂單號, 顏色, 數量, 工廠, 面料廠, 色卡批 計劃, 實際, 面料到廠 計劃, 實際, 產前板 計劃, 實際, 開裁, 中查, 尾查, 走貨期, 船期, 備註
      ['HK-JK-301', 'HK24051', '黑色', 1200, '東莞信達製衣', '南海紡織', '15/10', '16/10', '20/11', '等面料', '28/11', '', '3/12', '10/12', '17/12', '22/12', '26/12', '面料延誤'],
      ['HK-JK-302', 'HK24052', '藏青', 900, '東莞信達製衣', '南海紡織', '15/10', '15/10', '18/11', '19/11', '25/11', '26/11', '30/11', '8/12', '14/12', '18/12', '22/12', ''],
      ['HK-PT-118', 'HK24053', '卡其', 2000, '惠州永昌', '佛山棉紡', '20/10', '22/10', '25/11', '26/11', '2/12', '', '6/12', '14/12', '20/12', 'wk 52', '28/12', ''],
      ['HK-SH-220', 'HK24054', '白色', 1500, '惠州永昌', '佛山棉紡', '1/11', 'TBC', '1/12', '', '8/12', '', '12/12', '20/12', '30/12', '12/1 rev 15/1', '20/1', '色卡未批'],
      ['HK-SH-221', 'HK24055', '淺藍', 1500, '惠州永昌', '佛山棉紡', '1/11', '3/11', '28/11', '29/11', '5/12', '', '9/12', '18/12', '26/12', '31/12', '4/1', ''],
    ] },
    { name: 'SS27 客人Bluebird', customer: 'Bluebird', rows: [
      ['BB-DR-501', 'HK25011', '碎花', 800, '深圳華美', '紹興印染', '1/11', '2/11', '1/12', '', '10/12', '', '15/12', '28/12', '6/1', '10/1', '14/1', '印花打樣中'],
      ['BB-DR-502', 'HK25012', '純黑', 800, '深圳華美', '紹興印染', '1/11', '1/11', '28/11', '27/11', '7/12', '', '12/12', '24/12', '3/1', '8/1', '12/1', ''],
      ['BB-KN-610', 'HK25013', '燕麥', 2400, '東莞信達製衣', '南海紡織', '5/11', '', '5/12', '', 'TBC', '', '', '', '', 'wk 3', '', '等客人確認'],
      ['BB-KN-611', 'HK25014', '酒紅', 2400, '東莞信達製衣', '南海紡織', '5/11', '6/11', '3/12', '', '12/12', '', '16/12', '28/12', '8/1', '14/1', '18/1', ''],
    ] },
  ];
  for (const tab of tabs) {
    const ws = wb.addWorksheet(tab.name);
    ws.addRow([`信達貿易有限公司 — 生產進度表 (WIP) ${tab.name}`]); ws.mergeCells('A1:R1');
    ws.addRow([`客人: ${tab.customer}    更新: 1/12/2026`]); ws.mergeCells('A2:R2');
    ws.addRow(['款號', '訂單號', '顏色', '數量', '工廠', '面料廠', '色卡批', '', '面料到廠', '', '產前板', '', '開裁', '中查', '尾查', '走貨期', '船期', '備註']);
    ws.addRow(['', '', '', '', '', '', '計劃', '實際', '計劃', '實際', '計劃', '實際', '', '', '', '', '', '']);
    for (const c of ['G3:H3', 'I3:J3', 'K3:L3']) ws.mergeCells(c);
    for (const col of ['A', 'B', 'C', 'D', 'E', 'F', 'M', 'N', 'O', 'P', 'Q', 'R']) ws.mergeCells(`${col}3:${col}4`);
    for (const r of tab.rows) {
      const row = ws.addRow(r);
      // fills: actual present green, a typed note or TBC yellow, a past plan with no actual red (a hint only)
      [[7, 8], [9, 10], [11, 12]].forEach(([p, a]) => {
        const actual = row.getCell(a).value;
        const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
        if (actual && /\d/.test(String(actual))) row.getCell(a).fill = fill(GREEN);
        else if (actual) row.getCell(a).fill = fill(YELLOW);
        else if (String(row.getCell(p).value || '').match(/^(1?\d)\/1[01]$/)) row.getCell(p).fill = fill(RED);
      });
    }
    [1, 2, 3, 4].forEach((n) => { ws.getRow(n).font = { bold: true }; });
    ws.columns.forEach((c) => { c.width = 11; });
  }
  await wb.xlsx.writeFile(path.join(OUT, 'wip-messy-hk.xlsx'));
}

// ---------------------------------------------------------------- 3. csv WIP with US dates (m/d/yyyy)
function csvUs() {
  const head = ['Buyer', 'PO#', 'Style #', 'Color', 'Units', 'Vendor', 'Fabric Mill', 'Fabric ETA', 'PP Approval', 'PP Approved Date', 'Ex-Factory Date', 'Ship Date'];
  const rows = [
    ['Harbor & Co', 'US-77810', 'HC-1001', 'Navy', '1200', 'Saigon Garment Co', 'Viet Thang', '11/24/2026', '12/1/2026', '', '12/15/2026', '12/19/2026'],
    ['Harbor & Co', 'US-77811', 'HC-1002', 'Stone', '1500', 'Saigon Garment Co', 'Viet Thang', '11/28/2026', '12/4/2026', '', '12/18/2026', '12/22/2026'],
    ['Harbor & Co', 'US-77812', 'HC-1003', 'Black', '900', 'Dhaka Knit Ltd', 'Square Fabrics', '11/13/2026', '11/20/2026', '11/21/2026', '12/3/2026', '12/7/2026'],
    ['Harbor & Co', 'US-77813', 'HC-1004', 'Heather', '2000', 'Dhaka Knit Ltd', 'Square Fabrics', '12/2/2026', '12/9/2026', '', '12/23/2026', '12/28/2026'],
    ['Lakeside', 'US-77814', 'LS-220', 'Ivory', '700', 'Tiruppur Textiles', 'Arvind', '11/30/2026', '12/7/2026', '', '12/21/2026', '12/26/2026'],
    ['Lakeside', 'US-77815', 'LS-221', 'Forest', '700', 'Tiruppur Textiles', 'Arvind', '12/14/2026', '12/21/2026', '', '1/8/2027', '1/12/2027'],
  ];
  const q = (v) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  fs.writeFileSync(path.join(OUT, 'wip-us-dates.csv'), [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n') + '\r\n');
}

// ---------------------------------------------------------------- 4. Vietnamese WIP with Vietnamese headers
async function vietWip() {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Tiến độ');
  ws.addRow(['BẢNG THEO DÕI TIẾN ĐỘ SẢN XUẤT — Công ty May Sài Gòn']); ws.mergeCells('A1:L1');
  ws.addRow(['Khách hàng', 'Số PO', 'Mã hàng', 'Màu', 'Số lượng', 'Nhà máy', 'Nhà cung cấp vải', 'Ngày duyệt lab dip', 'Vải về kho', 'Duyệt mẫu PP', 'Ngày xuất xưởng', 'Ghi chú']);
  const rows = [
    ['Northwind', 'VN-8801', 'NW-JKT-40', 'Đen', 1000, 'Saigon Garment Co', 'Phong Phu', '15/10/2026', '20/11/2026', '30/11/2026', '18/12/2026', ''],
    ['Northwind', 'VN-8802', 'NW-JKT-41', 'Xanh navy', 1000, 'Saigon Garment Co', 'Phong Phu', '15/10/2026', '27/11/2026', '05/12/2026', '22/12/2026', 'Chờ vải'],
    ['Bluebird', 'VN-8803', 'BB-PLO-12', 'Trắng', 2500, 'Saigon Garment Co', 'Viet Thang', '01/11/2026', '01/12/2026', '08/12/2026', '28/12/2026', ''],
    ['Bluebird', 'VN-8804', 'BB-PLO-13', 'Đỏ', 2500, 'Saigon Garment Co', 'Viet Thang', '01/11/2026', '04/12/2026', '11/12/2026', '04/01/2027', 'Chưa duyệt màu'],
  ];
  rows.forEach((r) => ws.addRow(r));
  ws.getRow(2).font = { bold: true }; ws.columns.forEach((c) => { c.width = 14; });
  await wb.xlsx.writeFile(path.join(OUT, 'wip-vietnamese.xlsx'));
}

// ---------------------------------------------------------------- chats
// WhatsApp iOS (English, Dhaka Knit). Rafiq gives PO-5102 fabric in-house as 2 Dec, then moves it to 9 Dec
// (WIP plan 25 Nov, no actual): "WIP out of date". A question on PO-5105 lab dip from 26 Nov has no reply.
const ios = `[20/11/2026, 09:14:22] Ayesha Lam: Hi Rafiq, please confirm fabric in-house for PO-5102 and PO-5103
[20/11/2026, 10:02:51] Rafiq Ahmed (Dhaka Knit): Good morning madam. PO-5103 fabric will be in 27/11. PO-5102 fabric in 2/12
[20/11/2026, 10:03:40] Rafiq Ahmed (Dhaka Knit): PO-5102 mill had dyeing problem, shade not matching
[23/11/2026, 16:45:09] Ayesha Lam: Ok noted. Need the PP sample for PO-5101 latest 25/11
[24/11/2026, 11:20:33] Rafiq Ahmed (Dhaka Knit): PP for PO-5101 sent today by DHL
[24/11/2026, 11:20:41] Rafiq Ahmed (Dhaka Knit): image omitted
[26/11/2026, 09:01:12] Ayesha Lam: Rafiq, lab dip for PO-5105 black, when can you resubmit?
[27/11/2026, 18:30:00] Ayesha Lam: Also PP comments for PO-5101 sent by email, please check
[28/11/2026, 12:12:12] Rafiq Ahmed (Dhaka Knit): Madam sorry, PO-5102 fabric now 9/12. Mill says
dyeing lot rejected, re-dyeing.
Will update.
[29/11/2026, 08:00:00] Ayesha Lam: Please push the mill, ex-factory 24/12 cannot move
`;
// WhatsApp Android (English, 12-hour clock, Saigon Garment). PO-5202 fabric delay; PO-5203 PP confirmed.
const android = `11/25/26, 9:05 AM - Messages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them. Tap to learn more.
11/25/26, 9:06 AM - Ayesha Lam: Hi Linh, status of PO-5202 fabric? Plan was 22/11
11/25/26, 2:41 PM - Linh Nguyen (Saigon Garment): Hi Ayesha, Phong Phu delayed. Fabric for PO-5202 will arrive 6/12
11/25/26, 2:42 PM - Linh Nguyen (Saigon Garment): Sorry for this
11/27/26, 10:15 AM - Ayesha Lam: PO-5203 PP sample, can you send by 3/12?
11/27/26, 4:02 PM - Linh Nguyen (Saigon Garment): Yes confirmed, PP for PO-5203 will be sent 2/12
11/30/26, 11:30 AM - Ayesha Lam: Thanks. Also PO-5204 lab dip please, it is overdue
11/30/26, 11:31 AM - Ayesha Lam: <Media omitted>
`;
// The Android export puts dates as m/d/yy when the phone is set to US English. Message text keeps d/m.

// Pasted WeChat chat in Simplified Chinese (Ningbo Hongda). PO-5302 fabric moved; PO-5303 shrinkage problem.
const wechat = `王经理 11月26日 上午10:12
Ayesha，PO-5302 的面料推迟到12月6日到厂，织厂排期满了。
Ayesha Lam 11月26日 上午10:30
收到。PO-5302 走货期12月20日不能动，请想办法。
王经理 11月27日 下午3:05
PO-5303 面料缩水测试不合格，要重新预缩，大概晚一个星期。
Ayesha Lam 11月28日 上午9:20
PO-5304 色卡什么时候可以寄出？
`;
// WhatsApp in Bangla script (iOS format, Bengali digits in the time stamps from a phone set to Bangla).
const bn = `[২৫/১১/২০২৬, ১০:১৫:০৩] Ayesha Lam: রফিক ভাই, PO-5104 এর ফাইনাল ইন্সপেকশন কবে?
[২৫/১১/২০২৬, ১১:৪০:২২] Rafiq Ahmed (Dhaka Knit): আপা, PO-5104 ফাইনাল ইন্সপেকশন ১৬/১২ তে হবে। কাটিং শুরু হয়েছে।
[২৬/১১/২০২৬, ০৯:০২:১০] Rafiq Ahmed (Dhaka Knit): PO-5103 এর পিপি স্যাম্পল ৬/১২ তে পাঠাবো, বোতাম এখনো আসেনি।
[২৭/১১/২০২৬, ১৪:৩০:০০] Ayesha Lam: ঠিক আছে, বোতাম সাপ্লায়ারকে তাড়া দিন।
`;
// WhatsApp in romanised Hindi mixed with English (Android 24-hour format, Tiruppur Textiles).
const hi = `24/11/2026, 10:12 - Ayesha Lam: Suresh ji, PO-5402 ka fabric kab tak aayega? Plan 20/11 tha
24/11/2026, 12:47 - Suresh Kumar (Tiruppur): Madam fabric 5/12 tak aa jayega, Arvind se dispatch late hua hai
24/11/2026, 12:48 - Suresh Kumar (Tiruppur): PP sample bhi uske baad hi banega
26/11/2026, 09:30 - Ayesha Lam: PO-5401 PP approval aapko mil gaya kya? Please confirm karo
27/11/2026, 18:05 - Suresh Kumar (Tiruppur): Haan madam PO-5401 PP approved mil gaya 26/11 ko, cutting kal se start
28/11/2026, 11:00 - Ayesha Lam: PO-5403 fabric booking confirm hai?
`;
// WhatsApp export from a phone set to Vietnamese (localised system line, "SA"/"CH" for AM/PM, d/m/yy).
const vi = `25/11/26 09:00 SA - Tin nhắn và cuộc gọi được mã hóa đầu cuối. Không ai ngoài cuộc trò chuyện này, kể cả WhatsApp, có thể đọc hoặc nghe chúng.
25/11/26 09:10 SA - Ayesha Lam: Chị Linh ơi, vải của PO VN-8802 về chưa ạ?
25/11/26 02:20 CH - Linh Nguyễn: Chào em, vải VN-8802 dự kiến về ngày 3/12, nhà máy Phong Phú giao trễ.
26/11/26 10:05 SA - Linh Nguyễn: VN-8804 màu đỏ chưa đạt, đang nhuộm lại lab dip.
27/11/26 08:30 SA - Ayesha Lam: Dạ em cảm ơn chị. Mẫu PP của VN-8801 gửi chưa ạ?
27/11/26 04:45 CH - Linh Nguyễn: <Tệp phương tiện bị bỏ qua>
`;

function writeChats() {
  fs.writeFileSync(path.join(OUT, 'whatsapp-ios.txt'), ios);
  fs.writeFileSync(path.join(OUT, 'whatsapp-android.txt'), android);
  fs.writeFileSync(path.join(OUT, 'wechat-pasted-zh.txt'), wechat);
  fs.writeFileSync(path.join(OUT, 'whatsapp-bangla.txt'), bn);
  fs.writeFileSync(path.join(OUT, 'whatsapp-hinglish.txt'), hi);
  fs.writeFileSync(path.join(OUT, 'whatsapp-vi-phone.txt'), vi);
}

// ---------------------------------------------------------------- WeChat screenshots (rendered HTML)
const shot = (msgs) => `<!doctype html><meta charset="utf-8"><style>
body{margin:0;width:390px;background:#ededed;font-family:"Noto Sans CJK SC",sans-serif;font-size:16px}
.top{background:#ededed;text-align:center;padding:14px 0;font-weight:600;border-bottom:1px solid #d6d6d6}
.t{text-align:center;color:#999;font-size:12px;margin:14px 0 6px}.m{display:flex;margin:8px 12px;gap:8px;align-items:flex-start}
.me{flex-direction:row-reverse}.av{width:38px;height:38px;border-radius:4px;background:#7aa;flex:none}.me .av{background:#a87}
.b{background:#fff;padding:9px 11px;border-radius:5px;max-width:250px;line-height:1.45}.me .b{background:#95ec69}
</style><div class="top">王经理（宁波宏达）</div>${msgs.map(([t, me, txt]) => (t ? `<div class="t">${t}</div>` : '') + `<div class="m${me ? ' me' : ''}"><div class="av"></div><div class="b">${txt}</div></div>`).join('')}<div style="height:16px"></div>`;
const SHOTS = [
  [['11月29日 上午11:02', 0, 'PO-5301 尾查12月10日安排，验货员已经约好。'], ['', 1, '好的，谢谢王经理'], ['11月29日 下午2:15', 0, 'PO-5305 已经出货了，提单明天发你。']],
  [['11月30日 上午9:40', 1, 'PO-5304 的色卡今天能寄吗？客人在催'], ['11月30日 下午4:18', 0, 'PO-5304 色卡12月4日寄出，染厂还在调色。'], ['', 1, '请尽快，PO-5304 走货期1月12日']],
];
async function shots() {
  if (process.argv.includes('--no-shots')) return;
  const { chromium } = require('playwright');
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 600 }, deviceScaleFactor: 1 });
  for (let i = 0; i < SHOTS.length; i++) {
    await p.setContent(shot(SHOTS[i]));
    await p.screenshot({ path: path.join(OUT, `wechat-shot-${i + 1}.png`), fullPage: true });
  }
  await b.close();
}

(async () => {
  await cleanWip(); await messyHk(); csvUs(); await vietWip(); writeChats(); await shots();
  // sample files for the page: the clean WIP with the iOS chat, the messy HK WIP with the WeChat chat
  for (const f of ['wip-clean-en.xlsx', 'whatsapp-ios.txt', 'wip-messy-hk.xlsx', 'wechat-pasted-zh.txt']) fs.copyFileSync(path.join(OUT, f), path.join(PUB, f));
  console.log('fixtures written to', OUT);
})();
