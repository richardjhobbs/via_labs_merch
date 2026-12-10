import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMime, capFor, safeName } from './mime';
import { packFiles } from '../pack';

test('a message with no files is plain text, as before', () => {
  const s = buildMime({ from: 'a@x.com', to: 'b@y.com', subject: 'Re: PO 1', body: 'Hello', inReplyTo: '<1@x>', references: '<0@x>' }).toString('utf8');
  assert.match(s, /Content-Type: text\/plain; charset="UTF-8"/);
  assert.doesNotMatch(s, /multipart/);
  assert.match(s, /In-Reply-To: <1@x>\r\nReferences: <0@x> <1@x>/);
  assert.equal(Buffer.from(s.split('\r\n\r\n')[1], 'base64').toString('utf8'), 'Hello');
});

test('files travel as multipart/mixed and come back byte for byte', () => {
  const data = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 256));
  const s = buildMime({ from: 'a@x.com', to: 'b@y.com', subject: 'Tech pack ST-1', body: 'See attached', files: [{ filename: 'ST-1 v2.pdf', mime: 'application/pdf', data }, { filename: '工艺单.pdf', mime: 'application/pdf', data: Buffer.from('x') }], boundary: 'BB' }).toString('utf8');
  assert.match(s, /Content-Type: multipart\/mixed; boundary="BB"/);
  const parts = s.split('--BB').slice(1, -1);
  assert.equal(parts.length, 3);
  assert.match(parts[1], /Content-Disposition: attachment; filename="ST-1 v2.pdf"/);
  assert.equal(Buffer.compare(Buffer.from(parts[1].split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64'), data), 0);
  assert.match(parts[2], /filename\*=UTF-8''%E5%B7%A5%E8%89%BA%E5%8D%95\.pdf/);
  assert.ok(s.trimEnd().endsWith('--BB--'));
  for (const line of s.split('\r\n')) assert.ok(line.length <= 200, 'no overlong line');
});

test('a file name or subject cannot add a header', () => {
  const s = buildMime({ from: 'a@x.com', to: 'b@y.com', subject: 'Hi\r\nBcc: evil@z.com', body: 'x', files: [{ filename: 'a.pdf"\r\nBcc: evil@z.com', mime: 'application/pdf', data: Buffer.from('x') }], boundary: 'BB' }).toString('utf8');
  assert.doesNotMatch(s, /\r\nBcc:/);
  assert.equal(safeName('a/b\\c"d.pdf'), 'a_b_c_d.pdf');
});

test('Outlook carries less than Gmail', () => { assert.ok(capFor('email_m365') < capFor('email_gmail')); assert.equal(capFor(null), capFor('email_gmail')); });

const rec = (id: string, kind: string, o: Partial<{ storage_path: string | null; confirmed_at: string | null; source: string }> = {}) => ({ id, kind, storage_path: 'p/' + id, filename: id + '.pdf', bytes: 10, confirmed_at: null, source: 'upload', ...o });
test('the whole pack offers the confirmed tech pack ticked, never a costing, a brief or an older version', () => {
  const f = packFiles([rec('tp2', 'tech_pack', { confirmed_at: 'x' }), rec('tp1', 'tech_pack', { confirmed_at: 'x' }), rec('c', 'costing'), rec('b', 'brief'), rec('art', 'reference'), rec('spec', 'spec'), rec('bom', 'bom', { confirmed_at: 'x' }), rec('typed', 'photo', { storage_path: null }), rec('pc', 'photo', { source: 'portal' })], false, 'tp2');
  assert.deepEqual(f.map((x) => x.id), ['tp2', 'art', 'bom']);
  assert.deepEqual(f.filter((x) => x.ticked).map((x) => x.id), ['tp2']);
});
test('an extract is never offered the tech pack, a spec or a BOM file, and nothing is ticked', () => {
  const f = packFiles([rec('tp2', 'tech_pack', { confirmed_at: 'x' }), rec('bom', 'bom', { confirmed_at: 'x' }), rec('art', 'reference'), rec('lab', 'test_report')], true, 'tp2');
  assert.deepEqual(f.map((x) => x.id), ['art', 'lab']);
  assert.ok(f.every((x) => !x.ticked));
});
