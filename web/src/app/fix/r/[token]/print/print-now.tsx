'use client';
import { useEffect } from 'react';
export function PrintNow({ label }: { label: string }) {
  useEffect(() => { const id = setTimeout(() => window.print(), 600); return () => clearTimeout(id); }, []);
  return <button className="btn sm print:hidden" style={{ float: 'right' }} onClick={() => window.print()}>{label}</button>;
}
