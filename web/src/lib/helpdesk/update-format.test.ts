import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUpdate, protectImages, splitLead, firstSentence } from './update-format';

const BODY = `Every style now has an Our costing card. It replaces the spreadsheet.

![The costing card](https://x.test/a.png)

How a merchandiser works with it
- Start from the style. The costing opens with the materials already on the style.
- Confirm, then version. A confirmed costing is fixed.

## Kept confidential
- Costs are seen only by owners.
![Who sees what](https://x.test/b.png)

Open any style to start.`;

test('summary, lead image, headed sections with item headlines, closing paragraph', () => {
  const p = parseUpdate(BODY);
  assert.equal(p.summary, 'Every style now has an Our costing card. It replaces the spreadsheet.');
  assert.deepEqual(p.hero, { caption: 'The costing card', url: 'https://x.test/a.png' });
  assert.equal(p.sections.length, 3);
  assert.equal(p.sections[0].heading, 'How a merchandiser works with it');
  assert.deepEqual(p.sections[0].items[0], { lead: 'Start from the style', text: 'The costing opens with the materials already on the style.' });
  assert.equal(p.sections[1].heading, 'Kept confidential');
  assert.equal(p.sections[1].images[0].url, 'https://x.test/b.png');
  assert.equal(p.sections[2].heading, null);
  assert.deepEqual(p.sections[2].paras, ['Open any style to start.']);
});

test('an old-style update with bullets right after the summary still parses', () => {
  const p = parseUpdate('Intro line here.\n\n- Start from the PO. Lines come across.\n- Use the figures. One button.\n\nAsk us to turn it on.');
  assert.equal(p.summary, 'Intro line here.');
  assert.equal(p.sections[0].heading, null);
  assert.equal(p.sections[0].items.length, 2);
  assert.equal(p.sections[1].paras[0], 'Ask us to turn it on.');
});

test('an item with no full stop has no headline', () => {
  assert.deepEqual(splitLead('Every figure is calculated by the system, never by AI'), { lead: '', text: 'Every figure is calculated by the system, never by AI' });
  assert.equal(splitLead('从款式开始。成本表会带出材料。').lead, '从款式开始。'.replace('。', '') );
});

test('image lines survive translation untouched', () => {
  const { text, restore } = protectImages(BODY);
  assert.ok(!text.includes('https://x.test'));
  const back = restore(text.replace('Every style', 'Jeder Stil').replace('[[IMG2]]', ''));
  assert.ok(back.includes('![The costing card](https://x.test/a.png)'));
  assert.ok(back.includes('![Who sees what](https://x.test/b.png)'));
});

test('first sentence', () => {
  assert.equal(firstSentence('One thing. Two things.'), 'One thing.');
});

test('a link alone on a line is a button, and keeps its address through translation', () => {
  const body = 'Summary here.\n\n[Read the full guide](https://x.test/guide)\n\nA section\n- One. Two.\n\n[Open your workspace](https://x.test/app)\n\n[not a button](http://x.test/plain)';
  const p = parseUpdate(body);
  assert.deepEqual(p.buttons, [{ label: 'Read the full guide', url: 'https://x.test/guide' }, { label: 'Open your workspace', url: 'https://x.test/app' }]);
  assert.equal(p.summary, 'Summary here.');
  const { text, restore } = protectImages(body);
  assert.ok(!text.includes('https://x.test/guide'));
  const back = restore(text.replace('[[BTN1]] Read the full guide', '[[BTN1]] Den Leitfaden lesen').replace(/\[\[BTN2\]\].*/, ''));
  assert.ok(back.includes('[Den Leitfaden lesen](https://x.test/guide)'));
  assert.ok(back.includes('[Open your workspace](https://x.test/app)'));
});
