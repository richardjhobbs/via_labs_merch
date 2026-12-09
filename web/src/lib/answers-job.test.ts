import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAnswers } from './answers-job';

const msg = 'Bonjour,\n\nGrammage: 140 g/m² comme proposé. Pour le col, nous préférons   2,5 cm.\nMerci';
const a = (point: number, quote: string, source: 'message' | 'attachment' = 'message', complete = true) => ({ point, answer: 'x confirmed', quote, source, complete });

test('a proposed answer is kept only when its quote is in the customer\'s message', () => {
  const out = checkAnswers({ answers: [a(1, 'Grammage: 140 g/m² comme proposé.'), a(2, 'nous préférons 2,5 cm'), a(3, 'la doublure est en viscose')] }, 5, msg, false);
  assert.deepEqual(out.map((x) => x.point), [1, 2]);
});

test('a point outside the list, or named twice, is dropped', () => {
  const out = checkAnswers({ answers: [a(0, 'Merci'), a(9, 'Merci'), a(2, 'Merci'), a(2, 'Bonjour')] }, 5, msg, false);
  assert.deepEqual(out.map((x) => x.point), [2]);
});

test('what an attachment shows counts only when the message has an attachment', () => {
  const q = 'In the attachment: the sleeve length is marked 64 cm in red';
  assert.equal(checkAnswers({ answers: [a(1, q, 'attachment')] }, 3, msg, false).length, 0);
  const out = checkAnswers({ answers: [a(1, q, 'message')] }, 3, msg, true);
  assert.equal(out.length, 1);
  assert.equal(out[0].source, 'attachment');
});

test('nothing from the model means nothing proposed', () => {
  assert.deepEqual(checkAnswers(null, 3, msg, true), []);
});
