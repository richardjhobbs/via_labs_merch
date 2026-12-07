'use client';
// Landing "Multi-agent" section: three tabs over one diagram. The diagram always shows all three levels
// (top view, desk agent, an agent on every order); the chosen tab lights its level and shows its text.
import { useState } from 'react';
import { useTranslations } from 'next-intl';

// Tab order follows the sales deck: the agent on every order, the merchandiser's desk agent, the manager's top view.
const TABS = [['l2', 'sub'], ['l1', 'personal'], ['l3', 'top']] as const;
const ORDERS: [string, string[]][] = [['PO 4471', ['gmail.svg', 'whatsapp.svg']], ['PO 4480', ['outlook.png', 'sap.svg']], ['PO 4502', ['wechat.svg', 'googlesheets.svg']]];

export function LandingAgents() {
  const t = useTranslations();
  const [on, setOn] = useState(0);
  const lvl = (i: number) => 'lp-lvl' + (on === i ? ' on' : '');
  return (
    <div>
      <div className="lp-tabs" role="tablist">
        {TABS.map(([l], i) => (
          <button key={l} type="button" role="tab" id={`lp-tab-${i}`} aria-selected={on === i} aria-controls="lp-agents-panel" className={on === i ? 'on' : ''} onClick={() => setOn(i)}>
            <span className="mono">0{i + 1}</span>{t(`landing.agents.${l}`)}
          </button>
        ))}
      </div>
      <div id="lp-agents-panel" role="tabpanel" aria-labelledby={`lp-tab-${on}`} className="lp-agents">
        <p className="lp-agents-text">{t(`landing.agents.${TABS[on][1]}`)}</p>
        <div className="lp-diagram" aria-hidden="true">
          <div className={lvl(2)}>
            <span className="lp-lvl-l">{t('landing.agents.l3')}</span>
            <span className="lp-people"><i className="p">P</i><i>A</i><i>M</i><i>T</i></span>
          </div>
          <span className="lp-wire" />
          <div className={lvl(1)}>
            <span className="lp-people"><i className="p">P</i></span>
            <span><b>Priya</b><span className="lp-lvl-l">{t('landing.agents.l1')}</span></span>
          </div>
          <span className="lp-wire fork" />
          <div className={lvl(0) + ' lp-orders'}>
            {ORDERS.map(([po, logos]) => (
              <span key={po} className="lp-order">
                <b className="mono">{po}</b>
                <span className="lp-logos">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {logos.map((l) => <img key={l} src={`/brands/${l}`} alt="" width={14} height={14} />)}
                </span>
              </span>
            ))}
            <span className="lp-lvl-l">{t('landing.agents.l2')}</span>
          </div>
          <span className="lp-demo">{t('common.demoData')}</span>
        </div>
      </div>
    </div>
  );
}
