import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugBase } from './join-network';

test('a workspace slug from a company name', () => {
  assert.equal(slugBase('RH Goods & Supply Co., Ltd.'), 'rh-goods-supply-co-ltd');
  assert.equal(slugBase('Công ty May Việt'), 'cong-ty-may-viet');
  assert.equal(slugBase('东莞制衣'), 'maker-co');
  assert.equal(slugBase('A1'), 'maker-a1');
  assert.ok(/^[a-z0-9-]{3,40}$/.test(slugBase('x'.repeat(200))));
});
