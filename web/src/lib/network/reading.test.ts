import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDraft, mergeDraft, type ReadRaw } from './reading';
import { normalUrl, privateAddress, htmlText } from './site-read';

const raw: ReadRaw = {
  is_company_material: true, name: 'Saigon Knit Co., Ltd.', trading_name: 'Saigon Knit', type: 'factory',
  about: 'Knitwear factory in Ho Chi Minh City making sweaters and cardigans for European brands since 2004.',
  website: 'http://saigonknit.example', founded_year: '2004', headcount: '200_1000', languages: ['en', 'VI', 'xx1'],
  facilities: [{ name: 'Main plant', country: 'vn', city: 'Ho Chi Minh City', os_id: '' }, { name: 'X', country: 'Vietnam', city: '', os_id: '' }],
  categories: ['knitwear', 'knitwear'], processes: ['flat_knitting'], materials: ['wool', 'cashmere'], segments: ['women'],
  price_tier: 'not_stated', moq_per_style: '300', moq_per_colour: '', capacity: '50k_200k', dev_lead_days: '14', bulk_lead_days: 'about 60',
  incoterms: ['FOB'], ports: ['Cat Lai'], certifications: [{ code: 'oeko_tex_100', valid_until: '2027-03-01' }, { code: 'amfori_bsci', valid_until: '' }],
  markets: ['DE', 'Germany'], want_categories: [], want_note: '', unclear: ['Minimum per colour not stated', ' '],
};

test('a reading becomes a draft with only what the sources state', () => {
  const { draft, unclear } = toDraft(raw);
  assert.equal(draft.name, 'Saigon Knit Co., Ltd.');
  assert.equal(draft.website, 'https://saigonknit.example');
  assert.equal(draft.founded_year, 2004);
  assert.deepEqual(draft.languages, ['en', 'vi']);
  assert.deepEqual(draft.facilities, [{ name: 'Main plant', country: 'VN', city: 'Ho Chi Minh City' }]);
  assert.deepEqual(draft.categories, ['knitwear']);
  assert.equal(draft.price_tier, undefined);
  assert.equal(draft.moq_per_style, 300);
  assert.equal(draft.moq_per_colour, undefined);
  assert.equal(draft.bulk_lead_days, undefined);
  assert.deepEqual(draft.markets, ['DE']);
  assert.deepEqual(draft.certifications?.map((c) => c.source), ['stated', 'stated']);
  assert.deepEqual(draft.wants?.categories, ['knitwear']);
  assert.deepEqual(unclear, ['Minimum per colour not stated']);
});

test('a new reading replaces what it states, keeps the rest and never drops ESG certificates or the business wanted', () => {
  const prev = { name: 'Old', about: 'An earlier description of the company that a person wrote.', moq_per_colour: 150, ports: ['Hai Phong'],
    certifications: [{ code: 'grs' as const, valid_until: '2027-01-01', source: 'esg' as const }, { code: 'oeko_tex_100' as const, valid_until: '2027-02-01', source: 'esg' as const }],
    wants: { categories: ['outerwear' as const], min_order_usd: 20000, note: 'Larger programmes' } };
  const { draft: read } = toDraft(raw);
  const esg = [prev.certifications[0], prev.certifications[1]];
  const { draft, filled } = mergeDraft(prev, read, esg);
  assert.equal(draft.name, 'Saigon Knit Co., Ltd.');
  assert.equal(draft.moq_per_colour, 150);
  assert.deepEqual(draft.ports, ['Cat Lai']);
  const certs = new Map(draft.certifications!.map((c) => [c.code, c]));
  assert.equal(certs.get('oeko_tex_100')!.source, 'esg');
  assert.equal(certs.get('grs')!.source, 'esg');
  assert.equal(certs.get('amfori_bsci')!.source, 'stated');
  assert.deepEqual(draft.wants, { categories: ['outerwear'], min_order_usd: 20000, note: 'Larger programmes' });
  assert.ok(filled.includes('about') && !filled.includes('moq_per_colour'));
});

test('only public web addresses are read', () => {
  assert.equal(normalUrl('saigonknit.example')?.toString(), 'https://saigonknit.example/');
  assert.equal(normalUrl('ftp://x.example'), null);
  assert.equal(normalUrl('https://user:pw@x.example'), null);
  assert.equal(normalUrl('https://x.example:8080/'), null);
  assert.equal(normalUrl('localhost'), null);
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', 'nonsense']) assert.ok(privateAddress(ip), ip);
  for (const ip of ['8.8.8.8', '89.167.89.219', '2606:4700::1111']) assert.ok(!privateAddress(ip), ip);
});

test('a page is read as its visible text and links', () => {
  const h = htmlText('<html><head><title>Saigon Knit</title><meta name="description" content="Knitwear &amp; more"><style>.x{}</style></head><body><script>alert(1)</script><h1>About us</h1><p>Since 2004.</p><a href="/factory">Our factory</a></body></html>', 'https://saigonknit.example/');
  assert.equal(h.title, 'Saigon Knit');
  assert.equal(h.desc, 'Knitwear & more');
  assert.ok(h.text.includes('About us') && h.text.includes('Since 2004.') && !h.text.includes('alert'));
  assert.ok(h.links[0].startsWith('https://saigonknit.example/factory'));
});
