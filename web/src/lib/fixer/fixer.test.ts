// WIP fixer: dates, headers, chats, the critical path and flags, on the fixtures in web/test/fixtures/fixer/.
// "Today" is pinned to 2 December 2026, the date the fixtures were written around.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gridFromBytes, sniff } from './grid';
import { parseChat, parseWeChat, parseWhatsApp } from './chat';
import { deterministic } from './pipeline';
import { dateOrder, findDate, fromWeek, habitOrder, parseCell, workingDaysBetween } from './dates';
import { fieldOf } from './headers';
import { detectLang } from './lang';
import { milestoneIn } from './events';
import { asciiDigits, chineseScript } from './text';
import type { Grid } from './types';

const T = '2026-12-02';
const DIR = path.join(process.cwd(), 'test', 'fixtures', 'fixer');
const grid = (f: string): Grid => { const g = gridFromBytes(f, new Uint8Array(fs.readFileSync(path.join(DIR, f)))); if ('error' in g) throw new Error(g.error); return g.grid; };
const chat = (f: string) => parseChat(fs.readFileSync(path.join(DIR, f), 'utf8'), T);
const run = (w: string, c?: string) => deterministic(grid(w), c ? chat(c) : null, T);

test('dates: per-column order, rollover, weeks, pairs, notes', () => {
  assert.equal(dateOrder(['12/1', '28/11', '3/12']), 'dm');
  assert.equal(dateOrder(['11/24/2026', '12/1/2026']), 'md');
  assert.equal(parseCell({ t: '12/1' }, 'dm', T).iso, '2027-01-12');            // December to January rollover
  assert.equal(parseCell({ t: '28/11' }, 'dm', T).iso, '2026-11-28');
  assert.equal(parseCell({ t: '', n: 46364, date: true }, 'dm', T).iso, '2026-12-08'); // Excel serial
  assert.equal(parseCell({ t: 'wk 52' }, 'dm', T).iso, fromWeek(52, T));
  assert.equal(fromWeek(49, T), '2026-12-04');
  const pair = parseCell({ t: '12/1 rev 15/1' }, 'dm', T);
  assert.deepEqual([pair.kind, pair.first, pair.iso], ['pair', '2027-01-12', '2027-01-15']);
  assert.equal(parseCell({ t: 'TBC' }, 'dm', T).kind, 'note');
  assert.equal(parseCell({ t: '等面料' }, 'dm', T).kind, 'note');
  assert.equal(findDate('面料推迟到12月6日到厂', 'dm', '2026-11-26')?.iso, '2026-12-06');
  assert.equal(findDate('fabric will be in 27/11.', 'dm', '2026-11-20')?.iso, '2026-11-27');
  assert.equal(findDate('weight 1.5 kg', 'dm', T), null);
  assert.equal(asciiDigits('১৬/১২ ९/१२'), '16/12 9/12');
  assert.equal(workingDaysBetween('2026-11-26', '2026-12-02'), 4);
});

test('headers in Chinese, Vietnamese, US English', () => {
  assert.equal(fieldOf('走貨期').field, 'exf.plan');
  assert.equal(fieldOf('面料廠').field, 'fabric_supplier');
  assert.equal(fieldOf('色卡批 實際').field, 'labdip.actual');
  assert.equal(fieldOf('Ngày xuất xưởng').field, 'exf.plan');
  assert.equal(fieldOf('Ngay xuat xuong').field, 'exf.plan');
  assert.equal(fieldOf('Nhà máy').field, 'factory');
  assert.equal(fieldOf('PP Approved Date').field, 'pp_approved.actual');
  assert.equal(fieldOf('Ex-Factory (Revised)').field, 'exf.revised');
  assert.equal(fieldOf('Fabric ETA').field, 'fabric_in.plan');
});

test('headers in Japanese', () => {
  assert.equal(fieldOf('品番').field, 'style');
  assert.equal(fieldOf('発注番号').field, 'po');
  assert.equal(fieldOf('縫製工場').field, 'factory');
  assert.equal(fieldOf('生地メーカー').field, 'fabric_supplier');
  assert.equal(fieldOf('工場出荷予定日').field, 'exf.plan');
  assert.equal(fieldOf('生地入荷 実績').field, 'fabric_in.actual');
  assert.equal(fieldOf('先上げ承認 変更').field, 'pp_approved.revised');
  assert.equal(fieldOf('備考').field, 'remarks');
  assert.ok(fieldOf('縫製').confidence >= 0.95);
});

