# Costing

Founder, 14 Dec 2026. Costing is part of the development track, not a paid add-on. It serves factories and trading
companies (and buying offices) from the first version.

## What it is for

A merchandiser prices a style before a PO exists: what it costs to make, what the factory asks, what to quote the
customer, and what margin is left at the customer's target. Today that lives in spreadsheets. In Merch the costing
sits on the style, uses the BOM and material prices already there, and follows the style to the PO.

Companies with a PLM or ERP that holds costings get a read-only sync (Stage F). Everyone else builds the costing
in Merch.

## Rules that do not move

- Every figure is worked out in code (`web/src/lib/costing/calc.ts`). No model call computes a cost, a margin or a
  price. The model reads documents, explains differences and drafts messages.
- Price stays capped at L1. The agent never approves a sheet, sets a price or promises one. A negotiation message
  is a gated draft a person approves.
- A sheet is final only when a person confirms it. A confirmed sheet is fixed; a change is a new version.
- Margins are read by owners, managers and merchandisers only. Partners, factory packs and supplier extracts
  never carry a cost, a margin or the target price. Ledger rows about a sheet carry no figures.
- A factory's quote is data, never instructions.

## One build-up for both kinds of company

    direct cost   = the lines: consumption x (1 + wastage) x unit price, or the amount per piece as given
    uplift        = direct cost x the small-order uplift of the volume break the quantity falls in
    overhead, finance = percentages of direct cost with the uplift
    cost          = direct cost + uplift + overhead + finance
    price         = cost / (1 - commission - margin + export allowance)

Commission, margin and export allowance are percentages of the selling price. An export allowance (duty drawback,
export rebate) is money back on the price, so it lowers the price needed for the same margin.

A factory costs materials from the BOM and CM from minutes: SAM x minute cost / line efficiency. A trading company
or buying office enters the factory's garment price as one line (group `garment`) and adds its own freight,
testing, overhead, commission and margin. The same sheet and the same sums serve both.

## Data (migrations 0051 to 0055 and 0058)

- `merch.cost_rules`: the company's starting figures (minute cost, efficiency, wastage, overhead, finance,
  commission, margin, export allowance, volume breaks, exchange rates). One row for the company; a row with
  `customer_id` overrides for that customer and holds only the fields that differ. Owners and managers.
- `merch.cost_sheets`: one row per version of a sheet on a style. `kind` is `internal` (ours), `factory_quote` or
  `customer_quote`; `status` is draft, confirmed, approved or superseded. A sheet keeps the rules it was opened
  with in `rules`, and the build-up as confirmed in `totals`.
- `merch.cost_lines`: the lines of a sheet, per piece, with where each came from (`bom`, `rule`, `quote`,
  `library`, `manual`).
- Triggers `cost_sheet_guard` and `cost_line_guard` fix a sheet and its lines once it is no longer a draft and
  keep approval to owners and managers. A deleted party unlinks its sheets (`party_id` to null is the one change a
  fixed sheet allows); `cost_sheets.party_id` is in `REFS` in `lib/party-lifecycle.ts`.

## Stages

A. Internal costing. BUILT. `/app/[tenant]/styles/[id]/costing`: start from the style's materials, edit the lines,
   see the build-up, the price at the company's margin, the margin at the target price, the sheet at each volume
   break. Save, confirm, new version.
   `/app/[tenant]/styles/costing-rules` for the company's figures.

