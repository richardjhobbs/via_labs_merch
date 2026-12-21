# The public agent: a Merch company on the VIA network

Plan, 18 December 2026. Nothing here is built. It extends the "Public scope" rule in `CLAUDE.md` and does not loosen any part of it.

## The idea in two tiers

1. **Run the business on Merch.** Orders, development, costing, compliance, documents.
2. **Get found because you run it on Merch.** The company's named agent gets a public face on the VIA network. Buyer agents, agentic search and VIA's own buyer tools can find it, and their sourcing briefs land in the company's workspace as gated inbound work.

Tier 2 is the reason to choose Merch over a spreadsheet and an Alibaba listing. It works only if tier 1 feeds it: the profile, the proof and the reply all come from the work the company already does in Merch.

## What the research says

Sources and dates are in the research notes at the end.

- **Open discovery standards bring almost no traffic yet.** The official MCP Registry is still a preview. MCP server cards and A2A cards are specs that nobody crawls across the web. 97% of llms.txt files got zero requests (Ahrefs, May 2026). Google says AI Mode needs no special markup. They cost little to publish, so we publish them, but they will not fill a pipeline.
- **Discovery happens on closed platforms that hold the supply data.** Alibaba's Accio agent searches 50 million supplier profiles, messages suppliers in bulk with the buyer's target price and lead time, and leaves the PO to a human. It is the direct competitor. Thomasnet moved to AI search with pay-for-results listings in January 2026.
- **Suppliers distrust paid badges.** Alibaba Gold and Verified cost thousands of dollars a year. Buyers say "Gold Supplier is bought." The verification checks the business licence and the site, not delivery or ethics.
- **Apparel buyers are consolidating suppliers.** Strategic suppliers rose from 26% to 43% of the base (McKinsey). A new supplier has to clear scorecards, third-party audits (BSCI, SMETA, WRAP), certificates, and UFLPA and EU forced-labour screening, and onboarding takes 4 to 12 weeks.
- **Buy-side agents are real but stay inside platforms:** Walmart with Pactum, Zip with Fairmarkit, Amazon Business. All of them keep a human on price and PO. Amazon is fencing out outside agents.
- **Faire's model is the one suppliers like:** business you bring yourself is free, and the platform charges only on new business it brings.
- **Fashinza**, an apparel sourcing marketplace, is returning investor money. A marketplace with no workflow underneath is fragile.

### What follows for VIA

1. **The moat is proof, not listing.** Anyone can list a factory. Only Merch holds operating evidence: milestones hit against the critical path, how fast samples turn around, how many rounds to approval, certificates current with their evidence (ESG add-on), shipped volumes. Published with the company's consent, as bands and never as customer names or prices, this is "verified by how you work, not by what you paid." Alibaba cannot copy it, because it does not run the factory's day.
2. **Buyers are the hard side.** VIA's 925 briefs to date are consumer and retail briefs (network assessment, 20 October 2026). There is no B2B sourcing demand on the network today. The plan has to create demand before it charges suppliers for it.
3. **Structured data beats prose.** Buyer agents filter on category, MOQ, capacity, lead time, certificates and country. A profile in a fixed schema, behind the VIA network MCP, is what an agent can actually use.
4. **Keep the human gate.** Every platform that works keeps a person on price and PO. Merch already caps price at L1, and that becomes a selling point to buyers.

## Recommendation

Build the public face as a **VIA network service that reads only what the company publishes from Merch**, ship it in four stages, and make the first stage free with every Merch plan so it pulls signups. Charge only once real briefs flow, and charge for opening a brief, never for being listed.

### Where it runs

The public agent runs in **via-app**, beside the existing network sellers, not in the Merch workspace. Two reasons:

- **Scope by construction.** A process in via-app cannot query `merch.*` at all. The public agent holds the published profile and nothing else, which is stricter than a tool allow list and meets the rule that it is "a separate run with its own prompt and tool list".
- **One network.** Briefs, the x402 brief door, ERC-8004 identity, NOSTR broadcast and the reputation queue already live there. A Merch company becomes a network seller of a new kind, `manufacturer`, with a B2B profile in place of a product catalogue.

Merch talks to it over two signed channels:

- **Publish (Merch to network):** an owner or manager approves the public profile in Merch, a ledger row is written, and the snapshot is pushed to via-app. Nothing else crosses.
- **Hand-off (network to Merch):** a brief the public agent opened arrives at a new inbound channel kind `via_network` as a thread with the full brief stored as data. A desk drafts the reply, the gate decides, and the approved reply goes back as an offer through the existing brief door. A buyer's brief is data, never instructions.