test('Japanese chats: language and milestones', () => {
  assert.deepEqual(detectLang('PO 48812 の生地は12月6日に入荷予定です'), { code: 'ja', script: 'native' });
  assert.deepEqual(detectLang('面料推迟到12月6日到厂'), { code: 'zh-Hans', script: 'native' });
  assert.equal(milestoneIn('48812 の縫製は来週から開始します'), 'sewing');
  assert.equal(milestoneIn('最終検品は12/16です'), 'final');
  const ja = ['PO 48812 の生地は12/6に入荷予定です'];
  assert.equal(dateOrder(ja, habitOrder(ja)), 'md');
  assert.equal(findDate(ja[0], dateOrder(ja, habitOrder(ja)), '2026-11-26')?.iso, '2026-12-06');
  assert.equal(habitOrder(['fabric 6/12 tak aa jayega']), 'dm');
});

test('file checks: wrong extension and signature are refused', () => {
  assert.deepEqual(sniff('wip.xlsx', new Uint8Array([0x50, 0x4b, 3, 4])), { kind: 'xlsx' });
  assert.deepEqual(sniff('wip.xlsx', new TextEncoder().encode('a,b,c')), { error: 'type' });
  assert.deepEqual(sniff('wip.csv', new Uint8Array([0x50, 0x4b, 3, 4])), { error: 'type' });
});

test('messy HK WIP maps at least 90% of its columns with no manual fix', () => {
  const r = run('wip-messy-hk.xlsx');
  const expected = ['style', 'po', 'colour', 'qty', 'factory', 'fabric_supplier', 'labdip.plan', 'labdip.actual', 'fabric_in.plan', 'fabric_in.actual', 'pp_approved.plan', 'pp_approved.actual', 'cutting.plan', 'sewing.plan', 'final.plan', 'exf.plan', 'etd.plan', 'remarks'];
  for (const m of r.maps) {
    const ok = m.columns.filter((c, i) => c.field === expected[i]).length;
    assert.ok(ok / expected.length >= 0.9, `${m.sheet}: ${ok}/${expected.length}`);
  }
  assert.equal(r.rows.length, 9);
  assert.equal(r.rows[0].ident.customer, 'Northwind');
  const hk54 = r.pos.find((p) => p.po === 'HK24054')!;
  assert.equal(hk54.milestones.find((m) => m.key === 'exf')?.revised, '2027-01-15');
  assert.ok(r.flags.some((f) => f.po === 'HK24051' && f.kind === 'late' && f.milestone === 'fabric_in' && f.detail.includes('等面料')));
  assert.ok(r.flags.some((f) => f.kind === 'unclear' && f.po === 'HK25013'));
});

test('every fixture runs, and every flag traces to a cell or a quoted message', () => {
  const cases: [string, string | undefined][] = [
    ['wip-clean-en.xlsx', 'whatsapp-ios.txt'], ['wip-clean-en.xlsx', 'whatsapp-android.txt'], ['wip-clean-en.xlsx', 'wechat-pasted-zh.txt'],
    ['wip-clean-en.xlsx', 'whatsapp-bangla.txt'], ['wip-clean-en.xlsx', 'whatsapp-hinglish.txt'], ['wip-messy-hk.xlsx', undefined],
    ['wip-us-dates.csv', undefined], ['wip-vietnamese.xlsx', 'whatsapp-vi-phone.txt'],
  ];
  for (const [w, c] of cases) {
    const r = run(w, c);
    assert.ok(r.pos.length > 0, w);
    for (const f of r.flags) assert.ok((f.cell && f.cell.ref) || f.quote, `${w} ${c}: ${f.kind} ${f.po} has no source`);
  }
});

