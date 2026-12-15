// What a person sees for a customer's or supplier's preferred channel, and for a message's channel: product names as
// written, never the stored code.
export const CHANNEL_LABEL: Record<string, string> = {
  email_gmail: 'Gmail', email_m365: 'Microsoft 365', email: 'Email', email_inbound: 'Email', forward: 'Email', gmail: 'Gmail', m365: 'Microsoft 365', outlook: 'Outlook',
  whatsapp: 'WhatsApp', wecom: 'WeCom', wechat: 'WeChat', zalo: 'Zalo', telegram: 'Telegram', via_agent: 'VIA', plm: 'PLM', portal: 'Portal', mcp: 'MCP',
};
export const channelLabel = (code: string | null | undefined) => (code ? CHANNEL_LABEL[code] || code.replace(/^email_/, '').replace(/_/g, ' ') : '');
