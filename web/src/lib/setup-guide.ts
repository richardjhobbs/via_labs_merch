// The set-up guide for owners and managers: one text, three readers. The support desk shows it at
// /support/[tenant]/setup, the company's agent quotes it through get_setup (lib/setup-state.ts), and the
// translations live beside it in setup-guide-i18n/<locale>.json (same ids, same number of steps; built by
// scripts/translate-setup-guide.cjs). A change to what a page does updates this file, the overlays and
// helpdesk/knowledge.ts in the same commit. `{agent}` is the company's own agent name. Written for a person:
// no table names, no file paths.
import de from './setup-guide-i18n/de.json';
import bn from './setup-guide-i18n/bn.json';
import zh from './setup-guide-i18n/zh.json';
import vi from './setup-guide-i18n/vi.json';
import es from './setup-guide-i18n/es.json';
import ja from './setup-guide-i18n/ja.json';

export type GuideText = { title: string; what: string; who: string; steps: string[]; outcome: string };
export type GuideSection = GuideText & {
  id: string;
  path: string;                                   // the workspace page, after /app/<company>
  needs?: 'development' | 'esg' | 'network';      // shown as "on request" when the company does not have it
};

export const GUIDE: GuideSection[] = [
  {
    id: 'agent', path: '/settings#names',
    title: 'Your agent: its name and how it works',
    what: '{agent} is the one agent your people talk to, in the Ask panel at the bottom right of every page. Its name is yours to choose, and you can tell it in plain words how your company wants it to work.',
    who: 'The owner sets the name and the working instructions. Everyone sees them.',
    steps: [
      'Open Settings and find the card Agent names. Type the name (2 to 24 letters) and press Save names.',
      'To tell the agent how your company works, open Agents, press Open the agent tree, and click the agent\'s name at the top. Write your instructions under "How your company wants it to work" and press Save.',
      'Write instructions as standing habits, for example "Always copy the merchandising manager on a delay notice". Prices, bank details and one-off facts do not belong there.',
    ],
    outcome: 'The new name shows everywhere at once. The instructions are added to the agent\'s standing rules from the next conversation. They cannot raise an autonomy level or lift a cap, and each change is written to the ledger.',
  },
  {
    id: 'team', path: '/settings#team',
    title: 'Your team: people, roles and what each person sees',
    what: 'Who can sign in, what they may do, and which customers and tracks they work on. Sign-in is by invitation only.',
    who: 'Owners and managers. A manager cannot make or change an owner, nobody changes their own role, and the last owner stays.',
    steps: [
      'Open Settings, Team, and press Invite a person. Enter the person\'s email, name, role and job title and send the invitation.',
      'Choose the role: owner or manager for people who run the account; merchandiser, QC, compliance or logistics for people who do the work and approve drafts; viewer for people who only read.',
      'To limit a person to certain customers, tick those customers. Nothing ticked means all customers.',
      'Every company has Develop and Produce, and a new person starts with both. To limit someone to one, untick the other.',
    ],
    outcome: 'The person receives an email and signs in with a code, no password. They see only the customers and tracks you ticked, and the agent answers them within the same limits.',
  },
  {
    id: 'autonomy', path: '/ledger',
    title: 'Autonomy: what the agent may send without a person',
    what: 'Every kind of message belongs to a stream, such as delay notices or sample requests. Each stream has a level: L0 record only, L1 the agent drafts and a person sends, L2 the agent may approve routine messages itself, L3 the agent acts within limits.',
    who: 'Owners and managers.',
    steps: [
      'Open Ledger and autonomy. The streams are listed with their current level.',
      'Choose the level for a stream. Start at L1 and raise a stream only once its drafts have needed no edits for a while.',
      'Streams marked as capped (price, claims, order confirmation, and on the development track sample approvals and costing) stay at L1. A person always decides those.',
    ],
    outcome: 'From the next draft, messages on that stream follow the new level. Everything the agent sends on its own is still written to the ledger, and you can lower the level at any time.',
  },
  {
    id: 'desks', path: '/agents#desks',
    title: 'Desks: grouping orders under a senior merchandiser',
    what: 'A desk is a layer of your agent that looks after a group of orders for one senior merchandiser. Decisions the desk may not take go to that person first, and only then to the managers.',
    who: 'Owners and managers add, edit and close desks. Only an owner sets what a desk may approve on its own.',
    steps: [
      'Open Agents, go to Desks and press Add desk.',
      'Name the desk for what it covers, choose the senior merchandiser, and choose how orders are grouped: by customer, supplier, product category or a list of chosen orders.',
      'As owner, set the ceilings: the most the desk may approve per stream. A ceiling never goes above the company\'s autonomy level for that stream.',
      'Press Save desk. To rename desks later, use the Agent names card in Settings.',
    ],
    outcome: 'Open orders move to the desk they match straight away, and the change is on the ledger. Orders on no desk report directly to {agent}. Closing a desk sends its orders back up.',
  },
  {
    id: 'connections', path: '/connections',
    title: 'Connections: mail and messaging channels',
    what: 'The channels the agent reads and replies on. Without a connection the agent sees nothing new from customers and suppliers, and an approved reply cannot be sent.',
    who: 'Each person connects their own mailbox. Company channels (WhatsApp Business, Zalo Official Account) are connected by an owner or manager.',
    steps: [
      'Open Connections. Each person presses Connect on Gmail or Microsoft 365 and signs in to their own mailbox.',
      'Optionally choose one label or folder. Otherwise only mail from the contacts of your customers and suppliers, and from their company domains, is read.',
      'For chats on a phone (Zalo, WeChat, personal WhatsApp), create your forwarding address on the same page and forward messages to it.',
      'To pick files from Google Drive instead of uploading, connect Google Drive and Sheets. It is a separate connection.',
    ],
    outcome: 'New mail from known senders arrives about every minute and is filed under its customer or supplier and PO. Mail from before you connected is not imported, and mail from anyone else is never stored. Replies go out from the mailbox the original came in on, after approval.',
  },
  {
    id: 'parties', path: '/parties',
    title: 'Customers and suppliers: the people the agent listens to',
    what: 'The companies you work with and their contacts. A contact\'s email address is what lets that person\'s mail in, so this list decides what the agent reads.',
    who: 'Any member who can write adds and edits them. Owners and managers archive, delete and confirm bank accounts.',
    steps: [
      'Open Customers and suppliers and press Add, or add from a document: upload a proforma, invoice or PO and check the form before saving.',
      'Set the country and, for suppliers, the tier: 1 garment factory, 2 fabric mill, 3 fibre or yarn.',
      'Add each contact with their email address and language. Mail from an address that is not a contact, or not on the company\'s own domain, is not read.',
      'When a bank account is added it starts as pending. An owner or manager confirms it only after checking it outside the document, for example by calling a number you already know.',
    ],
    outcome: 'Mail from those contacts starts arriving on the next read, drafts to them are written in their language, and the factory\'s country sets the holidays in each order\'s critical path. Bank details can never be edited after saving, and the agent cannot read them.',
  },
  {
    id: 'learning', path: '/agents#learning',
    title: 'Lessons, library and the daily spending limit',
    what: 'How the agent learns your ways of working. A lesson is a short standing instruction. The library holds your playbooks, customer manuals and standards. The spending limit caps what the agents may cost in a day.',
    who: 'Owners and managers confirm or retire lessons, add library documents and set the limit.',
    steps: [
      'Open Agents and scroll to Lessons. Proposed lessons are listed first: they come from a draft someone edited or rejected, or from someone telling the agent in chat how things should be done.',
      'Confirm a lesson to make it a rule, or retire it. Mark a lesson for one customer when it applies to that customer only.',
      'Add documents to the library, for the whole company or for one customer.',
      'Set the daily spending limit in the same section.',
    ],
    outcome: 'A confirmed lesson is followed from the next conversation. A lesson or document for one customer is used only in work for that customer. Past the daily limit, the work nobody is waiting on (the hourly sweep, the morning brief) pauses until midnight, while chat and replies to incoming messages carry on.',
  },
  {
    id: 'hours', path: '/settings#hours',
    title: 'Working hours and time zone',
    what: 'Your company\'s working days, hours and time zone. Background agent work runs inside them, and waiting times are counted in working hours.',
    who: 'Owners and managers set the company\'s hours. Each person sets their own time zone in their profile.',
    steps: [
      'Open Settings and find Working hours. Choose the time zone, tick the working days and set the start and end time.',
      'Ask anyone who works in another country to set their own time zone under their profile in Settings.',
    ],
    outcome: 'Each person\'s morning brief arrives at 07:00 in their own time zone on working days. A decision left open rises to the next person after the limit, counted in working hours only.',
  },
  {
    id: 'development', path: '/styles', needs: 'development',
    title: 'Development track: styles before a PO',
    what: 'Briefs, tech packs, materials and sample rounds before an order exists. The agent reads every tech pack, lists what is missing or unclear, and drafts proposals to the customer for a person to approve.',
    who: 'Every company has it from the start, beside production. Owners and managers decide in Settings, Team, who works in Develop, Produce or both.',
    steps: [
      'Press Develop on the Develop and Produce switch to open it.',
      'Under Styles, press Start from a tech pack and choose the file, or hand the file to {agent} with the paperclip in the Ask panel.',
      'Check the reading and confirm it. A version counts only once a person confirms it.',
      'Review the open points, edit the wording and send the draft from the approval queue.',
    ],
    outcome: 'Each style keeps its tech pack versions, sample rounds, materials and schedule in one file. Sample approvals and rejections are always a person\'s decision. When the PO arrives, a person hands the style over to production.',
  },
  {
    id: 'compliance', path: '/esg', needs: 'esg',
    title: 'ESG and compliance (add-on)',
    what: 'The certificates, audits, codes of conduct, chemical rules and reports your company owes its customers, lenders and authorities, with the dates they fall due.',
    who: 'VIA Labs switches the add-on on. Owners and managers set up programmes and approve reports.',
    steps: [
      'To have it switched on, ask at the support desk or request it from inside the workspace.',
      'Open ESG and compliance and add a programme from a template, or create your own with its requirements and due dates.',
      'Say which suppliers each requirement applies to.',
      'Upload evidence against each task with its validity dates. Invite a person at a supplier as a partner if they should upload their own.',
    ],
    outcome: 'Tasks are created ahead of each due date, owners are emailed, and requests to suppliers are queued for approval. A report is fixed once an owner or manager approves it. Nothing is sent automatically.',
  },
  {
    id: 'own-agents', path: '/settings#agents',
    title: 'Your own agents (MCP)',
    what: 'A member can let an agent they run themselves work in the workspace as them, through a personal token.',
    who: 'Any member issues their own token. Owners and managers can see and revoke every token in the company.',
    steps: [
      'Open Settings and find Your own AI tools (MCP tokens). Name the token, choose its tracks and whether it may queue drafts, and create it.',
      'Copy the token straight away, since it is shown once, and paste it with the address shown into your agent\'s settings.',
      'Revoke a token there whenever it is no longer needed.',
    ],
    outcome: 'That agent reads what the person can read and, if allowed, queues drafts for approval and records the dates and compliance values it reports. It never sends, approves or decides. A token lasts 90 days and every call is logged.',
  },
  {
    id: 'network', path: '/network', needs: 'network',
    title: 'Your profile on the VIA network',
    what: 'A public profile of the company on the VIA network, where brands, retailers and their agents look for manufacturing and sourcing partners. Your agent drafts it from your own company profile, brochure or website; you check it and publish. It never includes your orders, styles, customers, prices or conversations.',
    who: 'Owners and managers write and publish it. VIA Labs switches it on for factories, trading companies and buying offices at your request.',
    steps: [
      'Open Settings and press Open the profile on the card Your profile on the VIA network.',
      'Upload your company profile, brochure or capability deck, give your website, or both, and press Read and draft. You can also give them to your agent in the assistant. Certificates accepted in your ESG records are added for you.',
      'Check the profile as buyers will see it and the points your material did not say. Add those in Correct or add details, or give your agent more material, then press Publish to the VIA network.',
      'Publish again at least every 90 days to confirm it is current, and withdraw it from the same page at any time.',
    ],
    outcome: 'VIA checks the company against public sanctions and forced labour lists, then lists the profile at app.getvia.xyz/makers, where buyer agents find it through the VIA network. Every publish and withdrawal is a row on your ledger.',
  },
  {
    id: 'via-access', path: '/settings',
    title: 'VIA Labs access, add-ons and getting help',
    what: 'VIA Labs staff cannot open your orders, customers, conversations or ledger unless you grant access. Add-ons are switched on by VIA Labs at your request.',
    who: 'Owners and managers grant and revoke access.',
    steps: [
      'When VIA Labs asks for access, the request appears in Settings under VIA support access. Grant it or decline it.',
      'Revoke a grant at any time from the same card.',
      'To ask for an add-on, a connector or a change, start a conversation at the support desk.',
    ],
    outcome: 'A grant lasts 72 hours and is written to your ledger with every opening. A change you ask for is logged with VIA Labs, and the conversation tells you when it is approved and when it is live.',
  },
];

const OVERLAYS: Record<string, Record<string, GuideText>> = { de, bn, zh, vi, es, ja } as never;

// The guide in a locale, with the company's agent name filled in. A section the overlay lacks, or whose steps
// do not line up with the English, falls back to English.
export function guideFor(locale: string, agentName: string): GuideSection[] {
  const o = OVERLAYS[locale] || {};
  const fill = (s: string) => s.replaceAll('{agent}', agentName || 'your agent');
  return GUIDE.map((g) => {
    const x = o[g.id];
    const t: GuideText = x && Array.isArray(x.steps) && x.steps.length === g.steps.length && x.title && x.what && x.who && x.outcome ? x : g;
    return { id: g.id, path: g.path, needs: g.needs, title: fill(t.title), what: fill(t.what), who: fill(t.who), steps: t.steps.map(fill), outcome: fill(t.outcome) };
  });
}
