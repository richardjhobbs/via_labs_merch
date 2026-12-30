'use client';
// The assistant panel: the company's agent, available on every workspace screen.
// Conversation lives in sessionStorage per company (gone when the browser closes, like the session).
import { ChatText } from '@/components/chat-text';
import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { askAgent, decideFromAssistant, attachedStatus, sortAttached, type ChatTurn, type AskResult } from '@/app/app/[tenant]/assistant-actions';
import { draftProfileFromFile } from '@/app/app/[tenant]/network/network-actions';
import { readDocument } from '@/app/app/[tenant]/parties/actions';
import { startStyleFromTechPack, prepareUpload, readUploaded } from '@/app/app/[tenant]/styles/actions';
import type { ChatDraft } from '@/app/app/[tenant]/assistant-actions';
import { languageName } from '@/lib/countries';
import { encodeFill } from '@/lib/party-fill';

// note: shown, never sent to the agent as history. hold: a queued turn waiting for its file to be read.
// send: what goes to the agent in place of the shown text. id and href: a status line the upload keeps up to date.
type Turn = ChatTurn & { queued?: boolean; note?: boolean; hold?: boolean; typed?: boolean; send?: string; id?: string; href?: string; calls?: AskResult['calls']; drafts?: (ChatDraft & { decided?: 'approved' | 'rejected' })[]; error?: string };
type Labels = Record<string, string>;

