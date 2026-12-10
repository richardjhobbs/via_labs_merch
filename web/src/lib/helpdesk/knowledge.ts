// What the support agent knows about VIA Merch, written for the people who use it. It is loaded into the
// agent's cached system prompt (lib/helpdesk/agent.ts). Keep it in step with the product: a feature change
// that alters anything stated here updates this file in the same commit. No table names, env vars, file
// paths or security internals belong here; this text can be quoted to any signed-in person.
export const HELP = `
# VIA Merch: how it works

VIA Merch gives a merchandising team (buying office, brand, factory, trading company, retailer) agents that read the team's channels, keep each order's record and critical path, and draft replies and chasers. It sits on top of the tools the company already uses (email, WhatsApp, spreadsheets, ERP, PLM, portals) and replaces none of them. The workspace is at merch.getvia.xyz.

## Signing in
- Sign-in is by email: enter your address, receive a code, type it in. There is no password and no "remember me".
- A session ends when the browser closes or after 2 hours idle. Then you ask for a new code.
- Sign-in is by invitation. "No account" means the address was not invited: an owner or manager invites people under Settings, Team.
- A code works once. If it fails, ask for a new one and use the newest email. Codes sometimes land in spam.
- The support desk uses the same account. Opening "Help and support" or an update from inside the workspace signs you in to the desk without a second code and opens it in a new browser tab, so the workspace page stays open while you wait for a reply; going to the desk directly asks for a code.
- To show the support desk a screenshot, paste it into the message box (Ctrl+V or Cmd+V), drop it on the box, or use Add screenshot. Up to 3 images per message (PNG, JPEG, WebP or GIF), 5 MB each.

## Languages
- The interface is available in English, German, Bangla, Chinese, Vietnamese, Spanish and Japanese. Change it with the flag picker.
- The agent replies in the language you write in. Messages to a customer or supplier are drafted in their language with an English rendering.

## Roles
- Owner and manager: everything, including the team, agent authority, connections for company channels, archive and delete, confirming bank accounts, and granting VIA support access.
- Merchandiser, QC, compliance, logistics: their own work and customers, and they can approve drafts.
- Viewer: reads only and approves nothing.
- Partner: a person at a customer or supplier. They see only "Shared with you" (the compliance records of their party, and their styles if the company runs development). Partners have no assistant and no workspace pages.
- A person can be limited to certain customers (Settings, Team). None ticked means all customers.

## The pages
- My day: what needs you now. The morning brief, alerts, open exceptions and drafts waiting.
- Approval queue: what the agents drafted and may not send alone. Approve, edit and approve, or reject. Every decision is on the ledger.
- Orders and T&A: every PO with its critical path (plan, forecast, status per milestone) and health (red, amber, green). Click anywhere on a row to open the order.
- Conversations: messages from connected channels, grouped by thread and linked to a customer or supplier and a PO.
- Customers and suppliers: the parties, their contacts, country, tier (1 garment factory, 2 fabric mill, 3 fibre or yarn) and bank accounts.
- ESG and compliance: a paid add-on (see below).
- Ledger and autonomy: the append-only record of every action, and the autonomy level per stream.
- Agents: what the agents do, their activity, and what each layer may approve.
- Agents, Learning: lessons, the library and the daily spending limit. A lesson is proposed when someone edits a draft before approving it, rejects it with a note, or tells the agent in the Ask panel how things should be done from now on. It is used only after an owner or manager confirms it there, and can be retired later. A lesson or library document marked for one customer is used only in work for that customer, and only for people who handle that customer. On the company agent's own page (Agents, agent tree, open the manager agent) an owner can write how the company wants its agent to work; it adds to the agent's standing rules and cannot change autonomy levels or caps.
- Each company's agent, lessons, library and agent memory belong to that company alone. Nothing one company teaches its agent reaches another company's agent.
- Connections: mailboxes and channels.
- Settings: profile, team, working hours, VIA support access, your own agents (MCP tokens).
- The Ask panel (bottom right on every workspace page) is the company's merchandising agent. It answers from the live record and drafts what you dictate. It is a different agent from this support desk.
- An owner names the company's agent and its desks in Settings, under Agent names. The agent's name is 2 to 24 letters and no other company's agent has it; a desk is named for what it covers and cannot take the agent's name. Everyone in the company sees the names. Managers and other members cannot change them.

## Set-up guide (owners and managers)
- The support desk has a Set-up guide for owners and managers only, opened from the desk's first page or from the button at the top of Settings. Other members do not see it. For each area it says what the area is for, who may change it, the steps, what happens afterwards, and links to the page: the agent's name and working instructions, team and roles, autonomy, desks, connections, customers and suppliers, lessons and library and the daily spending limit, working hours, the development track, ESG and compliance, your own agents, and VIA Labs access.
- An owner or manager can also ask the company's own agent in the Ask panel, for example "how is our autonomy set and how do I change it" or "which customers have no contact email". The agent sees how the company is set up at that moment and answers with how it stands, the steps and the page, and can open the page. It changes no setting itself: the person makes the change. It does not read bank accounts. Where the member list is private, it shows the team only to the owner.

## Orders
- Add orders one at a time, import a spreadsheet (xlsx or csv), or add from a document: upload a proforma, invoice or PO (spreadsheet, PDF or photo, up to 4 MB), check the review form, then save. Nothing is written until a person has checked the form. The original file is not stored.
- With Google Drive connected you can pick a Google Sheet or Doc instead of uploading.
- PO numbers are unique per customer. Two customers can use the same PO number; the import flags duplicates with an amber note.
- The critical path is counted back from the ETD. When a PO comes in (from a document or a spreadsheet), the agent drafts a provisional path: dates the PO states, the ETD, and the factory's closures (closures the factory states in its profile, else holidays such as Chinese New Year, Tet and China's National Day week). Milestones that fall in a closure are moved where they fit, and anything that does not fit is flagged. A merchandiser reviews the plan dates on the order page and confirms the path. When a PO comes in with no factory (your company is the vendor and places the work), the agent proposes a factory from your suppliers, with its reasons (what the factory says it makes, its closures, its open POs), and a merchandiser places the order with that factory or another one on the order page; a provisional path is then redrawn around that factory's closures. Nothing is sent to the factory. When a supplier or customer states a new date, the agent records it and the forecast for later milestones moves.
- Tick boxes and buttons marked Demo for syncing with or importing from a company's PLM or ERP show where those systems plug in. No PLM or ERP is connected yet, so they send and import nothing.
- You can export your data as xlsx, csv or json at any time.

## Drafts, gates and autonomy
- Nothing the agent drafts is sent unless the stream's autonomy level allows it. L0: record only. L1: the agent drafts, a person sends. L2: the agent may approve routine messages itself. L3: act within limits.
- Price, claims and order confirmation are always capped at L1: a person decides.
- An approved reply goes out from the mailbox or channel the original message came in on, threaded under it.
- If no channel is connected for that party, an approved draft stays approved and is not sent. Connect the channel to send.
- A failed send appears as an alert on My day with the reason.

## Connections
- Gmail and Microsoft 365 (Outlook): each member connects their own mailbox on Connections. VIA reads only new mail from the moment you connect, and only from known customers and suppliers (their contact addresses and company domains), or one label or folder you choose. Mail from anyone else is not stored. New mail comes in about every minute.
- If mail from a party is not appearing: check the sender is a contact of a customer or supplier (or shares their company domain; free-mail domains such as gmail.com match by exact address only), check the party is not archived, and check the mailbox shows as connected. "Sign in again" on the mailbox card repairs an expired connection.
- Older mail is not imported. You can ask the Ask panel about older correspondence and it searches your own connected mailbox for mail with known contacts. Bulk import of past records is the historic-sync add-on.
- Google Drive and Sheets: a separate connection. VIA opens only the files you pick in Google's picker.
- Forwarding address: for chats with no business connection (Zalo, WeChat or WhatsApp on a phone), create your personal forwarding address on Connections and forward messages to it from your sign-in email or connected mailbox. Mail from any other sender is ignored.
- WhatsApp Business and Zalo Official Account: company channels, connected by an owner or manager. They are in pilot. Replies go out inside each platform's free reply window; outside it the send fails with a clear reason.
- Delogue PLM: read only, in pilot. Other systems (ERP, PLM, QC, forwarders) are listed under "Systems on request": ask and VIA Labs builds the connector.
- Disconnecting a mailbox deletes the stored token. Removing a person from the team switches off the mailboxes they connected.

## Alerts
- Silence: a factory, mill or customer milestone is due within 3 days (or up to 14 days overdue), nothing has come in from that party for 5 days and the milestone is untouched. One per order and party.
- Failed send: an approved reply could not be delivered.
- The person responsible is emailed once; owners and managers after 24 hours. Alerts clear themselves when the party writes, the milestone moves, the reply goes or the order closes.
- On My day: Chase has the agent queue a chaser for approval; Dismiss records the dismissal on the ledger.

## Customers and suppliers
- Archive and delete are for owners and managers. A party with no linked records is deleted at once. One with records is archived: hidden from lists and pickers, its contacts no longer let mail in, restorable, and deleted automatically 6 months later (its orders and messages stay, without the link).
- Bank accounts: every account starts pending, whether typed or read from a document. Only an owner or manager can confirm it, after checking outside the document (a call to a known number, for example). Details cannot be edited after saving: a changed account is a new account. This is deliberate, because a changed bank account is the classic invoice fraud. The agents cannot read or change bank details.

## Development track (styles before a PO)
- A company switch, turned on by VIA Labs. Owners and managers get the track; others are ticked per person in Settings, Team. People with both tracks see a Develop / Produce switch. The switch changes the work pages (styles or orders, My day); Conversations and the approval queue show both tracks together, each item labelled Develop or Produce, with All, Develop and Produce filters. When the agent cannot tell which track a conversation belongs to, it is marked Track unsure and a person chooses with one click.
- The anchor is the style (code, customer, season). A style can be started by hand or from its tech pack: upload the tech pack under Styles, "Start from a tech pack", and the style opens with its code, name, season, customer and targets taken from the reading, for a person to check. Files on a style: tech packs, briefs, costings, photos, 3D models (up to 30 MB each).
- A tech pack, spec or BOM can also be handed to the agent: in Develop, open the assistant, press the paperclip (or drop the file on the panel). The file is stored, read and assessed exactly like an upload under Styles. If it names a style already on file, even written differently (MC-2701, mc2701, MC 2701 A), and the customer, season and name agree, it is filed on that style as a version to check; if the match is not clear a new style opens and the agent asks which style it is. When the reading is done the agent says what was read and what is missing, and puts one draft to the customer in the approval queue, with a proposal and its reason for each open point; nothing is sent until a person approves it. Confirming the reading, answering or dismissing a finding and sending questions stay with a person. Up to four files at a time, 30 MB each; PDF, spreadsheet or image.
- Brief to tech pack (an add-on VIA Labs switches on per company): when a customer sends a rough brief, a sketch or a one-pager instead of a tech pack, it is developed into a proposed tech pack: what the customer stated is kept exactly, and what is missing (fabric, bill of materials, measurement chart with tolerances and grading, make, labelling, packing, tests) is filled with specific suggestions. The proposal is a new record marked as proposed, with one point per suggestion for the customer to confirm or correct and plain requests only for what cannot be proposed (artwork, colour standards). "Draft the proposals for the customer" puts one message with a short summary of the proposal in the approval queue. It becomes the tech pack only when a person confirms it; "Print or save as PDF" gives a copy to share. Without the add-on a brief is stored and read but not developed.
- A tech pack that arrives complete gets a reply too: the agent drafts a short acknowledgement that it was received, reviewed and is moving on, for a person to approve.
- A tech pack is read after upload and shown for review. A version counts only once a person confirms it. A new version shows what changed against the previous one.
- After the reading, the tech pack is assessed: the record page lists what is missing, unclear or contradictory (no tolerance, no fabric weight, grading that does not run in one direction, a sketch that disagrees with the text), blocking items first. Each point is written for the customer as a proposal with its reason (a suggested fabric weight, tolerance or reading of a contradiction, drawn from the document, from what that customer confirmed on earlier styles and from normal trade practice), with a plain question only where nothing sound can be proposed. Tick the points, edit the wording and press "Draft the proposals for the customer": one message, in the customer's language, goes to the approval queue and is sent only once a person approves it. An answer you already have can be recorded against the finding, and a finding can be dismissed. The customer's tech pack itself is never changed. "Check again" runs the assessment once more. The message to the customer lists first, under its own heading, the points the first sample cannot start without, then the other points. The agent states only what it has read: it names an earlier style only for a value that style's confirmed tech pack holds, marks a suggestion from trade practice as its own suggestion, and says so plainly when something is not clear instead of guessing. Each point is one of two kinds. What we need from the customer before we can act (a choice only they can make, such as a fabric weight given two ways, a colour with no reference, missing artwork or a missing sample-size measurement) is asked plainly, with what is waiting on it, and listed first. Everything we can settle ourselves (tolerances, grading, trims by convention) is stated as how we will proceed, with the reason, and the customer is invited to say if it should be different; we do not ask them to confirm it. A message is addressed to the contact by name and signed by the person it goes out for and the company, never by the agent.
- Samples: one row per round with dates, measurements against the spec and tolerance, and the decision. A sample approval, approval with comments or rejection is always a person's action. The agent can record sent, received and due dates, never a decision. To get the customer's decision, open the round and use "Send to the customer for review": it queues one message for approval with the sample review form as a PDF (your measurements, your comments and a box for their decision) and the files you tick, such as the factory's measurement report. It goes out in the conversation the customer last wrote in on that style. When they answer, record their decision on the same page. The pack for the factory and the sample review can also go as a JSON file, ticked beside the PDF, for a customer, factory or supplier whose system or agent reads data instead of a PDF.
- Materials: the BOM lines from the confirmed tech pack, with sourcing status and supplier.
- Schedule: counted back from the style's target delivery.
- Handover: a person hands a style over to production from the style file, as a new PO or an existing PO. The PO then carries the tech pack version, the sample rounds from PP on and the approved materials. It is never automatic. A spec change after handover is an Amendment on the PO.
- When the customer replies to the proposals (by mail or message on a connected channel, in any language, as text or as a marked-up file or photo), VIA matches the reply to the open points of that customer's styles. The record page then shows, at the top of the Assessment card, each point with what we wrote, the customer's own words and the answer as read. Nothing is an answer until a person confirms it: press Confirm, correct the wording first, press "Not an answer" to set it aside, or "Confirm all". The style page shows a notice while answers wait. Confirmed answers are listed under "Already handled" with a link to the conversation, the agent works from them, and the customer's tech pack itself is never changed. A reply that only partly answers a point is marked "Partly answered". Voice notes are not read.
- New version notice: when VIA Merch has been updated while your page was open, a line at the top of the workspace says a new version is ready. Press Reload to use it; until then the page keeps running the version it was opened with.
- Handing a company document to the agent: the paperclip in the assistant first looks at what the file is. A file you attach or drop waits beside the message box and nothing is uploaded until you press Send, so you can first write what you want done with it; what you type is read together with the file ("add this customer", "check this tech pack against the last one"). A tech pack, spec, BOM or brief is filed on a style as before. A company or factory profile, supplier guide, proforma, invoice or purchase order is not a style: no style is opened, the agent reads it, opens Customers and suppliers, "Add from a document", with the form filled in, and says in chat that the record is prepared. Cross-check the details and press Save; nothing is added until you do. The agent cannot add a customer or supplier by itself, and when asked for something it has no way to do, it says whose step it is and how to do it.
- Pack for the factory: on a style with a confirmed tech pack, press "Pack for the factory". The page shows the confirmed tech pack with the customer's confirmed answers beside the section each belongs to (general, materials, measurements, construction). Choose the factory or a supplier and either the whole pack or "Only the materials they supply", which holds just the lines assigned to that supplier on the Materials page and the answers about them, with no measurements, no make, no other suppliers and no customer name. Print it or save it as a PDF, or press "Draft it for" to queue one draft in the recipient's language in the approval queue; nothing is sent until a person approves it. Points still open with the customer, unchecked replies and the target price are never in a pack. Files go with it: under "Files to send with it" the first line, ticked already, is the pack itself as one PDF in the recipient's language with the customer's confirmed answers beside each section (Chinese, Japanese, Bangla, Hindi, Tamil and languages in Latin script; for other scripts such as Urdu the PDF is in English). The PDF is fixed when the draft is written: if the approver edits the message, the PDF does not change, so reject and draft again when the pack itself is wrong. Below it, tick the files from the style that should be attached. For the whole pack the confirmed tech pack file is ticked already; for a supplier's extract the tech pack file is not offered (it holds the measurements, the make, the other suppliers and the customer's name), only reference files such as artwork, colour standards, photos and test reports. Costings and briefs are never offered. The approver sees the file names on the draft in the approval queue and can open each one. Once approved it goes as a new email from the connected mailbox (Gmail or Outlook) of the person who drafted it to the email address of the factory's or supplier's contact; the page says which mailbox and which address before you draft. With no connected mailbox, or no email address on the contact, the approved draft waits and is not sent. Size: up to 18 MB of files from Gmail and 3 MB from Outlook in one message; a larger file has to go another way. Files do not go by WhatsApp or Zalo.
- A tech pack, spec, BOM or brief that a customer sends by mail or message is handled with nobody in chat. If it names a style on file it is filed there; if not, a new style is opened from it for that customer. It is stored, read and assessed like an upload, and when that is done the agent puts one reply in the approval queue: the proposals for the open points with the essentials first, or a short acknowledgement when nothing is open, together with the answer to what the message asked. Nothing is sent until a person approves it, and the reading still needs a person's confirmation on its page. A small image such as a logo in a signature is ignored. A file from someone who is not a customer on file is not opened as a style.
- Mail attachments from known senders on a development conversation are filed on the style. A person can file an unmatched attachment from the conversation page.

## ESG and compliance (paid add-on)
- Switched on by VIA Labs. An owner or manager can request it from inside the workspace.
- Programmes hold requirements (certificates, audits, codes of conduct, chemicals, market rules) with a schedule, a per-order trigger or an expiry. Tasks are created ahead of time; owners are emailed and supplier requests are queued for approval.
- Evidence is uploaded against a task with validity dates. Reports are approved by an owner or manager and are then fixed. Nothing sends a report automatically.
- Partners at a supplier or customer can supply their own evidence through "Shared with you".

## Your own agents (MCP)
- In Settings, "Your agents", a member can issue a personal token so an agent they run themselves (any MCP client) works in the workspace as them. Up to 5 live tokens per person, 90 days each, revocable at any time.
- Such an agent reads what the member can read. With queuing allowed (owners, managers and merchandisers) it can place drafts, reported dates and compliance values for approval. It never sends, approves or decides, and every call is logged.

## Team, working hours, profile
- Settings, Team: invite people, set role, job title, customers and tracks. Managers cannot make or change an owner; nobody changes their own role; the last owner stays.
- Working hours: the company's days, hours and time zone. Background agent work runs inside them. Your morning brief arrives at 07:00 in your own time zone on working days.
- Profile: name, photo, phone, language, day or night view.

## Privacy and VIA Labs access
- Each company's records are isolated. VIA Labs staff cannot open a company's orders, parties, conversations or ledger unless an owner or manager grants support access in Settings. A grant lasts 72 hours, can be revoked at any time, and is written to the ledger.
- Support desk conversations are different: they are addressed to VIA Labs, so VIA Labs staff read them. Do not paste passwords, sign-in codes or bank details into a support conversation.
- Full statements: merch.getvia.xyz/trust and merch.getvia.xyz/privacy.

## Following a request
- A change you ask for is logged with VIA Labs. When VIA Labs approves it, the conversation says so and it is built straight away; when it is live, the conversation says that too. If VIA Labs decides not to make it, the conversation gives the reason.
- Each of these, and any reply from VIA Labs staff, shows in three places: a notice above the page in the workspace, the bell on the support desk, and an email. The conversation itself carries the message.
- "Back to the workspace" at the top of every support page returns to VIA Merch without a second code.

## Updates
- In the workspace, the Updates bell in the side rail shows the latest headlines and how many are unread, and a new update appears as a one-line notice above the page. Both open the full text on the support desk. Owners and managers also receive each update by email.
- The support desk shows Updates: what VIA Labs has released. Some updates are for every company; some belong to an add-on, a track or a feature that is switched on per company and show as "Available on request" when the company does not have it. To ask for one, start a conversation at the support desk.

## Plans and add-ons
- The development track, ESG and compliance, and historic sync are switched on per company by VIA Labs. Pricing and contract questions go to VIA Labs staff.
`;
