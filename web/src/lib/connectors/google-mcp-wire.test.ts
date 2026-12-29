import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApprovalNeeded, callBody, readBody, resultOf, pollQuery, arrivedSince, skipReason, whenOf } from './google-mcp-wire';

test('a call carries its capabilities every time, and a replay carries Google\'s state beside the same arguments', () => {
  const first = callBody('send_message', { to: ['a@b.co'] });
  assert.deepEqual(first.params._meta['io.modelcontextprotocol/clientCapabilities'], { elicitation: { form: {} } });
  assert.equal('requestState' in first.params, false);
  const again = callBody('send_message', { to: ['a@b.co'] }, { state: 'S', choice: 'ALLOW_ONCE' }) as { params: Record<string, unknown> };
  assert.deepEqual(again.params.arguments, first.params.arguments);
  assert.equal(again.params.requestState, 'S');
  assert.deepEqual(again.params.inputResponses, { approval_choice: { action: 'accept', content: { approval_choice: 'ALLOW_ONCE' } } });
});

test('an answer is read as JSON or as an event stream', () => {
  const payload = { jsonrpc: '2.0', id: 1, result: { resultType: 'complete', structuredContent: { id: 'm1', threadId: 't1' } } };
  assert.deepEqual(resultOf(readBody(JSON.stringify(payload), 'application/json')), { id: 'm1', threadId: 't1' });
  assert.deepEqual(resultOf(readBody(`event: message\ndata: ${JSON.stringify(payload)}\n\n`, 'text/event-stream; charset=utf-8')), { id: 'm1', threadId: 't1' });
  assert.deepEqual(resultOf(readBody(JSON.stringify({ result: { content: [{ type: 'text', text: '{"threads":[]}' }] } }), 'application/json')), { threads: [] });
});

test('Google\'s question is raised with its state and its own choices, never answered here', () => {
  const p = { result: { resultType: 'input_required', requestState: '{"elicitationId":"e"}', inputRequests: { approval_choice: { method: 'elicitation/create', params: { mode: 'form', message: 'To: x@y.com', requestedSchema: { properties: { approval_choice: { title: 'Allow VIA Merch to use send_message?', enum: ['ALLOW_ONCE', 'ALLOW_AUDIENCE_ALWAYS', 'DENY_ONCE'], enumNames: ['Allow once', 'Always allow for this recipient', "Don't allow"] } } } } } } } };
  assert.throws(() => resultOf(p), (e: unknown) => e instanceof ApprovalNeeded && e.state === '{"elicitationId":"e"}' && e.preview === 'To: x@y.com' && e.choices.length === 3 && e.choices[1].label === 'Always allow for this recipient');
});

test('a refused or failed tool call is an error, not empty data', () => {
  assert.throws(() => resultOf({ error: { code: -32003, message: 'MissingRequiredClientCapability' } }), /MissingRequiredClientCapability/);
  assert.throws(() => resultOf({ result: { isError: true, content: [{ type: 'text', text: 'permission denied' }] } }), /permission denied/);
  assert.throws(() => resultOf(readBody('', 'text/event-stream')), /no result/);
});

test('a pass searches from the day before the cursor, in the inbox or under the chosen label', () => {
  const since = Date.UTC(2027, 1, 1, 0, 30);
  assert.equal(pollQuery({ filter: 'known' }, since), 'in:inbox after:2027/01/31');
  assert.equal(pollQuery({ filter: 'label', label: 'VIA Merch/Orders' }, since), 'label:via-merch-orders after:2027/01/31');
});

test('only mail that arrived since the cursor counts, oldest first, and our own or unknown mail is skipped', () => {
  const since = Date.UTC(2027, 1, 1, 12);
  const msgs = [{ id: 'new', internalDate: String(since + 60_000) }, { id: 'old', internalDate: String(since - 3_600_000) }, { id: 'overlap', date: new Date(since - 300_000).toISOString() }];
  assert.deepEqual(arrivedSince(msgs, since).map((m) => m.id), ['overlap', 'new']);
  assert.equal(whenOf({ id: 'x' }), 0);
  assert.equal(skipReason({ id: 'a', sender: 'me@co.com', labelIds: ['SENT'] }, 'me@co.com', true), 'sent_or_spam');
  assert.equal(skipReason({ id: 'a', sender: 'Me@co.com' }, 'me@co.com', true), 'own_address');
  assert.equal(skipReason({ id: 'a', sender: 'x@other.com' }, 'me@co.com', false), 'unknown_sender');
  assert.equal(skipReason({ id: 'a', sender: 'buyer@brand.com', labelIds: ['INBOX'] }, 'me@co.com', true), null);
});

test('a document holds a message back, an image alone does not', async () => {
  const { worthWaiting } = await import('./google-mcp-wire');
  assert.equal(worthWaiting(['SS27-014 tech pack.pdf', 'image001.png']), true);
  assert.equal(worthWaiting(['measurements.XLSX']), true);
  assert.equal(worthWaiting(['image001.png', 'logo.jpg']), false);
  assert.equal(worthWaiting([]), false);
});
