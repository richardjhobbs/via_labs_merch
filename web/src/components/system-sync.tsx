'use client';
// Where a company's own PLM or ERP plugs in: a tick box on the tech pack and PO uploads ("also create it there")
// and an "import from the client's system" button. Demonstration only (founder, 4 Dec 2026): no PLM or ERP
// connector writes or imports yet, so neither control sends, stores or logs anything; each says so when used.
// Wire them to a connector in lib/connectors when one exists, keeping these labels.
import { useState } from 'react';
import { useTranslations } from 'next-intl';

export function SyncToSystem({ kind }: { kind: 'style' | 'po' }) {
  const t = useTranslations('systemSync');
  const [on, setOn] = useState(false);
  return (
    <div className="small">
      <label className="flex items-center gap-2" style={{ cursor: 'pointer' }}>
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
        <span>{t(kind === 'style' ? 'syncStyle' : 'syncPo')}</span><span className="pill" style={{ fontSize: 10.5 }}>{t('demo')}</span>
      </label>
      {on && <p className="muted mt-1" style={{ marginLeft: 22 }}>{t('syncNote')}</p>}
    </div>
  );
}

export function ImportFromSystem({ kind }: { kind: 'styles' | 'orders' }) {
  const t = useTranslations('systemSync');
  const [open, setOpen] = useState(false);
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" className="btn sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>{t(kind === 'styles' ? 'importStyles' : 'importOrders')} <span className="pill" style={{ fontSize: 10.5 }}>{t('demo')}</span></button>
      {open && <span className="muted small" style={{ maxWidth: 320, textAlign: 'right' }}>{t('importNote')}</span>}
    </span>
  );
}
