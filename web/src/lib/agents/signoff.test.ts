import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signOff } from './signoff';

const who = { agent: 'Rhea', signer: 'Richard Hobbs', company: 'RH Goods and Supply' };
test('the agent never signs: the person and the company do', () => {
  assert.equal(signOff('Hello,\n\nPlease confirm 240 gsm.\n\nBest regards,\nRhea', who), 'Hello,\n\nPlease confirm 240 gsm.\n\nBest regards,\nRichard Hobbs\nRH Goods and Supply');
  assert.equal(signOff('Hello,\n\nPlease confirm.\n\nKind regards,\nRhea\nMerchandising agent, RH Goods and Supply\n', who), 'Hello,\n\nPlease confirm.\n\nKind regards,\nRichard Hobbs\nRH Goods and Supply');
});
test('a message with no name gets one, and one already right is not doubled', () => {
  assert.equal(signOff('Hello,\n\nPlease confirm the sage reference.', who), 'Hello,\n\nPlease confirm the sage reference.\n\nRichard Hobbs\nRH Goods and Supply');
  const done = 'Hello,\n\nThanks.\n\nBest regards,\nRichard Hobbs\nRH Goods and Supply';
  assert.equal(signOff(done, who), done);
});
test('with nobody to name, the company signs', () => {
  assert.equal(signOff('Hello,\n\nThanks.\n\nBest regards,\nRhea', { ...who, signer: null }), 'Hello,\n\nThanks.\n\nBest regards,\nRH Goods and Supply');
});
test('the agent named inside the message is left alone', () => {
  const b = 'Hello,\n\nRhea read the tech pack and these points are open: the fabric weight is given twice and the sage reference is missing from the colour table.';
  assert.ok(signOff(b, who).startsWith(b));
});
import { greet } from './signoff';
test('a name saved with a title is never greeted by the title alone', () => {
  assert.equal(greet('Xin chào,\n\nPO 77.', 'Mr. Phuong '), 'Xin chào Mr. Phuong,\n\nPO 77.');
  assert.equal(greet('Xin chào Mr.,\n\nPO 77.', 'Mr. Phuong'), 'Xin chào Mr. Phuong,\n\nPO 77.');
  assert.equal(greet('Hello,\n\nThanks.', 'Mr.Phuong'), 'Hello Mr. Phuong,\n\nThanks.');
  assert.equal(greet('Hello,\n\nThanks.', 'Mr.'), 'Hello,\n\nThanks.');
});

test('the greeting names the contact', () => {
  assert.equal(greet('Hello,\n\nWe have reviewed the tech pack.', 'Anna Schmidt'), 'Hello Anna,\n\nWe have reviewed the tech pack.');
  assert.equal(greet('Hi Anna,\n\nThanks.', 'Anna Schmidt'), 'Hi Anna,\n\nThanks.');
  assert.equal(greet('We have reviewed the tech pack, and it is clear.', 'Anna Schmidt'), 'We have reviewed the tech pack, and it is clear.');
  assert.equal(greet('Hello,\n\nThanks.', null), 'Hello,\n\nThanks.');
});
