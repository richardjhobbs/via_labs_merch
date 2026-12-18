// Per-company feature switches: tenants.settings.features, switched in the VIA console (company page,
// "Features" card). Use this for an enhancement that only some companies get: add an entry here, gate the
// code with hasFeature(), and announce it with audience "feature" so only companies that hold it see it as
// theirs. Paid add-ons (settings.addons) and tracks (settings.tracks) keep their own switches.
export type Feature = { key: string; name: string; description: string };

export const FEATURES: Feature[] = [
  { key: 'export_docs', name: 'Export documents', description: 'Invoice and packing list at the end of production, charged samples and other invoices: prepared by a merchandiser, cross-checked against the PO, approved by an owner, a manager or a named approver, in each customer\'s format (PDF, Excel, JSON) with an import file for Xero, Zoho Books or QuickBooks.' },
  { key: 'network_profile', name: 'VIA network profile', description: 'A public profile of the company on the VIA network (app.getvia.xyz/makers), written and published by an owner or manager, so brands and retailers and their agents can find it as a manufacturing or sourcing partner. Holds only what the company publishes: never orders, styles, customers or prices.' },
];

export type TenantSettings = { addons?: Record<string, boolean>; tracks?: Record<string, boolean>; features?: Record<string, boolean>; network_only?: boolean };

// A company that joined only the VIA network (lib/network/join.ts): it sees the network page and nothing else.
export const networkOnly = (settings: TenantSettings | null | undefined) => settings?.network_only === true;
export const hasFeature = (settings: TenantSettings | null | undefined, key: string) => !!settings?.features?.[key];
export const featureByKey = (key: string) => FEATURES.find((f) => f.key === key) || null;
