// The wire format of Google's Gmail MCP server (gmailmcp.googleapis.com), kept pure so the build can test it.
// Google's Workspace AI Tools Addendum (in force 1 February 2027) requires an AI-driven tool to reach Gmail
// through this server instead of the Gmail REST API. The server is stateless Streamable HTTP: every request
// carries its own capabilities, an answer is JSON or one SSE event, and an action Google wants the mailbox
// owner to confirm comes back as `input_required` with a `requestState` to replay.
// Reference: developers.google.com/workspace/guides/mcp-elicitation and .../gmail/api/reference/mcp

export const GMAIL_MCP = 'https://gmailmcp.googleapis.com/mcp/v1';
export const MCP_VERSION = '2026-07-28';
const CLIENT = { name: 'VIA Merch', version: '1.0.0' };

export type Choice = { id: string; label: string };
export type Confirm = { state: string; choice: string };

// Google paused the call until the mailbox owner chooses. Nothing was read or sent.
export class ApprovalNeeded extends Error {
  constructor(public state: string, public question: string, public preview: string, public choices: Choice[]) { super('Google asks the mailbox owner to confirm'); }
}

export const mcpHeaders = (token: string) => ({ authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': MCP_VERSION });

// A replay must carry exactly the arguments of the call Google asked about: requestState is bound to them.
export function callBody(name: string, args: Record<string, unknown>, confirm?: Confirm) {
  return { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args,
    ...(confirm ? { requestState: confirm.state, inputResponses: { approval_choice: { action: 'accept', content: { approval_choice: confirm.choice } } } } : {}),
    _meta: { 'io.modelcontextprotocol/protocolVersion': MCP_VERSION, 'io.modelcontextprotocol/clientInfo': CLIENT, 'io.modelcontextprotocol/clientCapabilities': { elicitation: { form: {} } } } } };
}

type Rpc = { result?: Record<string, unknown>; error?: { code?: number; message?: string } };

// JSON, or Server-Sent Events whose `data:` lines hold the JSON-RPC payload (the last one with a result wins).
export function readBody(text: string, contentType: string | null): Rpc {
  if (!/text\/event-stream/i.test(contentType || '')) { try { return JSON.parse(text) as Rpc; } catch { return { error: { message: text.slice(0, 200) || 'empty answer' } }; } }
  let found: Rpc | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    try { const j = JSON.parse(line.slice(5).trim()) as Rpc; if (j.result || j.error) found = j; } catch { /* a partial or keep-alive line */ }
  }
  return found || { error: { message: 'no result in the event stream' } };
}

// The tool's own data, or the reason there is none.
export function resultOf<T>(p: Rpc): T {
  if (p.error) throw new Error(`Gmail MCP ${p.error.code ?? ''}: ${p.error.message || 'error'}`.replace('  ', ' '));
  const r = p.result || {};
  if (r.resultType === 'input_required') {
    const req = ((r.inputRequests as Record<string, { params?: { message?: string; requestedSchema?: { properties?: Record<string, { title?: string; enum?: string[]; enumNames?: string[] }> } } }> | undefined) || {}).approval_choice?.params;
    const f = req?.requestedSchema?.properties?.approval_choice;
    const ids = f?.enum || [];
    throw new ApprovalNeeded(String(r.requestState || ''), f?.title || 'Allow VIA Merch to do this?', req?.message || '', ids.map((id, i) => ({ id, label: f?.enumNames?.[i] || id })));
  }
  const content = (r.content as { type?: string; text?: string }[] | undefined) || [];
  const text = content.find((c) => c.type === 'text')?.text || '';
  if (r.isError) throw new Error(`Gmail MCP: ${text.slice(0, 240) || 'the tool failed'}`);
  if (r.structuredContent) return r.structuredContent as T;
  try { return JSON.parse(text) as T; } catch { return {} as T; }
}

// ------------------------------------------------------------------ reading

export type MMeta = { id?: string; mimeType?: string; filename?: string };
export type MMsg = { id: string; threadId?: string; viewUrl?: string; sender?: string; toRecipients?: string[]; ccRecipients?: string[]; date?: string; internalDate?: string; labelIds?: string[]; subject?: string; plaintextBody?: string; attachments?: MMeta[]; addressDisplayNames?: { emailAddress?: string; displayName?: string }[] };
export type MThread = { id: string; messages?: MMsg[]; messageCount?: number };

export const whenOf = (m: MMsg) => Number(m.internalDate) || Date.parse(m.date || '') || 0;

// The MCP has no history cursor, so a pass searches from the day before the last message read (Gmail's
// `after:` counts whole days) and the stored message ids keep anything from coming in twice.
export function pollQuery(cfg: { filter?: string; label?: string | null }, since: number) {
  const d = new Date(since - 864e5);
  const after = `after:${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`;
  const where = cfg.filter === 'label' && cfg.label ? `label:${cfg.label.trim().toLowerCase().replace(/[\s/]+/g, '-')}` : 'in:inbox';
  return `${where} ${after}`;
}

const NOT_INBOUND = ['SENT', 'DRAFT', 'SPAM', 'TRASH'];
// Messages that arrived since the cursor (with ten minutes of overlap), oldest first.
export function arrivedSince(msgs: MMsg[], since: number) {
  return msgs.filter((m) => m.id && whenOf(m) > since - 600_000).sort((a, b) => whenOf(a) - whenOf(b));
}
export const skipReason = (m: MMsg, own: string, known: boolean) => ((m.labelIds || []).some((l) => NOT_INBOUND.includes(l)) ? 'sent_or_spam' : (m.sender || '').toLowerCase() === own.toLowerCase() ? 'own_address' : !known ? 'unknown_sender' : null);
// Google's MCP hands over file names only. A document (PDF, spreadsheet, 3D file) is worth waiting for: the
// message is kept back until a person adds the files or the wait runs out. An image alone is usually a
// signature or a logo, and the name is all there is to go on, so it never holds a message back.
const DOCUMENT = /\.(pdf|xlsx?|xlsm|csv|glb|gltf|usdz|obj|fbx|zprj|zpac|bw|bwg)$/i;
export const worthWaiting = (names: string[]) => names.some((n) => DOCUMENT.test(n));
export const HOLD_HOURS = 4;

export const displayName = (m: MMsg) => m.addressDisplayNames?.find((a) => (a.emailAddress || '').toLowerCase() === (m.sender || '').toLowerCase())?.displayName || null;