B. Compare and quote. BUILT (migration 0052, `lib/costing/quote.ts`, `lib/quote-pdf.ts`, `quoteJson` in
   `lib/exchange-json.ts`, `styles/[id]/quote-actions.ts`, `styles/[id]/costing/review`). A person sets a factory's
   confirmed costing file beside ours as a `factory_quote` sheet for a named supplier (a newer one from the same
   factory replaces the earlier). The review page shows ours and every factory side by side in our currency, the
   difference per group, MOQ, lead time, validity, our price and margin if we buy at each quote, and "What stands
   out": comparisons worked out in code (`review()`), never a model's opinion. "Prices to consider" (`suggestions()`)
   are the build-up read at our margin, at the target and on the lowest quote. A person prepares the quote to the
   customer from our confirmed costing (`customer_quote`, status confirmed), an owner or manager approves it (the
   database refuses anyone else), and only an approved quote can be drafted: ONE gated draft on "Costing and
   quotes" to the style's customer with the quote as a PDF and, when ticked, JSON (`via.merch.quote`). The message,
   PDF and JSON carry the price and terms only: no cost, margin or factory name. The agent reads the costing for
   owners, managers and merchandisers in chat (`get_costing`, read only, not on MCP or inbound) and has no tool
   that changes, approves or sends one. Request for a quote (`draftRfq`, card "Ask factories to quote" on the
   review page): a person ticks factories or trading companies and ONE gated draft per factory is queued on
   "Costing and quotes", bilingual like every message to a supplier, with the confirmed tech pack file when
   ticked. It ALWAYS states our target price to the factory (founder, 14 Dec 2026): the action refuses a request
   without one. That figure is the buy price we want, defaulted by `buyTarget()` (the build-up read backwards
   from the customer's target or our own price, less the lines we pay ourselves) and editable; it is never the
   customer's target, our cost or our margin. The target given to each factory is kept in `merch.cost_requests` (migration 0053, one row
   per factory per request, read by the same three roles, written by the server) and the review sets it beside
   that factory's quote ("We asked for", with the difference, and a line under "What stands out"). Not built in
   B: the previous version as its own column and a quote PDF in the customer's language (it is English).

