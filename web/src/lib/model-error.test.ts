import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelErrorKind, isKeyError } from './llm';

const err = (message: string, status?: number) => Object.assign(new Error(message), status ? { status } : {});

test('a rejected key is a key error', () => {
  assert.equal(modelErrorKind(err('401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}', 401)), 'key');
  assert.equal(modelErrorKind(err('invalid x-api-key')), 'key');
  assert.ok(isKeyError('invalid x-api-key')); assert.ok(!isKeyError(null));
});
test('an account out of credit reads as the key failing', () => {
  assert.equal(modelErrorKind(err('400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}', 400)), 'key');
});
test('busy and down are told apart', () => {
  assert.equal(modelErrorKind(err('rate_limit_error', 429)), 'busy');
  assert.equal(modelErrorKind(err('overloaded_error', 529)), 'down');
  assert.equal(modelErrorKind(err('api_error', 500)), 'down');
});
test('anything else is left to the caller', () => {
  assert.equal(modelErrorKind(err('tenant not found')), undefined);
});