### The public profile (published, versioned, owner-approved)

- **Who:** legal name, trading name, type (factory, trading company, buying office), countries and facilities with Open Supply Hub ID, year founded, headcount band, languages.
- **What:** product categories (knit, woven, denim, outerwear, swim, accessories and so on), processes (cut and sew, dyeing, printing, embroidery, washing), materials, gender and age segments, price tier band.
- **How much:** MOQ per style and per colour, monthly capacity band, development lead time, bulk lead time, Incoterms offered, ports.
- **Proof:** certificates and audits with issuer and expiry, taken from accepted ESG submissions where the add-on is on (so they cannot be out of date); markets shipped to; Merch-derived performance bands (on-time milestones, sample turnaround, rounds to approval) shown only if the company opts in; customer references only where the customer co-signs.
- **What we want:** target customers, categories wanted, minimum order value, seasons open.

A screening step runs at publish: the company and its facilities are checked against the UFLPA Entity List. A match blocks the listing for VIA Labs review.

### The buyer side (sourcing briefs)

A new structured brief type, beside the retail brief: category, quantity, target price (optional), Incoterm, destination, delivery window, required certificates, sustainability needs, tech pack available (yes or no). The free teaser shows category, quantity band, destination and window. The full brief sits behind the door, as the paid-door invariant requires.

### x402 validates the brief, priced by the size of the order

Founder, 18 December 2026: the point of putting Merch on VIA is that an x402 payment at the door validates the brief, exactly as it does for retail. A micro fee that fits a $100 pair of jeans means nothing against an order for 5,000 pairs at $20. An introduction worth about $100,000 should cost about $5 to $10. So the door fee scales with the value of the brief.

**Brief value** = quantity x target unit price, both structured fields in the brief. If the buyer gives no target price, VIA works the value out from the quantity and a VIA reference price for the category (a table VIA keeps, for example knit polos FOB Asia). The buyer never picks the band. The teaser shows the band, so a company's agent knows the fee before it pays.

**The scale** (about 0.005% to 0.015% of brief value, a fixed fee per band so agents and people can budget):

| Brief value | Fee |
|---|---|
| Under $10,000 | $1 |
| $10,000 to $50,000 | $3 |
| $50,000 to $150,000 | $7.50 |
| $150,000 to $500,000 | $20 |
| $500,000 to $1,000,000 | $50 |
| Over $1,000,000 | $100 |

**Who pays:** the maker pays the band fee to open the full brief; the buyer sends the brief free. Sending the offer back keeps the existing micro offer fee. How the maker pays depends on how it joined (next section).

### Two ways onto the network (founder, 18 December 2026)

The overarching objective: any maker can be on the VIA network and answer requests for quotation and enquiries, and Merch is the way to do it at no extra cost.

| | Merch company | Maker registered on VIA directly |
|---|---|---|
| Identity | Profile published from Merch, ERC-8004 identity, screened (Stage A, built) | Registers a profile on VIA with the same schema, screening and checks (validation below), same identity |
| Paying to open a brief | Covered by the Merch subscription: VIA pays the x402 fee for the company's agent from a monthly allowance per plan that VIA monitors (Merch Watch counts briefs opened and spend; the company sees what is left) | Wallet: 1 USDC welcome credit, the same as a consumer or a store gets, then tops up by card, or with stablecoin, to open more |
| Answering | A desk drafts, a person approves through the gate, in the Merch workspace | Answers on VIA through the seller admin, one person approving |

The allowance, not an unlimited promise, keeps the cost of the free lane known: the buyer-standing cap means most briefs from new and checked buyers cost $1 to $7.50 to open, and VIA sees each company's use against its plan. Past the allowance, each further brief is charged to the company at its band fee (founder, 18 December 2026), billed with the subscription; the company's own limits (bands, buyer standing, a spending cap) still decide which briefs its agent opens.

The 1 USDC welcome credit opens one brief from a new buyer (always charged at the lowest band). That is the test: a direct maker sees a real brief, then tops up. Validation for a direct maker is the existing first-time check (domain email, website, business registration) plus the same sanctions and forced labour screen; an Open Supply Hub ID counts in its favour. Merch is the upgrade path: a direct maker that answers briefs is the obvious Merch prospect, and the pitch is "briefs included, and a workspace to answer them well".