const ATTACH_TYPES = '.pdf,.xlsx,.xls,.xlsm,.csv,.png,.jpg,.jpeg,.webp';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The paperclip works on both tracks (founder, 10 Dec 2026): a company or factory profile, proforma, invoice or PO
// goes to the customer and supplier form from either side; a tech pack, spec, BOM or brief opens a style, which
// lives on the Develop side, so on Produce it is not uploaded and the person is told where it goes.
export function Assistant({ slug, agentName, who, lang, live, attach = false, styleFiles = 'here', labels }: { slug: string; agentName: string; who?: string; lang: string; live: boolean; attach?: boolean; styleFiles?: 'here' | 'switch' | 'none'; labels: Labels }) {
  const path = usePathname(), router = useRouter();
  const key = `merch_chat_${slug}`;
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState('');
  const [pending, start] = useTransition();
  const logRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const [mac, setMac] = useState(false);
  useEffect(() => { setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)); }, []);
  // wide screens give the open panel its own strip (globals.css, html[data-asst])
  useEffect(() => { document.documentElement.dataset.asst = open ? 'open' : ''; return () => { delete document.documentElement.dataset.asst; }; }, [open]);
  // the box grows with what is typed (or dictated), up to a cap, then scrolls
  useEffect(() => { const el = boxRef.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 240)}px`; el.style.overflowY = el.scrollHeight > 240 ? 'auto' : 'hidden'; }, [q, open]);

  // Dictation, two ways. Fast path: the browser's own speech recognition (Chrome, Edge, Safari), with live text.
  // Everywhere else, or the moment that service fails (Shift, Brave, Arc, Opera and others ship the API without
  // Google's servers), the browser records and /api/transcribe writes it down. Never tell a person to change browser.
  type Rec = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; abort: () => void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
  const [canSpeak, setCanSpeak] = useState(false);
  const [canRecord, setCanRecord] = useState(false);
  const [touch, setTouch] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState('');
  const recRef = useRef<Rec | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const discardRef = useRef(false);
  const fallbackRef = useRef(false);
  const capRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const SPEECH_BROKEN = 'merch_speech_broken';
  const speechBroken = () => { try { return localStorage.getItem(SPEECH_BROKEN) === '1'; } catch { return false; } };
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown; MediaRecorder?: unknown };
    setCanSpeak(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
    setCanRecord(!!(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function" && w.MediaRecorder));
    setTouch(window.matchMedia('(hover: none)').matches);
  }, []);
  const SPEECH_LANG: Record<string, string> = { en: 'en-GB', de: 'de-DE', bn: 'bn-BD', zh: 'zh-CN', vi: 'vi-VN', es: 'es-ES', ja: 'ja-JP' };
  function stopDictation() { recRef.current?.stop(); if (mediaRef.current?.state === 'recording') mediaRef.current.stop(); }
  // on send: drop the recogniser or recording without letting its last result refill the box after it was cleared
  function endDictationForSend() {
    const r = recRef.current; if (r) { r.onresult = null; r.onerror = null; fallbackRef.current = false; r.abort(); }
    const m = mediaRef.current; if (m?.state === 'recording') { discardRef.current = true; m.stop(); }
  }
  function toggleDictation() {
    if (listening) return stopDictation();
    if (transcribing) return;
    if (canSpeak && !speechBroken()) return startSpeech();
    if (canRecord) return void startRecording();
    setMicError(labels.micKeyboard); boxRef.current?.focus();
  }
  function startSpeech() {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = SPEECH_LANG[lang] || lang; rec.continuous = true; rec.interimResults = true;
    const before = q.trim() ? q.replace(/\s+$/, '') + ' ' : '';
    let finals = '';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) finals += r[0].transcript; else interim += r[0].transcript; }
      setQ(before + (finals + interim).replace(/\s+/g, ' ').trimStart());
    };
    rec.onerror = (e) => {
      // the browser has the API but no working speech service: remember that, and record instead, silently
      if ((e.error === 'network' || e.error === 'service-not-allowed' || e.error === 'language-not-supported') && canRecord) {
        try { localStorage.setItem(SPEECH_BROKEN, '1'); } catch {}
        fallbackRef.current = true; setMicError(''); return;
      }
      const msg = e.error === 'not-allowed' ? labels.micDenied : e.error === 'audio-capture' ? labels.micDevice : e.error === 'no-speech' ? labels.micSilence : e.error === 'aborted' ? '' : labels.micService;
      setMicError(msg);
    };
    rec.onend = () => {
      setListening(false); recRef.current = null;
      if (fallbackRef.current) { fallbackRef.current = false; void startRecording(); }
    };
    setMicError(''); recRef.current = rec; rec.start(); setListening(true);
  }
  async function startRecording() {
    setMicError('');
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { setMicError((e as DOMException)?.name === 'NotAllowedError' ? labels.micDenied : labels.micDevice); return; }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported?.(t));
    const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop()); clearTimeout(capRef.current);
      setListening(false); mediaRef.current = null;
      if (discardRef.current) { discardRef.current = false; return; }
      const blob = new Blob(chunks, { type: mr.mimeType || type || 'audio/webm' });
      if (blob.size < 1200) { setMicError(labels.micSilence); return; }
      setTranscribing(true);
      try {
        const fd = new FormData(); fd.append('slug', slug); fd.append('lang', lang); fd.append('audio', blob, 'voice');
        const r = await fetch('/api/transcribe', { method: 'POST', body: fd });
        const j = r.ok ? await r.json().catch(() => null) as { text?: string } | null : null;
        const text = (j?.text || '').trim();
        if (text) setQ((prev) => (prev.trim() ? prev.replace(/\s+$/, '') + ' ' : '') + text);
        else setMicError(j ? labels.micSilence : labels.micFailed);
      } catch { setMicError(labels.micFailed); }
      finally { setTranscribing(false); boxRef.current?.focus(); }
    };
    mediaRef.current = mr; mr.start(); setListening(true);
    capRef.current = setTimeout(() => { if (mr.state === 'recording') mr.stop(); }, 120_000); // two minutes a take
  }
  useEffect(() => () => { recRef.current?.stop(); const m = mediaRef.current; if (m?.state === 'recording') { discardRef.current = true; m.stop(); } }, []);

  // On a phone the panel fills the screen. The on-screen keyboard shrinks only the visual viewport
  // (iOS never resizes the page for it), so fit the panel to what is visible and keep the box above the keys.
  useEffect(() => {
    const vv = window.visualViewport, el = panelRef.current;
    if (!open || !vv || !el) return;
    const fit = () => { el.style.setProperty('--asst-h', `${vv.height}px`); el.style.setProperty('--asst-top', `${vv.offsetTop}px`); logRef.current?.scrollTo({ top: 1e6 }); };
    fit(); vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, [open]);

  useEffect(() => { try { const s = sessionStorage.getItem(key); // a file that was still being read when the page was reloaded is no longer watched: leave its lines as notes
    if (s) setTurns((JSON.parse(s) as Turn[]).map((m) => (m.hold ? { ...m, hold: false, queued: false, note: true } : m))); setOpen(sessionStorage.getItem(key + '_open') === '1'); } catch {} }, [key]);
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(turns.slice(-30))); } catch {} ; logRef.current?.scrollTo({ top: 1e6 }); }, [turns, key]);
  useEffect(() => { try { sessionStorage.setItem(key + '_open', open ? '1' : '0'); } catch {} }, [open, key]);

  const base = `/app/${slug}`;
  const screen = path === base ? 'day' : path.startsWith(`${base}/orders/`) ? 'order' : path.startsWith(`${base}/orders`) ? 'orders' : path.startsWith(`${base}/parties`) ? 'parties' : path.startsWith(`${base}/esg`) ? 'esg' : path.startsWith(`${base}/queue`) ? 'queue' : path.startsWith(`${base}/ledger`) ? 'ledger' : 'other';
  const po = screen === 'order' ? decodeURIComponent(path.split('/').pop() || '') : '';

  // Typing stays open while the agent works: a message sent meanwhile is shown at once,
  // marked queued, and goes to the agent (joined with any others) when the current reply lands.
  // a reply still on its way when a file went to the review form is out of date ("attach the file"), so it is dropped
  const runSeq = useRef(0), dropTo = useRef(0);
  const run = (text: string, history: ChatTurn[]) => {
    const n = ++runSeq.current;
    start(async () => {
      const r = await askAgent(slug, history, text, lang, screen === 'order' ? `PO ${po}` : screen);
      // a known model failure shows the translated sentence, never the raw API error
      if (n <= dropTo.current) return;
      const err = r.errorKind ? labels[{ key: 'aiKey', busy: 'aiBusy', down: 'aiDown' }[r.errorKind]] : r.error;
      setTurns((t) => [...t, { role: 'assistant', text: r.text || (err ? (r.errorKind ? err : `(${err})`) : ''), calls: r.calls, drafts: r.drafts, error: err }]);
      if (r.nav) {
        const to = r.nav.screen === 'day' ? base : r.nav.screen === 'order' && r.nav.id ? `${base}/orders/${encodeURIComponent(r.nav.id)}` : r.nav.screen === 'style' && r.nav.id ? `${base}/styles/${encodeURIComponent(r.nav.id)}` : r.nav.screen === 'parties' && r.nav.fill ? `${base}/parties?fill=${encodeFill(r.nav.fill)}#add` : `${base}/${r.nav.screen}`;
        if (to !== path || r.nav.fill) router.push(to);
      }
      if (r.drafts.length) router.refresh();
    });
  };
  const ask = (question: string) => {
    const text = question.trim(); if (!text || !live) return;
    setQ('');
    // typed while a file is still being read: it waits for the file, so the agent never answers "I see no attachment"
    if (turns.some((m) => m.hold && !m.typed)) { setTurns((t) => [...t, { role: 'user', text, queued: true, hold: true, typed: true }]); return; }
    if (pending) { setTurns((t) => [...t, { role: 'user', text, queued: true }]); return; }
    const history = turns.filter((m) => !m.note && !m.queued).map(({ role, text }) => ({ role, text }));
    setTurns((t) => [...t, { role: 'user', text }]);
    run(text, history);
  };
  useEffect(() => {
    if (turns.some((m) => m.hold && m.typed) && !turns.some((m) => m.hold && !m.typed)) setTurns((t) => t.map((m) => (m.hold && m.typed ? { ...m, hold: false, typed: false } : m)));
  }, [turns]);
  useEffect(() => {
    if (pending || !turns.some((m) => m.queued && !m.hold)) return;
    const waiting = turns.filter((m) => m.queued && !m.hold).map((m) => m.send || m.text);
    const history = turns.filter((m) => !m.queued && !m.note).map(({ role, text }) => ({ role, text }));
    setTurns((t) => t.map((m) => (m.queued && !m.hold ? { ...m, queued: false } : m)));
    run(waiting.join('\n\n'), history);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, turns]);
  // A tech pack, spec or BOM handed to the agent: the same upload as the Styles page (signed link, record, reading
  // after the response, assessment in its own request). When both are done the agent is asked what was read and
  // what is open; confirming the reading, and answering or sending the questions, stay with a person on the record page.
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const patch = (id: string, p: Partial<Turn>) => setTurns((t) => t.map((m) => (m.id === id ? { ...m, ...p } : m)));
  async function attachOne(f: File, hint = '', shown = false) {
    const id = `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, uid = `${id}u`;
    const say = (k: string) => labels[k].replace('{file}', f.name);
    // the person's line waits (held) until the file is read; the status line under it follows the upload
    setTurns((t) => [...t, { role: 'user', text: hint && !shown ? `${say('attached')}\n${hint}` : say('attached'), id: uid, queued: true, hold: true }, { role: 'assistant', text: say('attachUploading'), id, note: true }]);
    const stop = (text: string, error = true, href?: string) => { patch(id, { text, error: error ? text : undefined, href }); patch(uid, { queued: false, hold: false, note: true }); };
    try {
      // think before filing: a company profile, proforma, invoice or PO is not a style. It is read into the
      // customer and supplier review form, where a person checks it and saves; no style is opened for it.
      if (f.size <= 4_000_000) {
        const fd = new FormData(); fd.set('tenant', slug); fd.set('file', f); if (hint) fd.set('hint', hint);
        const sorted = await sortAttached(fd).catch(() => null);
        // our own company profile or brochure: the agent drafts the VIA network profile from it, and a person checks and publishes
        if (sorted?.is === 'own') {
          patch(id, { text: say('attachOwn') });
          const r = await draftProfileFromFile(fd).catch(() => null);
          if (!r?.ok) return stop(say('attachOwnFailed'));
          dropTo.current = runSeq.current;
          stop(say('attachOwnDone'), false, `${base}/network`);
          router.push(`${base}/network?msg=drafted`);
          return;
        }
        if (sorted?.is === 'company') {
          patch(id, { text: say('attachCompany') });
          const read = await readDocument({}, fd);
          if (!read.draft) return stop(read.error || say('attachFailed'));
          try { sessionStorage.setItem(`merch_doc_draft_${slug}`, JSON.stringify(read.draft)); } catch { /* the form can still take the file again */ }
          const who = read.draft.doc.buyer.name || read.draft.doc.seller.name || f.name;
          dropTo.current = runSeq.current;
          stop(say('attachCompanyRead').replace('{name}', who), false);
          router.push(`${base}/parties/document?from=agent`);
          return;
        }
      }
      if (styleFiles !== 'here') return stop(say(styleFiles === 'switch' ? 'attachDevOnly' : 'attachNoDev'), false);
      // on a style's page the file goes to that style, as the Add card there does (founder, 10 Dec 2026); elsewhere
      // it opens a placeholder style that joins one on file only when its reading's code clearly matches
      const here = path.match(new RegExp(`^/app/${slug}/styles/([0-9a-f-]{36})(/|$)`))?.[1] || null;
      const link = here ? await prepareUpload(slug, here, f.name, f.size) : await startStyleFromTechPack(slug, f.name, f.size, true);
      if (!link.ok) return stop(link.error);
      const put = await fetch(link.url, { method: 'PUT', headers: { 'content-type': f.type || 'application/octet-stream', 'x-upsert': 'true' }, body: f });
      if (!put.ok) return stop(`${say('attachFailed')} (${put.status})`);
      const r = await readUploaded(slug, link.styleId, link.path, f.name, f.type, 'auto');
      if (!r.ok) return stop(r.error);
      const page = (styleId: string | null) => `${base}/styles/${styleId || link.styleId}/records/${r.recordId}`;
      patch(id, { text: say('attachReading'), href: page(null) });
      router.refresh();
      // about four minutes for the reading; once read, the assessment gets ninety seconds before the agent goes ahead
      let readAt = 0;
      for (let i = 0; i < 60; i++) {
        await sleep(4000);
        const st = await attachedStatus(slug, r.recordId).catch(() => null);
        if (!st) continue;
        if (st.state === 'gone') return stop(say('attachFailed'));
        if (st.state === 'failed') return stop(say('attachFailed'), true, page(st.styleId));
        if (st.state === 'stored') return stop(say('attachStored'), false, page(st.styleId));
        if ((st.state === 'checking' || st.state === 'developing') && !readAt) { readAt = Date.now(); patch(id, { text: say(st.state === 'developing' ? 'attachDeveloping' : 'attachChecking'), href: page(st.styleId) }); }
        // the assessment gets ninety seconds, a proposed tech pack three and a half minutes, then the agent goes ahead
        if (st.state === 'ready' || (st.state === 'checking' && Date.now() - readAt > 90_000) || (st.state === 'developing' && Date.now() - readAt > 210_000)) {
          const proposed = !!st.proposalId;
          patch(id, { text: say(proposed ? 'attachProposed' : 'attachReady'), href: proposed ? `${base}/styles/${st.styleId}/records/${st.proposalId}` : page(st.styleId) });
          const kind = (st.kind || 'tech pack').replace('_', ' ');
          const lead = `I have just handed you the file "${f.name}"${here ? ' on the page of this style, so it was added to it' : ''}. It was read and filed on style ${st.code || ''} (style id ${st.styleId}) as a ${kind}, and it is not confirmed yet. Call get_style with that style id and read awaiting_check and open_questions.`;
          const match = st.possible?.length ? ` The style code did not match a style on file clearly, so a new style was opened, but it may belong to: ${st.possible.join('; ')}. Tell me that first, say what agrees and what differs, and ask me which style it is.` : '';
          const draft = ` Then queue ONE draft to the style's customer with queue_draft (stream "Tech packs and specs", the style code, the customer's language); it goes to the approval queue and is not sent, and say so. Order the draft by importance: the blockers first under the heading line NEEDED BEFORE WE CAN START THE SAMPLE (translated), then the other points under HOW WE WILL PROCEED UNLESS YOU ADVISE OTHERWISE, numbered on. awaiting_check is a machine reading no person has confirmed yet: say so in the draft's impact line. The open_questions come from a checker that had the document itself, so keep their values, their position and their references to earlier styles (check each against customer_precedent in get_style and keep it when the value is there). Tell me in chat, in one line, only about a value no open question covers that looks impossible; never put a doubt about our reading in the draft. Severity blocker goes under the first heading, with any point whose line asks the customer to choose or send something. Quote a draft's Q number only from the ref queue_draft returned for that same style. State nothing you have not read in get_style: name an earlier style for a value only if that style's tech pack holds it, and where something is unclear say so instead of guessing. Draft whenever the style and the customer are more likely right than not, and name any reference you were unsure of in the draft's impact line; if the customer is not on file or cannot be told, say that and draft nothing.`;
          const body = proposed
            ? ` The file is a brief, not a tech pack, so a proposed tech pack was developed from it: awaiting_check is that proposal (proposed_from_brief), with our suggested fabric, BOM, measurements and make, and open_questions are the proposals and the few things only the customer can supply. Read what the customer sent and what we propose.${match}${draft} The draft thanks them for the brief, says we have developed it into a proposed tech pack so they and the factory have one reference, gives the proposal in a few lines (product, fabric, sizes and key measurements, trims), then the numbered points: what we need from them asked plainly with what waits on it, and for the rest what we filled in and why, each ending by inviting a correction, never "please confirm" (keep the proposed values exactly). I still have to check the proposal on its page. In this chat reply in two or three short lines only: which document and style it is, the count of points raised (or that it is clear), and that the draft is waiting to be checked in the approval queue or approved here. Do NOT repeat the proposals, the questions or the draft's text in chat: the draft card under your reply shows them.`
            : ` Read the document and what is missing, unclear or contradictory. Say plainly in one line if the style was already on file and this is a new version.${match}${draft} If there are open questions, the draft opens with a line that we have reviewed the tech pack, how many answers we need before we can start (or, with none needed, that nothing stops us starting) and that the rest is how we will proceed unless they advise otherwise, then the numbered points as open_questions gives them (keep the values exactly): a needed point asks plainly and says what waits on it, every other point states what we will do with its reason and invites a correction, never "please confirm"; no notes, and nothing the document already states. If there are no open questions at all, the draft is a short acknowledgement: we have received the ${kind} (name the document and its version), been through it, found it complete and clear, and are moving it to the next stage (materials and the first sample); promise no date. I still have to check and confirm the reading on its page. In this chat reply in two or three short lines only: which document and style it is, the count of points raised (or that it is clear), and that the draft is waiting to be checked in the approval queue or approved here. Do NOT repeat the proposals, the questions or the draft's text in chat: the draft card under your reply shows them.`;
          // what the person typed with the file is their direction for it: the agent follows it within its rules
          const said = hint ? ` With the file I wrote: "${hint}". Take that as my direction for this file. Where it asks for something else than the above, do what I asked as far as your tools and rules allow, and say plainly what stays with a person.` : '';
          patch(uid, { hold: false, send: lead + body + said });
          router.refresh();
          return;
        }
      }
      stop(say('attachSlow'), false, page(null));
    } catch (e) { stop(e instanceof Error && e.message ? `${say('attachFailed')} (${e.message.slice(0, 120)})` : say('attachFailed')); }
  }
  // A chosen or dropped file waits beside the box (founder, 10 Dec 2026): nothing is uploaded until the person
  // presses Send, so they can say what to do with it first. What they typed goes with the file as their direction.
  const [staged, setStaged] = useState<File[]>([]);
  const attachFiles = (list: FileList | null | undefined) => {
    if (!attach || !live || !list?.length) return;
    const add = Array.from(list);
    setStaged((cur) => [...cur, ...add.filter((f) => !cur.some((c) => c.name === f.name && c.size === f.size))].slice(0, 4));
    if (fileRef.current) fileRef.current.value = '';
    boxRef.current?.focus();
  };
  const sendStaged = (text: string) => {
    const files = staged, hint = text.trim().slice(0, 600);
    setStaged([]); setQ('');
    files.forEach((f) => void attachOne(f, hint));
  };

  // the pressed button shows a spinner until the decision is stored
  const [deciding, setDeciding] = useState<string | null>(null);
  const decide = (draftId: string, status: 'approved' | 'rejected', ti: number) => { setDeciding(`${draftId}:${status}`); start(async () => {
    const r = await decideFromAssistant(slug, draftId, status);
    if (r.ok) setTurns((t) => t.map((m, i) => i !== ti ? m : { ...m, drafts: m.drafts?.map((d) => d.id === draftId ? { ...d, decided: status } : d) }));
    router.refresh();
    setDeciding(null);
  }); };

  if (!open) return <button className="asst-fab" onClick={() => setOpen(true)} aria-label={labels.open.replace('{name}', agentName)}><span className="pill" style={{ background: 'var(--on-accent)', color: 'var(--accent)', border: 0 }}>{agentName.slice(0, 1)}</span>{labels.open.replace('{name}', agentName)}</button>;

  return (
    <div className="asst" ref={panelRef} role="dialog" aria-label={agentName} style={dragging ? { outline: '2px dashed var(--accent)', outlineOffset: -4 } : undefined}
      onDragOver={attach && live ? (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } } : undefined}
      onDragLeave={attach && live ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); } : undefined}
      onDrop={attach && live ? (e) => { e.preventDefault(); setDragging(false); attachFiles(e.dataTransfer.files); } : undefined}>
      <div className="hd">
        <span className="pill agent">{agentName.slice(0, 1)}</span>
        <div className="min-w-0"><div className="flex items-baseline gap-2"><b style={{ fontSize: 14 }}>{agentName}</b><span className="muted small">· {labels.title}</span></div>
          {who && <div className="muted" style={{ fontSize: 11, lineHeight: 1.3 }}>{who}</div>}</div>
        {!!turns.length && <button className="btn sm ml-auto" onClick={() => setTurns([])}>{labels.clear}</button>}
        <button className={`btn sm ${turns.length ? '' : 'ml-auto'}`} onClick={() => setOpen(false)} aria-label={labels.close}>×</button>
      </div>
      <div className="log" ref={logRef}>
        {!live && <div className="notice warn">{labels.noKey}</div>}
        {turns.map((m, i) => (
          <div key={i} style={{ display: 'grid', gap: 6 }}>
            <div className={`msg ${m.role === 'user' ? 'me' : 'ai'}`} style={m.error ? { color: 'var(--crit)' } : m.queued ? { opacity: 0.6 } : undefined}>{m.role === 'user' || m.error ? m.text : <ChatText text={m.text} />}{m.href && <> <a className="btn sm" href={m.href} onClick={(e) => { e.preventDefault(); router.push(m.href!); }} style={{ textDecoration: 'underline' }}>{labels.attachOpen}</a></>}</div>
            {m.queued && !m.hold && <div className="small muted" style={{ justifySelf: 'end', fontSize: 11 }}>{labels.queued.replace('{name}', agentName)}</div>}
            {m.drafts?.map((d) => (
              <div key={d.id} className="card">
                <div className="flex items-center gap-2 flex-wrap"><span className="mono small muted">Q-{d.seq}</span><span className="pill">{d.stream}</span><span className="pill agent">{d.gate_level >= 2 ? labels.gate2 : labels.gate1}</span>{d.po && <span className="pill">PO {d.po}</span>}</div>
                <div className="mt-1 font-medium">{d.title}</div>
                <div className="small muted mt-1" style={{ overflowWrap: 'anywhere' }}><b>{labels.previewTo}</b> {d.party || labels.previewNoParty}{d.to ? ` · ${d.to}` : ''}{d.lang && d.lang !== 'en' ? ` · ${languageName(d.lang, lang)}` : ''}</div>
                {!!d.cc?.length && <div className="small muted" style={{ overflowWrap: 'anywhere' }}><b>{labels.previewCc}</b> {d.cc.join('; ')}</div>}
                {!!d.files?.length && <div className="small muted" style={{ overflowWrap: 'anywhere' }}><b>{labels.previewFiles.replace('{n}', String(d.files.length))}</b> {d.files.join(', ')}</div>}
                {d.body && (() => {
                  // English first (founder, 15 Dec 2026); the text that goes out is one press away
                  const en = !!(d.body_en && d.lang && d.lang !== 'en');
                  const pre = (x: string) => <pre className="small mt-1 p-2" style={{ whiteSpace: 'pre-wrap', background: 'var(--paper)', borderRadius: 8, fontFamily: 'inherit', maxHeight: '12em', overflow: 'auto' }}>{x}</pre>;
                  return <>{pre(en ? d.body_en! : d.body)}{en && <details className="mt-1"><summary className="btn sm" style={{ listStyle: 'none', display: 'inline-flex' }}>{labels.asSent.replace('{language}', languageName(d.lang!, lang))}</summary>{pre(d.body)}</details>}</>;
                })()}
                {d.decided ? <div className={`notice mt-2 ${d.decided === 'approved' ? 'ok' : 'crit'}`} style={{ padding: '6px 10px' }}>{d.decided === 'approved' ? labels.approved : labels.rejected}</div> : (
                  <div className="flex gap-2 mt-2 flex-wrap">
                    <button className="btn primary sm" disabled={pending || !!deciding} aria-busy={deciding === `${d.id}:approved`} onClick={() => decide(d.id, 'approved', i)}>{deciding === `${d.id}:approved` && <span className="spinner btn-spin" role="status" aria-label={labels.working} />}{labels.approve}</button>
                    <button className="btn sm" onClick={() => router.push(`${base}/queue#q-${d.seq}`)}>{labels.hold}</button>
                    <button className="btn sm" disabled={pending || !!deciding} aria-busy={deciding === `${d.id}:rejected`} onClick={() => decide(d.id, 'rejected', i)}>{deciding === `${d.id}:rejected` && <span className="spinner btn-spin" role="status" aria-label={labels.working} />}{labels.reject}</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
        {pending && <div className="msg ai muted">{labels.working}</div>}
      </div>
      {micError && <div className="small px-3" style={{ color: 'var(--crit)' }}>{micError}</div>}
      {staged.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {staged.map((f, i) => (
            <span key={`${f.name}${f.size}`} className="pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
              <button type="button" className="btn sm" style={{ padding: '0 6px', minHeight: 0, lineHeight: '18px' }} aria-label={labels.attachRemove.replace('{file}', f.name)} title={labels.attachRemove.replace('{file}', f.name)} onClick={() => setStaged((cur) => cur.filter((_, n) => n !== i))}>×</button>
            </span>
          ))}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (staged.length) { endDictationForSend(); sendStaged(q); return; } if (!q.trim()) return; endDictationForSend(); ask(q); }}>
        {/* Enter adds a line; Ctrl+Enter (Cmd+Enter on a Mac) or Send sends */}
        <textarea ref={boxRef} rows={1} className="input flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder={transcribing ? labels.transcribing : listening ? labels.listening : labels.placeholder} disabled={!live} autoFocus aria-describedby="asst-hint"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        {attach && live && (
          <>
            <input ref={fileRef} type="file" hidden multiple accept={ATTACH_TYPES} onChange={(e) => attachFiles(e.target.files)} />
            <button type="button" className="btn" onClick={() => fileRef.current?.click()} aria-label={labels.attach} title={labels.attach}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" /></svg>
            </button>
          </>
        )}
        {(canSpeak || canRecord || touch) && live && (
          <button type="button" className="btn" onClick={toggleDictation} disabled={transcribing} aria-busy={transcribing} aria-pressed={listening} aria-label={listening ? labels.micStop : labels.mic} title={listening ? labels.micStop : labels.mic} style={listening ? { borderColor: 'var(--crit)', color: 'var(--crit)' } : undefined}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{listening ? <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" /> : <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>}</svg>
          </button>
        )}
        <button className="btn primary" disabled={!live || (!q.trim() && !staged.length)}>{labels.send}</button>
      </form>
      {live && <div id="asst-hint" className="muted asst-hint">{labels.sendHint.replace('{keys}', mac ? '⌘ + Enter' : 'Ctrl + Enter')}</div>}
    </div>
  );
}
