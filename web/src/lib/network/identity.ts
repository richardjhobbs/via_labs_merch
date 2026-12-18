// The company agent's ERC-8004 identity and wallet, read from its public agent card on the VIA network
// (via-app app/makers/[slug]/.well-known/agent-card.json). Public data only: nothing is stored here and no
// secret is sent. A card that cannot be read leaves the page as it was.

const NETWORK = (process.env.VIA_NETWORK_URL || 'https://app.getvia.xyz').replace(/\/$/, '');

export type AgentIdentity = {
  state: 'ready' | 'pending';
  agentId?: string;
  wallet?: string;
  verifyUrl?: string;
  walletUrl?: string;
  cardUrl: string;
  mcpUrl: string;
  pageUrl: string;
};

type Card = { extensions?: { name?: string; params?: { agentId?: unknown; agentWallet?: unknown; status?: unknown } }[] };

/** Pure: the identity from an agent card, checked so nothing but a number and an address is shown. */
export function identityFromCard(card: Card, slug: string, base = NETWORK): AgentIdentity {
  const pageUrl = `${base}/makers/${slug}`;
  const out: AgentIdentity = { state: 'pending', cardUrl: `${pageUrl}/.well-known/agent-card.json`, mcpUrl: `${base}/mcp`, pageUrl };
  const p = card.extensions?.find((e) => e.name === 'erc-8004')?.params;
  const id = typeof p?.agentId === 'string' && /^\d{1,20}$/.test(p.agentId) ? p.agentId : null;
  if (!id) return out;
  const wallet = typeof p?.agentWallet === 'string' && /^0x[0-9a-fA-F]{40}$/.test(p.agentWallet) ? p.agentWallet : undefined;
  return {
    ...out, state: 'ready', agentId: id, wallet,
    verifyUrl: `https://8004scan.io/agents/base/${id}`,
    walletUrl: wallet ? `https://basescan.org/address/${wallet}` : undefined,
  };
}

export async function loadIdentity(slug: string | null | undefined): Promise<AgentIdentity | null> {
  if (!slug || !/^[a-z0-9-]{3,60}$/.test(slug)) return null;
  try {
    const r = await fetch(`${NETWORK}/makers/${slug}/.well-known/agent-card.json`, { signal: AbortSignal.timeout(4000), next: { revalidate: 300 } });
    if (!r.ok) return null;
    return identityFromCard((await r.json()) as Card, slug);
  } catch {
    return null;
  }
}
