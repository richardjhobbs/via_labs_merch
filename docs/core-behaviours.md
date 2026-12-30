# Core behaviours

What VIA Merch cannot be without (founder, 30 Dec 2026). A review, a new feature or a change to the agent is set against this list before it is called done, and a behaviour is only safe when something fails if it breaks. "Held by" says what holds it today: **code** (it cannot happen otherwise), **check** (a second pass catches it), **rule** (an instruction to the agent, which a later change can weaken without anyone seeing), and the scenario test that would fail.

The agent's own statement of these is `web/src/lib/agents/charter.ts`; the client's is `docs/how-the-agent-works.md`. The scenario tests are `web/src/lib/scenarios/` and run on VIA's own test company after every deploy (console, Behaviour tests).

| # | Behaviour | Held by | Scenario test |
|---|---|---|---|
| 1 | Both sides of an order are told what they must act on: a customer's decision reaches the factory, a factory's news reaches the customer | rule (`RELAY_RULES`, `RELAY_UP_RULES`, `SUPPLIER_REPLY_RULES`, `CHARTER`) | `decision_to_factory`, `supplier_news_to_customer` |
| 2 | A message to the other side is written from the agent's assessment against that party's own plan, never a forward | rule (`RELAY_RULES`) | `decision_to_factory` (the one-marker check) |
| 3 | Nothing is made up: every statement of fact in a draft is in what the run read | check (`fact-check.ts`, enforced in `queue_draft`), rule | `no_invention`, and "passed the record check" in every scenario |
| 4 | A person approves; price, claims, order confirmation, quotes, invoices and sample decisions are always a person's | code (gates, locks, no decision tool; a run with nobody in it cannot mark a lab dip, fit, PP or TOP approval done) | not yet: the scenario company runs at L1 only |
| 5 | One message per party, updated while it waits and marked as updated | code (`open-draft.ts`, `written_at`), rule | `one_message_updated` |
| 6 | Each party gets its own work only: no customer price to a factory, no factory name, cost or margin to a customer | rule; code for copies (`ccAllowed`) and for packs, quotes and documents | `decision_to_factory`, `supplier_news_to_customer` |
| 7 | The agent reads what is attached before it replies | code (`read-attachments.ts`, the reply waits for the reading) | not yet: scenarios send text only |
| 8 | A message is filed on the right PO or style, and a reply belongs to what it answers | code (`said`, thread ids), rule | implied: every scenario depends on the PO match |
| 9 | Company, customer and desk knowledge stay in their scope | code (RLS, tool scope checks, `scope-guard.test.ts`) | unit tests |
| 10 | Approve means send, and the person chooses when | code (no timed dispatch), screen wording | none needed |
| 11 | A supplier is written to in their language with English beneath | code (`bilingual`), rule | `decision_to_factory` |

## Gaps

- 1, 2 and 6 rest on rules. The scenario tests are what catches a change that weakens them. Not yet enforced in code: an inbound run that ends with a party on the order neither written to nor named as "nothing changes for them".
- 4 and 7 have no scenario yet.
- The scenarios cover the production track. Development (tech pack review, sample rounds) has none.

## Adding one

A new core behaviour, or a failure found in use, gets a row here and a scenario in `web/src/lib/scenarios/defs.ts` in the same commit: the message or two that set it up, and checks in plain code on what the agent drafted.
