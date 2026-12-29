import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameMail } from './mail-twin';
import { gmailConfirm, filterChunks, headerOf } from './forward-rules';

test('two copies of one message are told by Message-ID, else by subject and opening text', () => {
  assert.equal(sameMail({ subject: 'x', mid: '<a1@mail.example>', text: 'one' }, { subject: 'y', mid: 'A1@mail.example', text: 'two' }), true);
  assert.equal(sameMail({ subject: 'x', mid: '<a1@mail.example>', text: 'same text here ok' }, { subject: 'x', mid: '<b2@mail.example>', text: 'same text here ok' }), false);
  assert.equal(sameMail({ subject: 'Fwd: SS27-014 tech pack', mid: null, text: 'Hi, please find the tech pack attached.\nRegards' }, { subject: 'SS27-014 tech pack', mid: '<z@x>', text: 'Hi,  please find the tech pack attached. Regards' }), true);
  assert.equal(sameMail({ subject: 'SS27-014', mid: null, text: 'Hi, please find the tech pack attached.' }, { subject: 'SS27-015', mid: null, text: 'Hi, please find the tech pack attached.' }), false);
  assert.equal(sameMail({ subject: 'hello', mid: null, text: 'ok' }, { subject: 'hello', mid: null, text: 'ok' }), false);
});

test("Gmail's forwarding confirmation gives the code and the mailbox that asked", () => {
  assert.deepEqual(gmailConfirm('forwarding-noreply@google.com', '(#417834093) Gmail Forwarding Confirmation - Receive Mail from anna@example.com', ''), { code: '417834093', account: 'anna@example.com' });
  assert.deepEqual(gmailConfirm('forwarding-noreply@google.com', 'Gmail Forwarding Confirmation', 'anna@example.com has requested to automatically forward mail to your email address.\nConfirmation code: 55512345'), { code: '55512345', account: 'anna@example.com' });
  assert.equal(gmailConfirm('someone@example.com', '(#417834093) Gmail Forwarding Confirmation - Receive Mail from anna@example.com', ''), null);
  assert.equal(gmailConfirm('forwarding-noreply@google.com', 'Hello', 'no code'), null);
});

test('the filter text lists every sender and is split when long', () => {
  assert.deepEqual(filterChunks(['brand.com', 'mill.cn']), ['from:(brand.com OR mill.cn)']);
  assert.deepEqual(filterChunks([]), []);
  const many = Array.from({ length: 200 }, (_, i) => `company-number-${i}.example.com`);
  const chunks = filterChunks(many);
  assert.ok(chunks.length > 1 && chunks.every((c) => c.length <= 1400 && c.startsWith('from:(') && c.endsWith(')')));
  assert.equal(chunks.join(' ').split('example.com').length - 1, 200);
});

test('a header is read from either shape', () => {
  assert.equal(headerOf({ 'Message-ID': '<a@b>' }, 'message-id'), '<a@b>');
  assert.equal(headerOf([{ name: 'X-Forwarded-For', value: 'me@x.com fw@y' }], 'x-forwarded-for'), 'me@x.com fw@y');
  assert.equal(headerOf(null, 'to'), '');
});