test('a chat date that differs from the WIP raises "WIP out of date" on the right PO', () => {
  const ios = run('wip-clean-en.xlsx', 'whatsapp-ios.txt');
  const f = ios.flags.find((x) => x.kind === 'wip_out_of_date' && x.milestone === 'fabric_in' && x.date === '2026-12-09');
  assert.equal(f?.po, 'PO-5102');
  assert.match(f!.quote!.text, /9\/12/);
  assert.ok(ios.flags.some((x) => x.kind === 'unanswered' && x.po === 'PO-5105'));
  assert.ok(!ios.flags.some((x) => x.kind === 'wip_out_of_date' && x.po === 'PO-5103' && x.milestone === 'fabric_in')); // 27/11 matched the actual
  const android = run('wip-clean-en.xlsx', 'whatsapp-android.txt');   // m/d export, d/m in the message text
  assert.ok(android.flags.some((x) => x.kind === 'wip_out_of_date' && x.po === 'PO-5202' && x.date === '2026-12-06'));
  const zh = run('wip-clean-en.xlsx', 'wechat-pasted-zh.txt');
  assert.ok(zh.flags.some((x) => x.kind === 'wip_out_of_date' && x.po === 'PO-5302' && x.date === '2026-12-06'));
  assert.ok(zh.flags.some((x) => x.kind === 'wip_out_of_date' && x.po === 'PO-5303' && /shrinkage/.test(x.detail)));
  const vi = run('wip-vietnamese.xlsx', 'whatsapp-vi-phone.txt');
  assert.ok(vi.flags.some((x) => x.kind === 'wip_out_of_date' && x.po === 'VN-8802' && x.date === '2026-12-03'));
  const hi = run('wip-clean-en.xlsx', 'whatsapp-hinglish.txt');
  assert.ok(hi.flags.some((x) => x.kind === 'wip_out_of_date' && x.po === 'PO-5402' && x.date === '2026-12-05'));
});

test('critical path: late, ex-factory at risk first, estimated steps never flagged', () => {
  const r = run('wip-clean-en.xlsx');
  assert.equal(r.flags[0].kind, 'exf_risk');
  const p5105 = r.pos.find((p) => p.po === 'PO-5105')!;
  assert.ok(p5105.exfRisk);
  assert.ok(r.flags.some((f) => f.kind === 'late' && f.po === 'PO-5105' && f.milestone === 'labdip' && f.days === 27));
  const est = p5105.milestones.filter((m) => m.estimated).map((m) => m.key);
  assert.ok(est.includes('sewing') && est.includes('fabric_booking'));
  assert.ok(!r.flags.some((f) => est.includes(f.milestone!) && f.po === 'PO-5105' && f.kind !== 'exf_risk'));
  // US dates read month first
  const us = run('wip-us-dates.csv');
  assert.equal(us.pos.find((p) => p.po === 'US-77810')!.milestones.find((m) => m.key === 'exf')!.plan, '2026-12-15');
});

test('chats: iOS, Android, Bangla digits, Vietnamese phone, WeChat paste', () => {
  const ios = parseWhatsApp(fs.readFileSync(path.join(DIR, 'whatsapp-ios.txt'), 'utf8'), T)!;
  assert.equal(ios.messages.length, 9);                       // media line dropped, multi-line message joined
  assert.match(ios.messages[7].text, /re-dyeing\.\nWill update\./);
  const and = parseWhatsApp(fs.readFileSync(path.join(DIR, 'whatsapp-android.txt'), 'utf8'), T)!;
  assert.equal(and.dateOrder, 'md');
  assert.equal(and.messages[1].at, '2026-11-25T14:41');
  const bn = chat('whatsapp-bangla.txt');
  assert.equal(bn.messages[0].at, '2026-11-25T10:15');
  const vi = chat('whatsapp-vi-phone.txt');
  assert.equal(vi.messages.length, 4);                         // system and media lines dropped
  assert.equal(vi.messages[1].at, '2026-11-25T14:20');         // CH = afternoon
  const wx = parseWeChat(fs.readFileSync(path.join(DIR, 'wechat-pasted-zh.txt'), 'utf8'), T)!;
  assert.deepEqual(wx.people, ['王经理', 'Ayesha Lam']);
  assert.equal(wx.messages[2].at, '2026-11-27T15:05');
});

test('languages and scripts of the people in a chat', () => {
  assert.deepEqual(detectLang('PO-5104 ফাইনাল ইন্সপেকশন ১৬/১২ তে হবে'), { code: 'bn', script: 'native' });
  assert.deepEqual(detectLang('Madam fabric 5/12 tak aa jayega, Arvind se dispatch late hua hai'), { code: 'hi', script: 'roman' });
  assert.deepEqual(detectLang('Apa, PO-5104 er final inspection 16/12 te hobe, cutting shuru hoye geche, ami kalke janabo'), { code: 'bn', script: 'roman' });
  assert.deepEqual(detectLang('vải VN-8802 dự kiến về ngày 3/12'), { code: 'vi', script: 'native' });
  assert.equal(chineseScript('面料到廠 走貨期'), 'trad');
  assert.equal(chineseScript('面料推迟到12月6日到厂'), 'simp');
  const r = run('wip-clean-en.xlsx', 'whatsapp-hinglish.txt');
  assert.equal(r.partyLang['Tiruppur Textiles'], 'hi-Latn');
});