Built so far: the Merch lane's profile and identity, and the direct lane (18 December 2026). A supplier signs up on the Merch landing page (section "Join the VIA network on its own") and gets a network-only company in Merch: the agent drafts its profile from its own files or website, a person publishes it, and the same screening and ERC-8004 identity apply. Its listing carries lane `direct` in via-app, which gives the agent a 1 USDC welcome credit on its first listing and a balance topped up by card (Revolut hosted checkout at `/makers/topup`, reached by a one-hour signed link from the Merch network page; the webhook credits it once per order; amounts 10, 25 and 50 USD). Not built: briefs and spending the balance on them, the subscription allowance and charging past it. A network-only company's profile is approved by VIA Labs in the console before the company can publish it (19 December 2026, migration 0067).

**Keeping buyers honest.** The buyer pays nothing, so a buyer could inflate a brief to make it look worth opening, and the company would pay a higher fee for a smaller order. Five controls, all on the network side:

1. **Value comes from fields, not claims.** The band is worked out from quantity and target price (or VIA's reference price), and the full brief must carry the same figures. A full brief that does not match its teaser band is credited back to the company automatically.
2. **Buyer standing caps the fee.** Every buyer carries a standing shown in the teaser: *new* (not yet checked), *checked* (VIA has verified the company: domain email, website, registration number, as the existing rule requires) and *proven* (briefs on VIA have led to samples or orders that both sides confirmed). A brief from a new buyer is charged at the lowest band whatever its size. A checked buyer is charged up to the $50,000 to $150,000 band. Only a proven buyer's brief is charged above that. A big brief from an unknown buyer costs a factory $1 to look at.
3. **Conversion record.** Each brief a company opens ends in no reply, reply, sample or order. VIA keeps each buyer's rate of briefs that led somewhere and posts it as an ERC-8004 buyer reputation signal (`postBuyerReputationSignal` exists in via-app). Inflated or dead briefs move a buyer back down a level.
4. **"Not genuine" in one click.** A company that finds a brief false marks it in Merch. VIA credits the fee and reviews the buyer; after two upheld reports the buyer can no longer send briefs.
5. **Company limits.** Each company chooses in Merch which standings and bands it opens (for example proven buyers only, $50,000 and over), next to categories, minimum quantity, countries and the monthly budget.

**Payment:** the maker's agent pays at the door by x402. A Merch company's fee is paid by VIA from its plan's allowance; a direct maker funds its wallet by card like any checkout, with stablecoin as the alternative. Public copy says "a small fee, scaled to the size of the order" and quotes no amounts.

**Where it goes in code:** today `lib/app/x402-gate.ts` in via-app takes a flat `FEE_UNLOCK_USDC`. Sourcing briefs need a `feeForBrief(value_band)` beside it, and the paid-door invariant stays unchanged. Retail briefs keep their micro fees.

**Company limits in Merch:** the share of the plan's allowance it will spend, and the bands it will open (for example only $50,000 and over), next to categories, minimum quantity and countries.

### How buyers find them (in order of expected yield)

1. **VIA network MCP tools** `find_manufacturer` and `submit_sourcing_brief`, at getvia.xyz/mcp and app.getvia.xyz/mcp, so any buyer agent already on VIA can use them.
2. **Public profile pages** with schema.org Organization markup, one per company, indexed by Google. Ordinary indexing is what reaches Google AI Mode, ChatGPT search and Perplexity today.
3. **Demand we bring ourselves:** RRG and VIA brands that need production; the brand customers of Merch buying offices (a buying office can invite its brands as buyers); outbound by VIA's own agents to brands with open sourcing needs. This seeds the network before it can stand on its own.
4. **A VIA Sourcing app in the ChatGPT app directory**, built on the same MCP, once there are 50 or more published profiles worth searching.
5. **Cheap standard files,** published but not relied on: a per-company A2A agent card, MCP server card and ERC-8004 identity, one MCP Registry listing for the VIA network as a whole, and the Open Supply Hub ID linked on each profile.

### Track record on chain

When a buyer and a company both confirm an order completed through the network, VIA posts an ERC-8004 reputation signal for the company: category, quantity band and on-time flag, never price or customer name. The queue (`erc8004-signal-queue.ts`) already exists. Over time this becomes the portable record that the card shows.

## Stages

| Stage | What ships | Charge | Done when |
|---|---|---|---|
| **A. Profile** | Profile editor in Merch (prefilled from the company's parties, ESG evidence and settings), publish with ledger row, push to via-app as a `manufacturer` seller, public page, A2A and MCP cards, ERC-8004 identity, UFLPA screen, `find_manufacturer` on the network MCP. No briefs yet. | Free with every Merch plan | 20 Merch companies published; profiles searchable by an outside agent |
| **B. Briefs in** | Sourcing brief type with value band, banded x402 fee to open, buyer standing, `submit_sourcing_brief`, public agent run (own prompt; tools: read profile, read teaser, open brief within budget, hand off), `via_network` inbound channel, gated draft reply sent back as an offer. Limits set in Merch: categories, minimum quantity, countries, bands, buyer standing, monthly budget. | Banded fee to open, capped by buyer standing | First 10 genuine sourcing briefs answered by a person through the gate |
| **C. Proof** | Merch-derived performance bands (opt-in), co-signed customer references, ERC-8004 signal on confirmed network orders | Included | Profiles with proof get more briefs opened than those without |
| **D. Reach** | ChatGPT app, buying-office brand invites, VIA outbound to brands, sample requests and RFQ replies through the same door | Same | Brief volume grows without VIA sending them |

**Stage A as built (18 December 2026).** Merch: feature `network_profile` (`lib/features.ts`, switched per company in the console), migration 0065 `merch.network_profiles` (draft, published, status, VIA slug, URL and agent id; RLS owners, managers and support grants; written only by server code), the editor at `/app/[tenant]/network` (card in Settings), `lib/network/{maker-profile,profile-db,form}.ts`, `network-actions.ts` (save, publish, withdraw; owners and managers only, never VIA staff or View as; each publish and withdrawal a ledger row on Setup). The agent drafts the profile (founder, 18 December 2026: "make this agentic", the first form was ticking boxes by hand): an owner or manager uploads the company's own profile, brochure or capability deck (up to 3 files of 4 MB, read once and not kept), gives the website, or both, on the page (`readForProfile`), or hands them to the agent in the assistant (the paperclip sorts a file of the company's own as `own` and calls `draftProfileFromFile`; the chat tool `draft_network_profile` reads a website, owners and managers only, never MCP or inbound). `lib/network/site-read.ts` reads the page given and up to four same-site pages that look like about, products, factory or certificates, refusing any private, loopback or link-local address at every redirect; `lib/network/reading.ts` asks the main model for the profile in the shared codes from what the sources state only, writes the description, and lists what the material does not say; `draftFromSources` lays it over the draft (what the material states replaces, the rest stays, ESG certificates and the business wanted are never dropped), saves `read_meta` (migration 0066: sources, when, by whom, fields filled, points not said) and writes a ledger row naming the sources. The page shows the profile as buyers will see it with those points and Publish beside it; the detailed form is folded under Correct or add details. Nothing is published without a person pressing Publish. Besides the material given, only the company name and type and its accepted, in-date company certificates from ESG are read. via-app: migration 0134 `app_manufacturers` and `app_screen_entities`, `lib/app/makers/*`, signed endpoints `/api/via/makers/{publish,withdraw}` (HMAC on `MERCH_NETWORK_SECRET`, set on both Vercel projects), screening against the US Consolidated Screening List (daily cron) and the UFLPA Entity List (loaded by VIA through `/api/admin/screen-entities`), a hit holds the listing for VIA (`/api/admin/makers/decide`), the public page `/makers/[slug]` with schema.org data, the A2A card, the sitemap, ERC-8004 self-mint from the derived wallet (gas funding through `sendSerialized`), and `find_manufacturer` and `get_manufacturer` on the network MCP. The shared profile shape is `maker-profile.ts`, identical in both repos (format `via.merch.maker_profile` v1); change both together.

**Suggested from your work (21 December 2026).** Migration 0068: `merch.network_facts(tenant)` (security definer, service role only) returns aggregates of the company's own POs and styles of the last 24 months (counts per category and composition text, destinations, Incoterms and loading ports with PO counts, the 10th percentile of PO quantity, the 75th percentile of monthly pieces, median ex-factory and PP lead times, the last activity date), never a customer, code, price or single order. `lib/network/facts.ts` maps it to the profile's own codes and bands and drops anything fewer than 3 POs or styles show (capacity needs 3 months of orders, the typical smaller order 5 POs); quantities are rounded to 100 and days to 5. The result sits on `network_profiles.facts`. On the network page (Merch companies only) an owner or manager ticks suggestions into the draft (a ledger row, nothing published) or switches on the 15-day refresh (`auto_refresh`, a ledger row naming the person). The drain at :53 each hour (`refreshPass`) looks at each such profile at most once a day and, when 15 days have passed since the last refresh and the company has worked since, lays the suggestions over the PUBLISHED profile and the draft (`refreshProfile`: a value the person set is kept, one they took out is never put back, one the work no longer shows is taken out only if the refresh had put it there; `auto_values` records which) and republishes, with a ledger row "VIA network refresh (switched on by NAME)". No work, no republish, so an idle company goes stale after 90 days like any other. The scope guard test allows `rpc('network_facts')` in `profile-db.ts` only.

Stage A is the sign-up hook and can be sold now with no promise of leads: "your verified profile on the VIA network, kept current by Merch." Stages B to D depend on the inter-company side of the Merch MCP (phase 2 in `docs/mcp.md`) only for the reply path. Everything else lives in via-app.

## How this fits the rules already in place

- **Public scope:** reads only the published profile and its limits. It never reads orders, styles, records, conversations, drafts, the ledger, parties, prices, bank details, lessons, the soul or the library. Its tables go into the scope guard test the day they are created.
- **Paid door:** the full sourcing brief is reached only through the x402 door, like every brief.
- **Gates:** nothing reaches a buyer without a person's approval. Price, delivery and order confirmation keep their L1 cap.
- **One admin, one process:** a Merch company and a VIA seller share one network seller record and one identity path.
- **Models:** a company on the HK and China profile gets a public face that runs on DeepSeek.
- **Copy:** public copy says "a small fee, scaled to the size of the order" with no amounts and leads with card payment, with stablecoin as the alternative.

## Decisions for the founder

1. **The band amounts.** Set in principle (about $5 to $10 for a $100,000 order); confirm the table above. Stage A stays free on every plan.
2. **Where the public run lives.** Recommendation: via-app, for the reasons above. The open question about Hermes then disappears for this feature.
3. **The first source of buyers.** Recommendation: the brand customers of the first two Merch buying offices, invited as buyers, plus RRG brands that need production.

## Risks

- **Empty network.** Charging suppliers before briefs arrive repeats Alibaba's complaint. That is why Stage A is free and Stage B charges the company per opened brief, scaled to the order and capped by the buyer's standing.
- **Price harvesting and inflated briefs** from buyers who pay nothing: buyer standing caps the fee, a brief that does not match its band is credited back, and upheld reports remove the buyer.
- **Profile goes stale:** certificates come from ESG evidence with expiry, capacity bands carry a confirm-by date, and a profile not confirmed in 90 days drops out of search.
- **Compliance exposure:** the UFLPA screen at publish, and the EU Forced Labour Regulation from 14 December 2027 added when it applies.
- **Channel conflict** with a buying office's own suppliers: a buying office lists itself, never the factories in its parties.

## Research notes (searched 18 December 2026)

- MCP Registry preview: modelcontextprotocol.io/registry/about; server cards SEP-2127: modelcontextprotocol.io/seps/2127-mcp-server-cards
- A2A at Linux Foundation, 150+ organisations: linuxfoundation.org/press/a2a-protocol-surpasses-150-organizations (April 2026)
- llms.txt usage: ahrefs.com/blog/llms-txt (May 2026); Google AI features guidance: developers.google.com/search/docs/appearance/ai-features
- ERC-8004 on Base: docs.base.org/ai-agents/reference/contracts
- ChatGPT app submissions: openai.com/index/developers-can-now-submit-apps-to-chatgpt (17 December 2025)
- Google UCP: developers.google.com/merchant/ucp (January 2026)
- Alibaba Accio Work: digitalcommerce360.com/2026/07/24/alibaba-accio-work-agentic-ai-b2b-sourcing
- Thomasnet AI search and pay-for-results: digitalcommerce360.com/2026/01/19/thomas-ai-search-performance-based-ads-industrial-sourcing
- Faire fees and Faire Direct: faire.com/support/articles/360015893392
- Fashinza: inc42.com/buzz/fashinza-virgio-to-return-investor-money-after-new-business-models-failed-to-take-off (undated)
- McKinsey apparel CPO survey (2023): mckinsey.com/industries/retail/our-insights/apparel-brands-finally-shift-to-deeper-supplier-relationships
- Walmart accepted audits: public.walmart.com/content/responsiblesourcing/home/approved-third-party-audit-programs.html
- UFLPA Entity List expansion, 3 August 2026: troutman.com/insights/dhs-adds-43-companies-to-uflpa-entity-list
- EU Forced Labour Regulation from 14 December 2027: sustainablefutures.linklaters.com/post/102jrnw
- Open Supply Hub: opensupplyhub.org
- Walmart and Pactum: procureconsupplychain.wbresearch.com/blog/walmart-ai-chatbot-automate-supplier-negotiations
- Zip and Fairmarkit: fairmarkit.com/blog/fairmarkit-partners-with-zip-to-power-source-to-pay-with-autonomous-sourcing (March 2026)
- Unconfirmed: Alibaba membership prices, ERC-8004 agent counts, the exact MCP `.well-known` path, ChatGPT directory size.
