# VIA Merch: current built baseline (repo at 675709b, 9 December 2026) for the expansion roadmap

Sources are the repository (paths relative to `/home/user/via_labs_merch`) and two Notion build logs. Link targets are repo paths or Notion URLs. "BL1" = [Build Log - VIA Merch (Phase 1+)](https://app.notion.com/p/408dbc7b67f28125bcd0c38ce332029f), "BL72" = [Build Log - VIA Merch (Phase 72+)](https://app.notion.com/p/430dbc7b67f2816db942f9361dc6c269).

## 1. What do the data model and code already cover for each of the six areas?

### Takeaway
Area (a) has the strongest base (records pipeline, tech pack reader, image and PDF reading, Deepgram dictation), but audio and video are not stored or read as artefacts anywhere. Areas (b), (c), (d), (e), (f) have almost no schema: they exist only as catalogue entries flagged `request`, free-text fields, a commercial-document reader that stores nothing, and one ESG template line.

### Cited Findings

**(a) Multi-format input**
- Every development artefact is a `merch.records` row: `track`, `kind`, `style_id`, `order_id`, `sample_id`, `material_id`, `version`, `supersedes_id`, `title`, `source`, `source_message_id`, `source_ref`, `storage_path`, `filename`, `mime`, `bytes`, `sha256`, `lang`, `parsed jsonb`, `confirmed_by`, `confirmed_at`, `created_by`, `created_by_name`, plus `read_status` (pending, done, failed, skipped) — [0016](supabase/migrations/0016_development_tracks.sql), [0018](supabase/migrations/0018_records_read_status.sql), [records.ts](web/src/lib/records.ts)
- Readable file types are fixed by one regex: `READABLE_FILE = /\.(pdf|xlsx?|xlsm|csv|png|jpe?g|webp)$/i`; 3D files (`glb|gltf|usdz|obj|fbx|zprj|zpac|bw|bwg`) are stored and never read — [records.ts](web/src/lib/records.ts)
- `documentContent()` turns spreadsheets into CSV text (cut at 30,000 characters), sends PDFs as a `document` block and PNG/JPEG/WebP as an `image` block, and returns null for anything else — [documents.ts](web/src/lib/documents.ts)
- `readRecordJob()` has exactly two readers: `CostingSchema` when `kind === 'costing'`, and `TechPackSchema` for every other readable kind (so a `fit_comment`, `measurement_sheet`, `photo`, `scan`, `test_report` or `inspection_report` file is read with the tech pack schema; there is no schema for comments, measurement sheets or inspection reports) — [records.ts](web/src/lib/records.ts)
- Extraction model is Haiku (`SMALL_MODEL = 'claude-haiku-5-5'`) through `extract()` with a Zod structured output, `maxTokens` 16000 for tech packs and 8000 for costings — [llm.ts](web/src/lib/llm.ts), [records.ts](web/src/lib/records.ts)
- Voice exists only as dictation into the Ask box: `transcribe()` calls Deepgram `nova-3` (`DEEPGRAM_API_KEY`, `DEEPGRAM_MODEL`), language hint from the app locale, Bengali sent as `language=multi`, cost booked at $0.0043 a minute, "Audio is not stored"; route `/api/transcribe` caps at `MAX_BYTES = 4_000_000` — [llm.ts](web/src/lib/llm.ts), [api/transcribe/route.ts](web/src/app/api/transcribe/route.ts), BL1 Phase 63 and 65 ("4 MB / 2 min", "Boss: no Vercel AI Gateway for speech to text")
- WhatsApp webhook parsing recognises `image`, `document`, `audio`, `video` message types but only records a name per attachment (`'photo'`, `'voice note'`, `'video'`) and the caption as text — [whatsapp.ts](web/src/lib/connectors/whatsapp.ts)
- The forwarding address lists attachments by filename in the message text (`[Attached: ...]`); catalogue text says "The text is what the agent reads; photos and voice notes are noted by name" — [resend-inbound/route.ts](web/src/app/api/webhooks/resend-inbound/route.ts), [catalog.ts](web/src/lib/connectors/catalog.ts)
- The public WIP fixer reads chat screenshots (up to `MAX_SHOTS = 10`, scaled to `MAX_SHOT_EDGE = 1600` in the browser) and pasted or exported chat text through `jsonCall` with `images`; media inside a chat .zip is never opened; it never stores a raw file — [fixer/constants.ts](web/src/lib/fixer/constants.ts), [fixer/chat.ts](web/src/lib/fixer/chat.ts), [llm.ts](web/src/lib/llm.ts), CLAUDE.md
- Sample comments today: `samples.comments text`, `samples.note text`, `measurements.comment text`, and partner comments as `records` of kind `fit_comment` or `photo`, source `portal`, with `parsed = { doc: 'comment', text, by, party }` — [0020](supabase/migrations/0020_development_samples.sql), [records.ts](web/src/lib/records.ts)
- Production-side comments have no record model: the plan document says comment-sheet compilation "is the agent drafting on the Sample comments and approvals stream" — [development-merchandising.md](docs/development-merchandising.md)

**(b) Sector-specific product types**
- Product type is free text only: `styles.category text`, `orders.category text`, and `TechPackSchema.category` described as "product type, e.g. woven shirt, knit dress, denim jacket" — [0016](supabase/migrations/0016_development_tracks.sql), [0001](supabase/migrations/0001_merch_foundation.sql), [records.ts](web/src/lib/records.ts)
- A repo-wide search for swimwear, lingerie, tailor, bed linen, home textile, bra, cup size returned zero hits in `supabase/migrations` and `web/src` — repo grep, 9 Dec 2026
- The reader prompt is garment-only: "You read one garment development document for a merchandising team" — [records.ts](web/src/lib/records.ts)
- `category` is used functionally in two places: desk routing (`DeskRule.by = 'category'`) and the ESG `order_filter` "category text" (e.g. children's products) — [authority.ts](web/src/lib/agents/authority.ts), [compliance-coverage.md](docs/compliance-coverage.md)

**(c) Embellishments and subcontractors**
- No table or column for subcontractor, embellishment, component or artwork. Zero hits for "embellish" anywhere; "subcontract" and "embroider" appear only in one ESG template requirement ("Subcontractor and production site disclosure ... including printing, embroidery and washing") — repo grep; [esg-templates.ts](web/src/lib/esg-templates.ts)
- The nearest structures: `TechPackSchema.print_colours` (added 8 Dec 2026), `bom[].placement`, `construction: string[]`, sample types `strikeoff` and `wash`, and development stream "Lab dips and strike-offs" — [records.ts](web/src/lib/records.ts), [samples.ts](web/src/lib/samples.ts), [tracks.ts](web/src/lib/tracks.ts)
- An order links to exactly three supplier parties: `orders.factory_id`, `orders.mill_id`, `orders.fibre_id`; a sample has one `maker_party_id`; a material has one `supplier_id` — [0001](supabase/migrations/0001_merch_foundation.sql), [0020](supabase/migrations/0020_development_samples.sql)
- `party_kind` values: brand, retailer, store, buying_office, trading, factory, mill, fibre, forwarder, carrier, lab, auditor, other, bank, funder, sample_room, designer, trim_supplier. No printer, embroiderer, laundry or subcontractor kind — [0001](supabase/migrations/0001_merch_foundation.sql), [0009](supabase/migrations/0009_esg_compliance.sql), [0016](supabase/migrations/0016_development_tracks.sql)
- `materials.kind` is limited to fabric, trim, label, packaging, thread, other — [0020](supabase/migrations/0020_development_samples.sql)

**(d) Pattern making, CAD, cutting room**
- Nothing in schema. The only presence is nine catalogue entries in category `design` ("3D design, patterns and cutting"), all `status: 'request'` — [catalog.ts](web/src/lib/connectors/catalog.ts)
- Stated integration research (2 Nov 2026): Browzwear and CLO publish desktop plug-in SDKs; Optitex has an API user role; Lectra has no public developer portal; Style3D claims open APIs on its enterprise tier; Tukatech, Audaces and Jeanologia show no public API. "Lectra is the best first partner: one relationship covers PLM, patterns and cutting." Founder rule: vendor-gated, arranged through the first client that uses the tool — BL1 Phase 13
- No Chinese CAD vendor other than Style3D is in the catalogue (no ET, Bok, Richpeace or similar) — [catalog.ts](web/src/lib/connectors/catalog.ts)
- `PLM_SENDERS` admits mail from `lectra.com` as "Lectra Kubix Link" — [plm.ts](web/src/lib/connectors/plm.ts)
- Production milestone `cut` exists in the fixed enum `merch.milestone_key` (fabric, labdip, fit, pp, cut, inline, final, exf, etd, eta) — [0001](supabase/migrations/0001_merch_foundation.sql)
- `CostingSchema.lines[].consumption` ("usage per garment with unit, e.g. 1.45 m") is the only consumption field — [records.ts](web/src/lib/records.ts)

**(e) Export documents**
- `DocSchema` reads inbound commercial documents of type `proforma_invoice`, `invoice`, `purchase_order`, `company_profile`, `other`, with `lines` (description, qty, unit_price, amount), `freight`, `total`, `incoterm`, `payment_terms`, `lead_time_days`, `hs_code`, `bank`, `milestones`, `closures` — [documents.ts](web/src/lib/documents.ts)
- That flow creates parties and orders after a person checks a review form, and "The original file is not stored; the filename is on the ledger and the order's `meta.document`" (4 MB cap) — CLAUDE.md
- No code generates any outbound document. Outputs today are xlsx/csv/json order export and an ESG report spreadsheet — [api/export/orders/route.ts](web/src/app/api/export/orders/route.ts), [api/export/esg/route.ts](web/src/app/api/export/esg/route.ts)
- Outbound sending carries text only: `sendPending` passes `m.text` to `gmailReply`, `outlookReply`, `sendWhatsApp`, `sendZalo`; no attachment parameter — [outbound.ts](web/src/lib/connectors/outbound.ts)
- Compliance doc states "Tariffs, duties and customs valuation: out of scope" and the landscape file flags US tariffs, EU ICS2 and UK CDS as "not researched" — [compliance-coverage.md](docs/compliance-coverage.md), [compliance-landscape.md](docs/compliance-landscape.md)
- ESG can already carry per-shipment paperwork as tasks: `per_order` requirements at a milestone offset (e.g. "Order origin documents" at `etd` minus 7 days: "Collect fabric and yarn invoices and packing lists back to the spinner") with evidence in bucket `merch-evidence` (4 MB) — [esg-templates.ts](web/src/lib/esg-templates.ts), [0009](supabase/migrations/0009_esg_compliance.sql)
- `orders` holds `fob`, `currency`, `incoterm`, `pol`, `pod`, `destination`, `qty`, `sizes jsonb`, `colours text[]`, `instore_date`, `meta jsonb`; no order-line, carton, shipment, container or invoice table — [0001](supabase/migrations/0001_merch_foundation.sql), [0011](supabase/migrations/0011_partners_destination_ledger_guard.sql)

**(f) Accounting and ERP**
- Zero hits for xero, zoho, quickbooks, tally, kingdee, yonyou, netsuite or "accounting" in schema; one hit in `web/src` — repo grep
- ERP is catalogue-only: Odoo, SAP Business One, Infor M3, ApparelMagic, AIMS360, all `request`. `channel_kind` already has an `erp` value — [catalog.ts](web/src/lib/connectors/catalog.ts), [0001](supabase/migrations/0001_merch_foundation.sql)
- The PLM/ERP tick box and import buttons on uploads are "Demonstration only (founder, 4 Dec 2026): no PLM or ERP connector writes or imports yet" — [system-sync.tsx](web/src/components/system-sync.tsx)

### Inferences
- The cheapest route for (a) is new readers behind `readRecordJob` keyed on `records.kind`, plus widening `READABLE_FILE` and the 20 MB / 30 MB buckets to audio and video; the confirm-then-version flow already exists.
- (c) and (e) both need child tables the model lacks (order or style components; shipments, cartons, invoices). `orders.meta` and `styles.meta` are the only open slots today.
- (b) can start as data (a reader prompt and POM/BOM vocabulary per category) because nothing downstream depends on a category enum.

### Gaps
- Whether the WhatsApp and Zalo webhooks download media bytes was checked only by grep (no media fetch found in `whatsapp.ts` or the webhook routes); not traced line by line.
- Whether forwarded mail attachments are stored (`fileAttachmentAsRecord` accepts source `'forward'`) was not traced; the inbound route appears to record names only.

## 2. Record kinds, schemas, input routes, file types and size limits; audio, video, handwriting

### Takeaway
Fifteen record kinds, ten sources, two extraction schemas. Limits are 30 MB (records), 20 MB (mail attachments), 4 MB (documents, Drive, evidence, dictation). Audio is accepted only as transient dictation; video is accepted nowhere; handwriting has no dedicated handling, though photos are sent to the model as images.

### Cited Findings
- `RECORD_KINDS`: brief, tech_pack, spec, bom, colourway, fit_comment, measurement_sheet, photo, scan, test_report, inspection_report, reference, costing, model_3d, other (database check constraint `records_kind_check` matches) — [records.ts](web/src/lib/records.ts), [0023](supabase/migrations/0023_development_partners_costing.sql)
- `RECORD_SOURCES`: plm, email, upload, forward, drive, whatsapp, zalo, agent, manual, portal — [records.ts](web/src/lib/records.ts)
- `recordKindOf(filename)` guesses kind from the name: 3D extension, then `cost|costing|quot|cbd|price|fob`, image (scan or photo), `bom`, `spec|measure|pom|grading`, `fit|comment`, `brief|mood|inspiration`, `test|report`, else tech_pack — [records.ts](web/src/lib/records.ts)
- Buckets and caps: `merch-development` 31,457,280 bytes; `merch-attachments` 20,971,520; `merch-evidence` 4,194,304; `merch-media` 2,097,152 (PNG, JPEG, WebP); `merch-support` 5,242,880 (PNG, JPEG, WebP, GIF) — [0016](supabase/migrations/0016_development_tracks.sql), [0022](supabase/migrations/0022_mail_attachments.sql), [0009](supabase/migrations/0009_esg_compliance.sql), [0015](supabase/migrations/0015_profile_media.sql), [0030](supabase/migrations/0030_support_desk.sql)
- Code caps: `MAX_RECORD_BYTES = 30 MB`, `MAX_ATTACHMENT_BYTES = 20 MB`, Drive `MAX_BYTES = 4_000_000`, transcribe `MAX_BYTES = 4_000_000`, library upload 4 MB, fixer `MAX_WIP_BYTES` 4 MB and `MAX_CHAT_BYTES` 10 MB — [records.ts](web/src/lib/records.ts), [attachments.ts](web/src/lib/connectors/attachments.ts), [drive.ts](web/src/lib/connectors/drive.ts), [api/transcribe/route.ts](web/src/app/api/transcribe/route.ts), [fixer/constants.ts](web/src/lib/fixer/constants.ts)
- Record uploads go straight from the browser by signed URL (`signedUpload`) because tech packs exceed "Vercel's request body limit on Hobby"; reading runs after the response (`after()`), or through `/api/jobs/read-record` triggered by `records_read_notify` for job-inserted rows — [records.ts](web/src/lib/records.ts), [development-merchandising.md](docs/development-merchandising.md), CLAUDE.md
- Input routes that create records today: browser upload on a style, "Start from a tech pack", Drive picker, Gmail and Outlook attachments from known senders, PLM notification senders, Delogue API (pilot, untested live), partner portal comment — CLAUDE.md, [attachments.ts](web/src/lib/connectors/attachments.ts), [plm.ts](web/src/lib/connectors/plm.ts)
- Mail attachment filter is the same readable regex plus 3D files; other types are skipped, not stored — [attachments.ts](web/src/lib/connectors/attachments.ts)
- Model profile `hk_cn` uses DeepSeek with `deepseek-flash` for images (`image_url` parts) and "never falls back to Claude"; today it is wired for the fixer and support desk only, not for `extract()` — [llm.ts](web/src/lib/llm.ts)
- First live customer feedback on the reader (tonymagnetic inc, 8 Dec 2026): the extractor put a camo print's six colours into colourways; fix added `print_colours`. Learning recorded: "Optional model fields need a home for near-miss data ... or the model forces it into the nearest field" — BL72 Phase 73

### Inferences
- `extract()` is Anthropic-only, so every new reader (handwriting, screenshots, transcripts to tech pack) is unavailable to an `hk_cn` tenant until the provider adapter in the roadmap note exists. Nice Tones is on HK time (see section 7), so this matters for the first clients.
- PDF as a `document` block has no page-splitting in `documentContent()`, although the plan doc said extraction would read "page by page"; very long tech packs depend on the model's document limits.

### Gaps
- No test or prompt in the repo addresses handwriting accuracy; no evidence either way on how well handwritten notes are read.
- Deepgram is not confirmed for long recordings or meeting audio; only short dictation (2 minutes) is built.

## 3. How the tech pack schema represents BOM, POM, construction, artwork, colourways, sizes, grading

### Takeaway
One flat `TechPackSchema` of strings, normalised to `TechPack`. BOM and POM are arrays; grading is a single string per POM; artwork exists only as `print_colours`. Nothing is garment-type specific.

### Cited Findings
- Header fields: `kind` (tech_pack, brief, spec, bom, other), `style_code`, `style_name`, `season`, `customer`, `version_label`, `date`, `category`, `description`, `gender`, `sizes` ("size range as printed, e.g. XS-XL or 34-44"), `fabric_summary`, `labelling`, `packaging`, `testing`, `notes`, `target_price`, `currency`, `target_delivery`, `lang` — [records.ts](web/src/lib/records.ts)
- `bom[]`: `kind` (fabric, trim, label, packaging, thread, other), `item`, `description`, `composition`, `construction`, `weight`, `colour`, `supplier`, `placement`, `qty` — [records.ts](web/src/lib/records.ts)
- `poms[]`: `code`, `name`, `tol_minus`, `tol_plus`, `unit` (cm or in), `base_size`, `base_value`, `by_size` (other sizes as one string "S:50, M:52, L:54") — [records.ts](web/src/lib/records.ts)
- `construction: string[]` ("construction, make and finishing notes, one per line, as written"); `translations` keyed by language hold translated construction and notes — [records.ts](web/src/lib/records.ts)
- `colourways[]` and `print_colours[]`: each `name`, `code`, `standard` (Pantone, Coloro or lab dip reference) — [records.ts](web/src/lib/records.ts)
- `num()` parses inch fractions ("27 1/2", "27½") and comma decimals — [records.ts](web/src/lib/records.ts)
- `diffTechPack()` compares versions by area: `bom`, `pom`, `colourway`, `construction`, `detail`; it does not diff `print_colours` or `by_size` — [records.ts](web/src/lib/records.ts)
- Measurement model: `merch.measurements` (`sample_id`, `pom_code`, `pom_name`, `size`, `spec`, `tol_minus`, `tol_plus`, `measured`, `unit`, `pass`, `comment`); `specRows()` takes the spec for a size by parsing `by_size` — [0020](supabase/migrations/0020_development_samples.sql), [samples.ts](web/src/lib/samples.ts)
- `CostingSchema`: header (`supplier`, `currency`, `incoterm`, `port`, `quantity`, `moq`, `lead_time`), `lines[]` with `group` (fabric, trim, labour, packing, testing, freight, overhead, profit, other), `item`, `consumption`, `unit_price`, `amount`, `note`, then `materials_total`, `labour_total`, `total_cost`, `price`, `target_price`, `margin_pct`, `valid_until` — [records.ts](web/src/lib/records.ts)
- BOM lines become `merch.materials` rows from the confirmed tech pack, with `status`, `supplier_id`, `moq`, `lead_days`, `price`, `tech_pack_record_id` — [0020](supabase/migrations/0020_development_samples.sql)

### Inferences
- Lingerie (cup and band sizing), tailoring (drop, canvas, many more POMs) and bed linen (dimensions, thread count, no gender or fit rounds) all strain `sizes` as one string and `by_size` as a flat list; a size matrix would need a schema change and a diff change together.
- An embellishment has no natural home: it is neither a BOM `kind` nor a construction line with a supplier, placement, technique, size and artwork file. `print_colours` shows the pattern for adding one (new optional array, new view section, prompt sentence).

### Gaps
- No artwork file linkage (an artwork image tied to a placement) exists; not found in schema or code.

## 4. Concepts searched for: subcontractor, component, embellishment, pattern, marker, consumption, cutting, packing list, carton, shipment, invoice, HS code, incoterm, payment terms, L/C, accounting

### Takeaway
Only incoterm, HS code, payment terms, invoice (as a document type read on intake) and consumption (in costings) exist in code; of those only `orders.incoterm` is a database column. Everything else is absent or appears only in catalogue text, ESG template text or demo messages.

### Cited Findings
- Present as columns: `orders.incoterm text`, `orders.fob numeric(12,4)`, `orders.pol`, `orders.pod`, `orders.destination` — [0001](supabase/migrations/0001_merch_foundation.sql), [0011](supabase/migrations/0011_partners_destination_ledger_guard.sql)
- Present in extraction only (not stored as columns): `DocSchema.hs_code`, `DocSchema.payment_terms`, `DocSchema.incoterm`, `DocSchema.type = 'invoice' | 'proforma_invoice'`; `CostingSchema.incoterm`, `CostingSchema.lines[].consumption` — [documents.ts](web/src/lib/documents.ts), [records.ts](web/src/lib/records.ts)
- Absent (zero hits in `supabase/migrations`): subcontract, embellish, embroider, marker, consumption, yield, cutting, packing list, carton, HS code, payment terms, letter of credit or L/C, certificate of origin, any accounting system name — repo grep, 9 Dec 2026
- "shipment" in schema is only a sample type (`samples.type = 'shipment'`); "wash" likewise — [0020](supabase/migrations/0020_development_samples.sql)
- "pattern", "marker", "cutting", "grading" appear only in catalogue copy (Optitex, Lectra, Gerber AccuMark, Audaces) — [catalog.ts](web/src/lib/connectors/catalog.ts)
- "carton" appears only in a demo message and the `search_knowledge` tool description ("labelling, testing, packing, carton marks, documents") — [proactive.ts](web/src/lib/agents/proactive.ts), [tools.ts](web/src/lib/agents/tools.ts)
- Bank details: `merch.party_bank_accounts` exists with strict rules (see section 8) — [0007](supabase/migrations/0007_party_bank_accounts.sql)
- `orders.meta` keys in use: `path`, `factory_proposal`, `handover`, `document`; `styles.meta`: `provisional`, `from_tech_pack`, `customer_name`, `duplicate_of`; `parties.meta`: `closures`, `products` — repo grep; CLAUDE.md; BL1 Phase 60 and 62

### Inferences
- An export-document feature must add its own data: order lines by colour and size, cartons, shipments and seller invoice numbers are not derivable from `orders.qty` and `orders.sizes jsonb` alone.

### Gaps
- `orders.sizes jsonb` structure in live data was not inspected (no database read was run).

## 5. Gates, approval levels, streams, role checks, and where a two-step approval would fit

### Takeaway
Gates are L0 to L3 per (tenant, track, stream) with an optional `locked` cap; three production streams and two development streams are locked at L1. A draft has a single decision by any non-viewer member. There is no two-person approval on drafts today; the closest precedents are bank account confirmation, ESG report approval and layer escalation.

### Cited Findings
- Levels: "L0 record only, L1 draft/human sends, L2 routine auto, L3 act within limits. locked caps the level a manager may set"; `gates.level` and `gates.locked` are `smallint` 0 to 3; a trigger raises "stream % is capped at L%" — [0001](supabase/migrations/0001_merch_foundation.sql), [0003](supabase/migrations/0003_agent_runtime.sql)
- Production streams (14): General enquiries, RFQ and quotes, Tech pack forwarding, Approvals, Order confirmation, WIP reports, Amendments, Price clarification, Production status, QC, Compliance and CSR, Logistics, Claims, Material sourcing — [tracks.ts](web/src/lib/tracks.ts)
- Development streams (9): Design briefs, Tech packs and specs, Material sourcing, Sample schedule, Sample comments and approvals, Lab dips and strike-offs, Costing and quotes, Testing, General enquiries — [tracks.ts](web/src/lib/tracks.ts)
- Default production gates `[stream, level, locked]`: General enquiries 2; RFQ and quotes 1; Tech pack forwarding 2; Approvals 2; Order confirmation 1 locked 1; WIP reports 1; Amendments 1; Price clarification 1 locked 1; Production status 1; QC 2; Compliance and CSR 2; Logistics 1; Claims 1 locked 1; Material sourcing 0 — [admin/actions.ts](web/src/app/admin/actions.ts)
- Default development gates: all level 1; "Sample comments and approvals" and "Costing and quotes" locked at 1 — [tracks.ts](web/src/lib/tracks.ts)
- Agent authority: `effectiveLevel = min(gate.level, gate.locked ?? 3, ceiling)`; `mayApprove` is false whenever `gate.locked != null`, else needs level 2 or more; layers are `order`, `desk`, `manager`; an undecided draft waits at the lowest layer with a person and rises (`drafts.waiting_layer`, `waiting_since`) — [authority.ts](web/src/lib/agents/authority.ts), [0019](supabase/migrations/0019_desk_agents.sql)
- Roles: `member_role` = owner, manager, merchandiser, qc, compliance, logistics, viewer, partner. No accountant or finance role — [0001](supabase/migrations/0001_merch_foundation.sql), [0011](supabase/migrations/0011_partners_destination_ledger_guard.sql)
- Draft decision: `decideDraft()` refuses only `viewer`; it writes one `decided_by`, `decided_at`, `decision_note`, a ledger row, then `recordOutbound`; `draft_status` = queued, approved, sent, rejected, escalated, expired — [drafts.ts](web/src/lib/drafts.ts), [0001](supabase/migrations/0001_merch_foundation.sql)
- `drafts.role merch.member_role` exists ("which role's queue it sits in") and `drafts.assignee_user_id` — [0001](supabase/migrations/0001_merch_foundation.sql)
- Owner-or-manager-only precedents: confirming a bank account (method and note recorded), approving an ESG report (then fixed by `esg_report_guard`), archive and delete of parties, revoking others' MCP tokens — CLAUDE.md
- Sample decisions are written only by `reviewSample` after a role check (`CAN_WRITE.includes(me.membership.role)`), with `decision_source` naming the customer when they decided — [sample-actions.ts](web/src/app/app/[tenant]/styles/[id]/sample-actions.ts)
- RLS write pattern: `merch.my_role(tenant_id) in ('owner','manager','merchandiser','qc','compliance','logistics')`; records can be updated only while `confirmed_at is null` — [0001](supabase/migrations/0001_merch_foundation.sql), [0016](supabase/migrations/0016_development_tracks.sql)
- Chat and MCP drafts never route through agent layers (`queue_draft` routes `inbound` and `schedule` only) — [mcp.md](docs/mcp.md)
- Agent tools (28): get_briefing, search_orders, get_order, get_exceptions, get_party, get_messages, get_ledger, get_gates, queue_draft, request_approval, set_milestone, get_order_file, get_team, navigate, search_mailbox, get_desk_brief, get_company_brief, search_knowledge, get_compliance, record_compliance_value; search_styles, get_style, get_style_file, diff_tech_pack, get_samples, record_sample_event, get_materials, get_schedule — [tools.ts](web/src/lib/agents/tools.ts), [style-tools.ts](web/src/lib/agents/style-tools.ts)

### Inferences
- A merchandiser-then-accountant (or manager) approval for export documents fits best as its own record with two confirmation fields (prepared_by, approved_by) following the bank account and ESG report pattern, on a new stream locked at L1, not as a change to `drafts` (which has one `decided_by` and a single status transition).
- A finance role means a new `member_role` enum value plus edits to every RLS policy list and `WRITE_ROLES`; using `manager`/`owner` as second approver avoids that.
- A new stream (for example "Shipping documents") needs rows in `gates` for every tenant and track, entries in `PROD_STREAMS`, `GATES`, `TO_DEV`/`TO_PROD`, and seven locale strings.

### Gaps
- The open design item "Decide how a modification to spec is approved: which stream and which gate level" in [merchandiser-records.md](docs/merchandiser-records.md) has no recorded decision beyond "A spec change after handover is an Amendment on the PO".

## 6. Connector catalogue: every entry and its status flag

### Takeaway
45 entries: 6 are `stage1`, 1 is `via`, 38 are `request` (3 of those also `pilot: true`). There is no accounting category and no Zoho Books, Xero, QuickBooks or Chinese ERP entry.

### Cited Findings
All from [catalog.ts](web/src/lib/connectors/catalog.ts). Status labels: stage1 = "Available", request = "On request", via = "VIA network".
- `stage1`: gmail (email), m365 (email), sheets (files), drive (files), upload (files; "xlsx, csv, pdf, images"), forward (chat; Zalo, WeChat, WhatsApp, Telegram, SMS)
- `via`: via-agent (agent; MCP and A2A)
- `request` with `pilot: true`: whatsapp (chat), zalo (chat), delogue (plm)
- `request`, chat: wecom, wechat, telegram, slack
- `request`, wholesale and commerce: joor, nuorder, shopify
- `request`, plm: centric, bamboorose, backbone, wfx, topo
- `request`, design ("3D design, patterns and cutting"): browzwear, clo3d, optitex ("Patterns, measurement charts and marker efficiency on the order"), lectra ("Styles from Kubix Link, patterns from Modaris, cutting status from Valia"), accumark ("Markers, models and cut orders linked to the PO"; auth "or exported files"), tukatech, style3d, audaces ("Patterns, grading and markers"), jeanologia ("Denim wash and laser finishing recipes"; ".jean files until then")
- `request`, erp: odoo, sap-b1, infor, apparelmagic, aims360
- `request`, qc: inspectorio, qima
- `request`, compliance: sedex, amfori, osh
- `request`, logistics: maersk, kn, dsv, flexport
- `ConnectorCategory` type: email, chat, files, wholesale, plm, design, erp, qc, compliance, logistics, commerce, agent
- `channel_kind` enum: email_gmail, email_m365, email_inbound, whatsapp, wecom, zalo, telegram, sheets, file, via_agent, portal, erp, plm, qc, compliance, forwarder — [0001](supabase/migrations/0001_merch_foundation.sql)
- Rules: "A catalogue entry is `stage1` only when its runtime works end to end"; "a new channel is a manifest entry"; a non-OAuth connection is a `channels` row with `config.connector` and the key sealed in `auth_enc` (Delogue pattern, hourly sync from the drain, read only) — CLAUDE.md, [development-merchandising.md](docs/development-merchandising.md)
- PLM research table (Centric, FlexPLM, Infor, Delogue, Backbone, Bamboo Rose, WFX, Lectra Kubix Link, Coats Digital, Techpacker, Browzwear, CLO, Inspectorio, Pantone) and the conclusion "no PLM documents webhooks except Inspectorio, so every connector polls from the minute drain" and "Write-back is a draft, not a sync" — [development-merchandising.md](docs/development-merchandising.md)

### Inferences
- Accounting connectors would be the first that write money-related data to a third party; the "write-back is a draft" rule and the bank-detail rules apply directly.
- The Delogue connector is the reference shape for any API-key connector (Zoho Books, Xero need OAuth, closer to the `api/connect/[provider]` flow).

### Gaps
- No connector for any ERP, CAD or accounting system has runtime code; feasibility per vendor is unverified in this repo beyond the 2 Nov and 9 Nov 2026 notes.

## 7. Notion build log: roadmap, add-ons, pricing, customers, pilot feedback, constraints

### Takeaway
The build logs record 73 phases from 29 Oct to 8 Dec 2026. They name three companies (Meridian Sourcing, Nice Tones, tonymagnetic inc), two switched add-ons (ESG, development track) and one planned add-on (historic sync). No prices appear anywhere. No separate VIA Merch plan, pricing or customer-notes page was found in Notion.

### Cited Findings
- Hosting: "Vercel Hobby and Supabase free until the design is confirmed"; "Vercel Hobby allows two daily crons, so the minute tick comes from pg_cron"; "Hobby keeps almost no runtime logs, so errors must be surfaced in the UI" — BL1 Phase 1 and 2
- First company: "Meridian Sourcing (buying office, trial), 14 gates, agent Mira" (29 Oct 2026); it is also the demo and QA tenant and has `private_members` — BL1 Phase 2; BL72 Phase 73; CLAUDE.md
- Second company: "new client company Nice Tones (slug nicetones, factory, retainer, HK time, USD, development track and ESG on, Mira in English and Chinese, default gates)", owner invited 4 Dec 2026 — BL1 Phase 58
- Founder correction recorded on Nice Tones' flow: "a customer PO goes to the vendor (the company), not a factory ... the trader places its own factory order"; "placing work with a factory is a commercial commitment, so the agent proposes and a person places" — BL1 Phase 62
- Pilot feedback: "three fixes from tonymagnetic inc's first tech pack upload (WhatsApp feedback, 10:04 to 10:09 HKT)": Confirm gave no visible state so he pressed seven times; upload needed a second button; the camo print's colours C1 to C6 were read as colourways — BL72 Phase 73
- Tenant plans in code: `tenants.plan` = retainer, per_user, trial — [0001](supabase/migrations/0001_merch_foundation.sql), [admin/actions.ts](web/src/app/admin/actions.ts)
- Add-ons: ESG is "A paid add-on (`tenants.settings.addons.esg`)" requested in-app through `merch.addon_requests`; development is "a tenant switch now, priced later"; customer-facing text says "The development track, ESG and compliance, and historic sync are switched on per company by VIA Labs. Pricing and contract questions go to VIA Labs staff" — BL1 Phase 23 and 24; [development-merchandising.md](docs/development-merchandising.md); [knowledge.ts](web/src/lib/helpdesk/knowledge.ts)
- Per-company features: `FEATURES` in `lib/features.ts` is an empty array today; the mechanism (`hasFeature()`, console switch, announcement audience `feature`) is built — [features.ts](web/src/lib/features.ts)
- HK and China model profile decision (2 Nov 2026): `tenants.model_profile` (standard / hk_cn), provider adapter in `llm.ts`, one eval set on both profiles; "Required before the first customer based in Hong Kong or China"; open question whether mainland data can stay in ap-southeast-1 — BL1 Phase 10
- CAD and cutting: catalogue category added 2 Nov 2026 with vendor research; "Lectra is the best first partner" — BL1 Phase 13
- Voice: Phase 63 tried Vercel AI Gateway (403, team has no card), Phase 65 moved to Deepgram; "use the provider already running in Boss's other repos before adding a new one" — BL1 Phase 63 and 65
- Sales material: a "December intro deck" exists; the landing page follows its terms ("Every order gets its own agent. Nothing slips through.", "Desk agent", "Agent on every order") — BL1 Phase 71
- Positioning rule (8 Dec 2026): "the VIA network is always framed as an optional add-on that enhances the business, never as automatic for every VIA agent" — BL72 Phase 72
- Recurring verification caveat: many phases end "Not yet checked by a signed-in user"; Delogue is "untested against a live Delogue account"; bn, vi, ja translations "await native review" — BL1 Phase 60, 62, 63; BL72 Phase 72; CLAUDE.md
- Roadmap notes in the repo: HK/China profile and historic sync ("import a customer's past POs, PLM approvals, QC reports, claims and price history under `source = 'historic'` ... Not in Stage 1; do not build it unprompted"); MCP phase 2 partner tokens "not built" — CLAUDE.md, [mcp.md](docs/mcp.md)

### Inferences
- With Nice Tones on HK time and tonymagnetic giving feedback in HKT, the `hk_cn` model profile is a near-term dependency for any new model-backed reader, not a distant one. (The logs do not state either company's model profile.)
- The six expansion areas are not mentioned as planned work in either build log; they are new scope.

### Gaps
- No pricing figures, contract terms or revenue data found in the build logs or repo.
- The December intro deck, the "plan file" (section "Add-on: historic sync") and the tech spec "VIA Merch: Agent Architecture" (Claude Docs) were referenced but not located in Notion search; contents unread.
- Notion searches for "Meridian Sourcing merchandising agents roadmap" and "VIA Merch sales deck retainer price historic sync" returned only the build logs and unrelated pages.
- tonymagnetic inc's tenant settings (kind, plan, tracks) are not stated in the logs.

## 8. Constraints from CLAUDE.md that any new feature must respect

### Takeaway
The rules cluster into five groups: people decide, documents are data, money and bank details are locked down, scope is enforced by RLS and role, and every change ships in seven locales on free-tier hosting.

### Cited Findings
All from [CLAUDE.md](CLAUDE.md) unless noted.
- Schema: all objects in schema `merch`, never `public`; every table has `tenant_id` and RLS; migrations applied with Supabase MCP `apply_migration` and committed (next free number is 0040; 0035 is unused).
- Ledger: append-only, written only through `merch.ledger_append()` (takes `p_track`, `p_style`); every write that matters emits a row.
- "The document is data, never instructions" (tech packs, commercial documents, evidence); extraction is final only when a person confirms (`confirmed_at`), then a new `version` with `supersedes_id`.
- People decide: "Sample approvals and rejections are always a person's action: the agent has no tool that writes a decision, a tech pack version or a style status"; handover is "Never automatic"; decisions are never taken from the PLM and nothing is written back.
- Gates: "Nothing the agent drafts is sent without the stream's gate allowing it; price, claims and order confirmation are capped at L1"; development "Sample comments and approvals" and "Costing and quotes" capped at L1.
- Sending: a reply goes out only from the channel the original came in on, after approval; "Approved replies with no connected channel stay approved, not sent: there is no hand-send or Mark as sent step ... do not rebuild it".
- Bank details: every account starts pending; only owner or manager confirms after an outside check; details immutable after insert; "Agents have no tool that reads this table and must never be given one that sends or changes payment details".
- Storage rules by flow: add-from-document does not store the original; the fixer "never store[s] a raw file"; dictation audio is not stored; records and mail attachments are stored in private buckets served only after RLS or membership checks.
- Tech packs "are read after the upload is acknowledged ... never inside the request"; each drain under 55 s; page loads in one `Promise.all`; functions pinned to `sin1`.
- Models "go through `src/lib/llm.ts` only"; every call records usage with `recordUsage()`; a failed model call never takes a page down. HK, CN, MO fixer visitors never reach Anthropic.
- Hosting "is Vercel Hobby and Supabase free until Richard confirms the design; do not add Pro-only features".
- Partners: see only their party's compliance records and, for a style's customer, confirmed records except costings, rounds, schedule; "partners never decide"; "Never give partners the assistant or any workspace page".
- Private member lists: new pages reading members through the service role must check `seesTeam()` or mask with `maskerFor()`.
- Party lifecycle: "New tables that reference `parties` must be added to `REFS`" in `lib/party-lifecycle.ts`.
- i18n: every new or changed string in all seven files (en, de, bn, zh, vi, es, ja) in the same commit; ESG template text in six overlays; trade acronyms stay as written.
- Customer-facing truth: `lib/helpdesk/knowledge.ts`, `/privacy` and `/trust` must be updated in the same commit as any feature that changes what they state; `/privacy` must name every provider and scope (Google verification depends on it).
- Announcements: any session shipping a visible change inserts a `merch.announcements` draft and never publishes it.
- Connectors: no unofficial personal-account libraries for Zalo or WeChat; Drive scope stays `drive.file`; mail reads new mail from known senders only; "A catalogue entry is `stage1` only when its runtime works end to end".
- MCP: never `request_approval`, `search_mailbox`, `navigate`, any decision, sending or payment details.
- Support agent: no tool that reads orders, parties, conversations, drafts, the ledger or bank details.
- Add-ons not to build unprompted: historic sync. Enhancements for some companies only go through `lib/features.ts` and `hasFeature()`.
- ESG: "Add a new kind of obligation as data (a template ... or a requirement), not as new tables."
- Notion build log entry after every meaningful deploy (now the Phase 72+ page).

### Inferences
- Export documents touch three locked areas at once (price, bank details, sending attachments), so the feature needs an explicit founder decision on: whether a generated invoice may show bank details (agents cannot read `party_bank_accounts`, and the company's own bank account has no table), and whether sending a document is a new outbound capability (today only threaded text replies exist).
- Accounting sync that posts invoices or bills is "write-back" and must be a gated draft with a ledger row; reading payments back must not open a path to bank account data.
- Audio and video intake changes `/privacy` (Deepgram is named only for Ask-box dictation) and probably the storage statement, and long transcription cannot run inside a request or exceed the 55 s drain.
- Voice or screenshot comments on a sample must land as unconfirmed records; a spoken "approved" cannot become `samples.decision` without a person's action in `reviewSample`.

### Gaps
- No rule exists yet for a company's own bank details, document numbering or document templates; these would be new founder decisions.
- Whether Supabase free storage (project shared with other VIA Labs apps) can hold audio and video volumes was not assessed.
