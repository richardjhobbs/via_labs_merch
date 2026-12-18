import { test } from 'node:test';
import assert from 'node:assert/strict';
import { identityFromCard } from './identity';

test('identity from an agent card', () => {
  const card = { extensions: [{ name: 'erc-8004', params: { agentId: '1238243', agentWallet: '0x4232a4fc9654e6d024aefd9ecfb68d5fb7834844' } }] };
  const i = identityFromCard(card, 'rh-goods-and-supply', 'https://app.getvia.xyz');
  assert.equal(i.state, 'ready');
  assert.equal(i.verifyUrl, 'https://8004scan.io/agents/base/1238243');
  assert.equal(i.walletUrl, 'https://basescan.org/address/0x4232a4fc9654e6d024aefd9ecfb68d5fb7834844');
  assert.equal(i.cardUrl, 'https://app.getvia.xyz/makers/rh-goods-and-supply/.well-known/agent-card.json');
});

test('a pending or odd card shows no identity', () => {
  assert.equal(identityFromCard({ extensions: [{ name: 'erc-8004', params: { status: 'pending' } }] }, 'abc').state, 'pending');
  const odd = identityFromCard({ extensions: [{ name: 'erc-8004', params: { agentId: '<script>', agentWallet: 'x' } }] }, 'abc');
  assert.equal(odd.state, 'pending');
  assert.equal(odd.wallet, undefined);
});
