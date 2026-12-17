import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.MERCH_TOKEN_KEY = Buffer.alloc(32, 7).toString('base64');
import { cookieOk, cookieValue, passOk } from './structure-gate';
import { STRUCTURE_DOC } from './structure-doc';

test('the /structure gate takes only the password', () => {
  assert.equal(passOk('0000'), false);
  assert.equal(passOk(''), false);
});

test('the /structure gate opens only for its own cookie', () => {
  assert.equal(cookieOk(cookieValue()), true);
  assert.equal(cookieOk(undefined), false);
  assert.equal(cookieOk('x'), false);
  assert.equal(cookieOk(cookieValue().slice(0, -1) + 'A'), false);
});

test('/structure serves a whole document that search engines are told to leave', () => {
  assert.ok(STRUCTURE_DOC.startsWith('<!DOCTYPE html>'));
  assert.ok(STRUCTURE_DOC.includes('noindex'));
  assert.ok(STRUCTURE_DOC.trimEnd().endsWith('</html>'));
});