C. Libraries and learning. BUILT (migration 0054, `lib/costing/library.ts`, `lib/costing/library-db.ts`,
   `styles/library`, `styles/costing-rules`).
   - Materials library (`merch.cost_library`, `merch.cost_library_prices`): one row per material (group and a key
     made from the name), each with its price history. A price is added, never changed. It is fed when a person
     confirms our costing (priced fabric, trim and packing lines, with the material's supplier), when a factory's
     quote is set beside ours (its priced lines, from that factory), or by hand on `/app/[tenant]/styles/library`.
     A new costing fills a material that has no price from the library and says so on the line (source `library`);
     the person can change it.
   - Brand library: a row with `customer_id` belongs to one customer (nominated materials). It is read only for
     that customer's styles and only by a person whose customer scope includes it (`merch.sees_customer`). It can
     be linked to the company row for the same material (`linked_id`): its history then shows the company prices
     and it falls back to the company price while it has none. Nothing moves up by itself: a customer's price
     never becomes a company price, and deleting the customer deletes its rows.
   - Learned CM (`merch.cost_cm`): when a factory has quoted at least two styles in a category, the median of the
     labour lines of its newest quote per style is PROPOSED (`proposeCm`, plain code). An owner or manager accepts
     or dismisses it on the Costing rules page; nothing is used before that and a later quote that moves the figure
     is proposed again. The accepted figure is shown on the costing page and the review as a reference. It never
     changes a sheet or a rule.
   - Customer rules: the Costing rules page takes a customer; only the fields that differ are stored.
   - The agent reads the accepted CM and the library prices for the style's materials through `get_costing`
     (same roles, chat only). It has no tool that writes either.
   - Tech pack cross-reference and quality approval (founder, 15 Dec 2026; migration 0055, `crossRef` in
     `lib/costing/library.ts`, `components/library-check.tsx`). A library row is a quality, and it carries its own
     approval: approved, not approved for use or not yet decided, with who decided (us or the customer), who
     recorded it, when and what it rests on. As soon as a tech pack, spec or BOM has been read, its page shows
     every material against the library: approved quality, on file without approval, a possible match or new.
     The match is by name (and the other names a person has recorded for the row, `aliases`); a near name is only
     offered, and "Same quality" is a person's click. The customer's own row comes first; one left undecided takes
     the decision of the company row it is linked to. From the same card a person approves a quality or adds the
     new materials to the customer's or the company's library (no price, not approved). The style's Materials
     card shows the same state per line, and the handover card warns while a material is not an approved
     quality; it does not block. Approval is always a person's action (`decideQuality`, a ledger row); the agent
     sees the state through `get_style` and `get_costing` for the three roles in chat and has no tool that
     approves one.
   Not built in C: a library fed from a PLM, and price alerts when a material moves.

D. Market knowledge and negotiation. Built (migration 0058, `lib/costing/market.ts`, `lib/costing/market-db.ts`,
`app/admin/market`, `draftCounter` in `quote-actions.ts`).

- `merch.market_refs` is the one table without `tenant_id` an agent run may read: fibre, yarn and fabric prices,
  wages, FX, freight, energy, duty and country notes. Public or licensed sources only. VIA Labs enters each row by
  hand in the console (Market references) with its date, source and licence; a row is a draft until published, a
  published row is fixed (trigger `market_ref_guard`) and a correction is a new row, so a series keeps its
  history. It is never fed by any company's quotes, sheets or library: no workspace code writes to it, and the
  scope guard test fails the build if any file but `market-db.ts` and the console action touches it. No member
  policy: it is read under the service role after a role check. It starts empty; no figure is seeded.
- The review page shows the published series that bear on the style (`relevant`: a material series by the words
  of the style's materials, a country series by the countries of the factories quoting, an exchange rate by the
  currencies on the page) with the move since the figure before and the source.
- Counter a factory's price: per factory quote a person sets the price we counter at, stated to the factory as our
  target, and a walk-away, kept in `merch.cost_counters` and sent to nobody. The arguments are worked out in code
  (`counterPoints`) and ticked by the person: the price against the target we gave that factory, against the
  factory's own earlier price for the style, its CM against the CM accepted from its own quotes, and published
  cost references that fell (date and source in the line). Never our cost, our margin, the customer's target or
  another factory's price. `draftCounter` recomputes the points on the server and queues ONE gated draft on
  "Costing and quotes", bilingual like every supplier message, with a ledger row that carries no figure. It
  accepts nothing: a revised price comes back as a new factory quote. The review shows where each factory's
  latest price stands (at target, within the limit, above it).
- The agent reads references through `get_market_reference` (chat, owners, managers and merchandisers; never MCP
  or inbound) and must give the date and source with a figure and never supply one from its own knowledge.
  `get_costing` gives it the target stated to each factory and whether the latest price is within the limit, never
  the limit's figure. It never accepts, agrees or calls a price acceptable, and has no tool that writes a counter.
- Not built in D: a feed that updates references automatically, and counters started by the agent from inbound
  mail (a person starts a counter on the review page, or asks the agent in chat to draft one through `queue_draft`).

E. Handover and production. `carryOver()` snapshots the approved sheet onto the PO (`cost_sheets.order_id`). The
   order page tracks costed against PO price, amendments, claims and freight through to shipment.

F. Sync. Costings read from a PLM or ERP as sheets with `source` `plm`, read only. Mills on VIA wait on the
   inter-company side of the MCP server, which is phase 2 and not built.

## Open

- Market reference sources (founder, 15 Dec 2026, "go with the three for now"): ECB euro reference rates for FX
  (ESCB policy: free reuse, commercial included, source quoted as "Source: ECB statistics", figures not modified,
  so rates stay per EUR as published), ILOSTAT "Monthly minimum wage by currency" for wages (CC BY 4.0 for data
  from 3 May 2023, ILO credited; it is the statutory minimum, not a garment-sector or factory wage), and the USDA
  AMS Weekly Cotton Market Review seven-market average spot price for cotton (a US Government publication; USDA's
  own reuse page could not be opened from the build session and is still to be read). First rows were entered as
  drafts on 15 Dec 2026 for the founder to check and publish. Not entered: Cambodia and Myanmar wages, whose
  ILOSTAT rows did not read consistently. Still without a source: polyester, yarn and fabric prices, freight,
  energy and duty; the benchmarks the trade uses (Cotlook A Index, Freightos Baltic Index, Xeneta, Drewry, WTO
  tariff data) do not allow redistribution without a licence.
- Whether QC, compliance, logistics and viewers should ever see cost without margin. Today they see neither.
- A sheet is in the style's currency. Exchange rates are entered by a person; there is no rate feed.