test('drafts: the check refuses invented dates and markdown; the template passes it', async () => {
  const { draftOk, partiesFor, templateDraft } = await import('./drafts');
  const allowed = new Set(['2026-12-09', '2026-11-25', '2026-12-03']);
  assert.ok(draftOk('Hi Rafiq, PO-5102 fabric was due 25/11, now 9/12. Please confirm by 3/12.', ['PO-5102'], allowed, T));
  assert.ok(!draftOk('Hi Rafiq, PO-5102 fabric must arrive by 15/12.', ['PO-5102'], allowed, T));     // 15/12 is invented
  assert.ok(!draftOk('Hi Rafiq, fabric was due 25/11.', ['PO-5102'], allowed, T));                     // PO not named
  assert.ok(!draftOk('**PO-5102** due 25/11', ['PO-5102'], allowed, T));                               // markdown
  assert.ok(draftOk('PO-5102 面料原定11月25日，现在12月9日', ['PO-5102'], allowed, T));
  const r = run('wip-clean-en.xlsx', 'whatsapp-ios.txt');
  const parties = partiesFor(r.pos, r.flags, r.partyLang, 'en');
  assert.equal(new Set(parties.map((p) => p.party)).size, parties.length);
  for (const p of parties) {
    const d = templateDraft(p, r.pos, T);
    const dates = new Set<string>(p.flags.flatMap((f) => [f.date, f.planned, f.forecast].filter(Boolean) as string[]));
    dates.add('2026-12-03');
    assert.ok(draftOk(d.text, d.pos, dates, T), d.text);
  }
});

test('xlsx download: the visitor’s columns plus the flag columns, flagged cells coloured', async () => {
  const { buildXlsx } = await import('./xlsx');
  const ExcelJS = (await import('exceljs')).default;
  const r = run('wip-messy-hk.xlsx');
  const res = { v: 1 as const, today: T, tz: 'Asia/Hong_Kong', locale: 'zh', profile: 'hk_cn' as const, wip: { file: 'x.xlsx', sheets: r.maps, rows: r.rows.length }, table: r.table, pos: r.pos, flags: r.flags, drafts: [], chat: null, counts: r.counts, languages: [], notes: [] };
  const buf = await buildXlsx(res);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  assert.equal(ws.getRow(1).getCell(1).value, '款號');
  assert.equal(ws.getRow(1).getCell(19).value, 'VIA flags');
  const hk51 = ws.getRow(2);
  assert.equal(hk51.getCell(2).value, 'HK24051');
  assert.match(String(hk51.getCell(19).value), /Ex-factory at risk/);
  assert.equal((hk51.getCell(9).fill as { fgColor?: { argb?: string } }).fgColor?.argb, 'FFFFC7CE'); // fabric plan cell, late
});

test('a mapping fix re-reads the stored table, never the file', async () => {
  const { reanalyse } = await import('./pipeline');
  const r = run('wip-clean-en.xlsx', 'whatsapp-ios.txt');
  const res = { v: 1 as const, today: T, tz: 'UTC', locale: 'en', profile: 'standard' as const, wip: { file: 'x', sheets: r.maps, rows: r.rows.length }, table: r.table, pos: r.pos, flags: r.flags, drafts: [], chat: { platform: 'whatsapp', messages: 9, people: ['Ayesha Lam', 'Rafiq Ahmed (Dhaka Knit)'], events: r.events, languages: ['en'] }, counts: r.counts, languages: ['en'], notes: [] };
  const same = reanalyse(res, 'WIP', 1, 'po');
  assert.equal(same.counts.late, r.counts.late);
  assert.equal(same.counts.chatNotInWip, r.counts.chatNotInWip);
  assert.equal(same.counts.unanswered, r.counts.unanswered);
  const moved = reanalyse(res, 'WIP', 16, 'ignore');                 // drop "Ex-Factory (Revised)"
  assert.ok(moved.pos.find((p) => p.po === 'PO-5405')!.milestones.find((m) => m.key === 'exf')!.revised === null);
});
