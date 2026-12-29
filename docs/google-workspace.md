# Google Workspace: the AI Tools Addendum and how VIA Merch works around it

Founder, 29 Dec 2026. Google's Workspace AI Tools Addendum takes effect on 1 Feb 2027; billing and quota
enforcement on 1 Apr 2027. We do not write to Google about it: larger customers have the same problems and
will be answered first. We watch for changes and build workarounds that do not depend on Google's answer.

## The watch

A scheduled task, "Google Workspace MCP watch for VIA Merch", runs every Monday at 13:43 Singapore time. It
reads the addendum, the MCP tool lists, the quota and price pages, the release notes and the Workspace
updates blog, compares them with the baseline of 29 Dec 2026 written into its prompt, and reports what moved.
It changes nothing. When something moves, update the baseline in the task's prompt and this file.

The six things it reports on: a way to fetch attachment files through the MCP; any softening or delay of the
storage and delete-on-disconnect rules or of the two dates; the free allowance and prices; a history or push
tool for Gmail; the scopes the Gmail MCP accepts; a new version of the addendum.

## Attachments: save and add (built, with the MCP connector, not live)

Google's Gmail MCP names a message's files and never hands them over. On a mailbox connected through the MCP:

- A message that carries a document (PDF, spreadsheet, 3D file) is kept back (`raw.files_wait`) and the owner
  of the mailbox is emailed at once: who sent which files, and a button to the conversation. An image alone
  never holds a message back (a signature or logo cannot be told from a photo by its name).
- The conversation shows "Files to add from Gmail" (`components/held-files.tsx`): Open in Gmail, choose the
  saved files, or carry on without them. An added file is stored as that message's attachment, exactly as
  the REST connector stores one, so filing on the style, reading, assessment and the one gated reply follow
  as they do today. Any writing role who can see the conversation can add the files; each is a ledger row.
- After 4 hours (`HOLD_HOURS`) the message is read without its files (drain, `held` at :37). The agent is then
  told which files it has not seen, may not answer for their content, and says in the draft's impact line
  that a person must add them. Files added later are filed on a style by hand from the same card.

Files a person uploads were never obtained through Google's API, so the storage rules below do not reach them.

## Stored data: the plan

What the addendum says: no user data kept after a person disconnects, and Google's blog reads it as "no
permanent raw storage". What Merch keeps today from Gmail: the text of messages from known senders, their
attachments, an English rendering, and ledger rows that quote the first 140 characters. A company's order
correspondence is its record, so we do not accept deleting it. The reading below is ours, not legal advice.

1. Now, until Google moves or 1 Feb: nothing is deleted and nothing changes. The watch tells us if the rule
   softens.
2. Take mail in by a route that is not Google's API (recommended, not built). Each member already has a
   forwarding address (`fw-<token>@in.getvia.xyz`, Resend). A Gmail filter that forwards mail from the
   company's customers and suppliers to it delivers the full message and every attachment by ordinary mail.
   Nothing arrives through a Google API or MCP, so neither the storage rules, the attachment gap nor the
   per-request charges apply to it, and the same works for Outlook and any other mail system. To build:
   accept mail at a forwarding address when the original sender is a known contact (today only the member's
   own address is accepted), store its attachments (today only their names are kept), show Gmail's
   forwarding confirmation code to the member, and a Connections card that walks through the filter.
3. Keep the Gmail connection for what only it can do: sending approved replies from the person's own
   mailbox in the right conversation, and `search_mailbox`, whose results are never stored. What we store of
   a sent message is our own draft, written in Merch.
4. If Google holds the rule past 1 Feb and a mailbox still reads through the MCP: on disconnect, offer the
   owner a download of that mailbox's conversations, then delete the message text and English rendering that
   came through Google for that mailbox after 30 days. Ledger rows, confirmed records, approved drafts and
   files a person added stay: they are the company's own work. Not built; the founder decides before it is.

Open for the founder: go ahead with step 2; the 30 days in step 4.
