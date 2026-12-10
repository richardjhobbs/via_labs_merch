import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packJson, gradeOf, sampleReviewJson } from './exchange-json';
import type { Pack } from './pack';

const pack: Pack = { extract: true, style: { code: 'X-1', name: 'Tee' }, version: 2, customer: null, head: { season: 'SS27', category: null, description: null, gender: null, sizes: null, fabric: null, label: null, date: null }, colourways: [], printColours: [], bom: [{ kind: 'fabric', item: 'Body', description: null, composition: '100% cotton', construction: null, weight: '220 gsm', colour: null, placement: null, qty: null }], poms: [], construction: [], labelling: null, packaging: null, testing: null, notes: null, clar: { general: [], materials: [{ area: 'bom', ref: 'Body', detail: 'Two weights', answer: '220 gsm', decided_at: '2026-12-10' }], measurements: [], construction: [] } };

test('an extract names no customer and keeps the confirmed answer as a clarification', () => {
  const j = packJson(pack, { from: 'Us', to: 'Mill', generated_at: '2026-12-10T00:00:00Z' });
  assert.equal(j.format, 'via.merch.materials_extract');
  assert.equal(j.style.customer, null);
  assert.equal(j.clarifications[0].instruction, '220 gsm');
  assert.equal(JSON.stringify(j).includes('target'), false);
});

test('grading reads to numbers by size', () => {
  assert.deepEqual(gradeOf('S:54, L:60.5'), { S: 54, L: 60.5 });
  assert.equal(gradeOf(''), null);
});

test('a sample review carries no decision, only the request for one', () => {
  const j = sampleReviewJson({ code: 'X-1', name: null, season: null, sample: { type: 'proto', round: 1, size: 'M', colourway: null, maker: null, made_to_version: 1, dispatch: null }, rows: [{ code: 'A', name: 'Chest', spec: 57, tolm: 1, tolp: 1, measured: 57.5, unit: 'cm', pass: true, comment: null }], comments: null, preparedBy: 'P' }, { from: 'Us', to: 'Brand', generated_at: 'now' });
  assert.equal(j.decision.given, null);
  assert.equal(j.measurements[0].difference, 0.5);
});
