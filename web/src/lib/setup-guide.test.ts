import test from 'node:test';
import assert from 'node:assert/strict';
import { GUIDE, guideFor } from './setup-guide';

test('every locale of the set-up guide lines up with the English', () => {
  for (const l of ['de', 'bn', 'zh', 'vi', 'es', 'ja']) {
    const g = guideFor(l, 'Nova');
    assert.equal(g.length, GUIDE.length);
    g.forEach((s, i) => {
      assert.equal(s.id, GUIDE[i].id);
      assert.equal(s.steps.length, GUIDE[i].steps.length, `${l} ${s.id}`);
      assert.notEqual(s.title, GUIDE[i].title.replaceAll('{agent}', 'Nova'), `${l} ${s.id} is translated`);
      assert.ok(!JSON.stringify(s).includes('{agent}'), `${l} ${s.id} name filled in`);
    });
  }
});

test('the guide names the company agent and falls back to English', () => {
  const g = guideFor('xx', 'Nova');
  assert.ok(g[0].what.startsWith('Nova is the one agent'));
  assert.ok(g.every((s) => s.path.startsWith('/')));
});
