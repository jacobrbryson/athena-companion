import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ApiError } from '../api/client';
import { localDay } from '../api/healthPlan';
import { labsApi, type LabHistory, type LabProblem, type LabReport } from '../api/healthRecords';
import { Icon, Modal, shortDate } from './HealthPage';
import { downscale } from './photoStore';
import { editRow, isOpen, mergePage, newRow, samePage, sheetOrder, type SheetRow } from './healthRecordMath';

/**
 * The check sheet: what Athena read from a lab report's photos, beside the
 * photos, to correct before anything is saved. Typing results in and editing a
 * saved report use the same sheet. The photos and the draft live only here;
 * closing it forgets them.
 */

const MAX_PAGES = 6;
interface Page { id: number; url: string; state: 'reading' | 'done' | 'failed'; message: string }

export function LabSheet({ history, report, onClose, onSaved }: {
  history: LabHistory; /** To edit; null adds one. */ report: LabReport | null;
  onClose: () => void; onSaved: (count: number) => void;
}) {
  const [rows, setRows] = useState<SheetRow[]>(() => report
    ? report.results.map(r => newRow({ marker: r.marker, name: r.printed_name, value: r.printed_value, unit: r.printed_unit ?? '', range: r.printed_range ?? '', flag: r.flag ?? '' }))
    : []);
  const [head, setHead] = useState({
    collected_on: report?.collected_on ?? '', lab_name: report?.lab_name ?? '', notes: report?.notes ?? '',
    fasting: report?.fasting == null ? '' : report.fasting ? 'yes' : 'no', hours: report?.fasting_hours == null ? '' : String(report.fasting_hours),
  });
  const [pages, setPages] = useState<Page[]>([]);
  const [stranger, setStranger] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  // What later pages are compared with, read between awaits.
  const known = useRef<{ collected_on: string; accession: string | null }>({ collected_on: '', accession: null });
  const closed = useRef(false);
  useEffect(() => { closed.current = false; return () => { closed.current = true; urls.current.forEach(URL.revokeObjectURL); }; }, []);

  const reading = pages.some(p => p.state === 'reading');
  const kept = rows.filter(r => r.keep);
  const open = kept.filter(isOpen).length;
  const change = (id: number, fn: (r: SheetRow) => SheetRow) => setRows(rs => rs.map(r => (r.id === id ? fn(r) : r)));

  async function pick(list: FileList | null) {
    const files = [...(list ?? [])].slice(0, MAX_PAGES - pages.length);
    setError('');
    for (const file of files) {
      const id = Date.now() + Math.random();
      const mark = (state: Page['state'], message = '') => setPages(ps => ps.map(p => (p.id === id ? { ...p, state, message } : p)));
      try {
        const { blob, base64 } = await downscale(file, 2200, 0.88);
        if (closed.current) return;
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        setPages(ps => [...ps, { id, url, state: 'reading', message: '' }]);
        const page = await labsApi.scan(base64);
        if (closed.current) return;
        if (!samePage(known.current, page)) {
          mark('failed', `This page is from ${shortDate(page.collected_on!)}, so it’s a different report. Add it on its own after this one.`);
          continue;
        }
        known.current = { collected_on: known.current.collected_on || page.collected_on || '', accession: known.current.accession || page.accession };
        const fasting = page.fasting_hours != null ? page.fasting_hours >= 8 : page.fasting;
        setHead(h => ({
          ...h, collected_on: h.collected_on || page.collected_on || '', lab_name: h.lab_name || page.lab_name || '',
          fasting: h.fasting || (fasting == null ? '' : fasting ? 'yes' : 'no'), hours: h.hours || (page.fasting_hours == null ? '' : String(page.fasting_hours)),
        }));
        // Sorted as a page arrives, never while typing: a row mustn't move from under the cursor.
        setRows(rs => sheetOrder(mergePage(rs, page)));
        if (page.other_name) setStranger(page.other_name);
        mark('done');
      } catch (e) {
        if (closed.current) return;
        const message = (e as Error).message || 'I couldn’t read that photo.';
        setPages(ps => (ps.some(p => p.id === id) ? ps.map(p => (p.id === id ? { ...p, state: 'failed', message } : p)) : ps));
        setError(message);
      }
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const body = {
      collected_on: head.collected_on, lab_name: head.lab_name.trim() || null, notes: head.notes.trim() || null,
      fasting: head.fasting ? head.fasting === 'yes' : null, fasting_hours: head.hours.trim() ? Number(head.hours) : null, source: pages.length ? 'photo' : 'manual',
      results: kept.map(({ marker, name, value, unit, range, flag, confirmed }) => ({ marker, name, value, unit, range, flag, confirmed })),
    };
    try {
      if (report) await labsApi.update(report.uuid, body); else await labsApi.add(body);
      onSaved(kept.length);
    } catch (err) {
      // The server read every row again: put what it said on the rows it said it about.
      const said = ((err as ApiError).body as { rows?: { index: number; problems: LabProblem[] }[] } | undefined)?.rows;
      if (said) {
        const byId = new Map(said.map(s => [kept[s.index]?.id, s.problems]));
        setRows(rs => sheetOrder(rs.map(r => (byId.has(r.id) ? { ...r, confirmed: false, problems: byId.get(r.id)! } : r))));
      }
      setError((err as Error).message || 'Couldn’t save that.'); setBusy(false);
    }
  }
  const close = () => { if (!rows.some(r => r.name) || busy || window.confirm('Close without saving? What’s on this sheet will be forgotten.')) onClose(); };

  const started = rows.length > 0 || !!report;
  return <Modal eyebrow="LABS" title={report ? 'Edit report' : 'Add results'} onClose={close} wide>
    <div className={`lab-sheet${pages.length ? ' lab-with-photos' : ''}`}>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={e => { const picked = e.target.files; void pick(picked).finally(() => { if (input.current) input.current.value = ''; }); }} />
      {!started && !pages.length && <div className="lab-start">
        <p>Take photos of the report, or choose screenshots from your patient portal. You’ll check every number before anything is saved.</p>
        <button type="button" className="dashboard-chat-cta" onClick={() => input.current?.click()}>Take or choose photos <span>↗</span></button>
        <button type="button" className="hp-link" onClick={() => setRows([newRow()])}>Or type them in <Icon name="arrowRight" /></button>
        <small>Each photo is sent to the AI model Athena uses for pictures (Google’s, unless a home one is available), read once and not kept. Crop out your name and address first if you’d rather not send them.</small>
        {error && <p className="hp-error" role="alert">{error}</p>}
      </div>}

      {pages.length > 0 && <aside className="lab-photos">
        {pages.map((p, i) => <figure key={p.id}><a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={`Page ${i + 1} of the report`} /></a>
          <figcaption className={p.state === 'failed' ? 'hp-error' : ''}>{p.state === 'reading' ? `Reading page ${i + 1}…` : p.state === 'failed' ? p.message : `Page ${i + 1}`}</figcaption></figure>)}
        {pages.length < MAX_PAGES && <button type="button" className="hp-link" disabled={reading} onClick={() => input.current?.click()}><Icon name="plus" /> Add a page</button>}
      </aside>}

      {started && <form className="hp-form lab-form" onSubmit={save}>
        {stranger && <div className="hp-span lab-stranger" role="alert"><p>This report says <strong>{stranger}</strong>. Is it yours?</p>
          <button type="button" className="hp-link" onClick={() => setStranger('')}>Yes, it’s mine</button><button type="button" className="hp-link" onClick={onClose}>No, close it</button></div>}
        <label>Blood drawn on<input type="date" required value={head.collected_on} max={localDay()} onChange={e => setHead({ ...head, collected_on: e.target.value })} /></label>
        <label>Lab or clinic (optional)<input value={head.lab_name} maxLength={120} onChange={e => setHead({ ...head, lab_name: e.target.value })} /></label>
        <label>Fasting?<select value={head.fasting} onChange={e => setHead({ ...head, fasting: e.target.value, hours: '' })}><option value="">I don’t know</option><option value="yes">Yes</option><option value="no">No</option></select></label>
        {head.fasting === 'yes' && <label>For how many hours? (optional)<input inputMode="decimal" value={head.hours} onChange={e => { const hours = e.target.value; setHead({ ...head, hours }); }} /></label>}

        {pages.length > 0 && <p className="hp-span lab-how">Check each number against the photo. Untick anything you don’t want saved.</p>}
        <div className="hp-span lab-heads" aria-hidden="true"><span>Test</span><span>Result</span><span>Unit</span><span>Lab’s range</span></div>
        <ul className="hp-span lab-rows">{rows.map(r => <Row key={r.id} row={r} history={history} onChange={fn => change(r.id, fn)} onDrop={() => setRows(rs => rs.filter(x => x.id !== r.id))} />)}</ul>
        <button type="button" className="hp-link hp-span" onClick={() => setRows(rs => [...rs, newRow()])}><Icon name="plus" /> Add another test</button>
        <label className="hp-span">Note (optional)<input value={head.notes} maxLength={1000} onChange={e => setHead({ ...head, notes: e.target.value })} placeholder="What the doctor said" /></label>
        {error && <p className="hp-error hp-span" role="alert">{error}</p>}
        <div className="hp-span hp-form-actions">
          {open > 0 && <span className="lab-open">{open} still need{open === 1 ? 's' : ''} a look</span>}
          <button type="submit" className="dashboard-chat-cta" disabled={busy || reading || !!stranger || open > 0 || !kept.length}>{busy ? 'Saving…' : reading ? 'Reading…' : `Save ${kept.length} result${kept.length === 1 ? '' : 's'}`} <span>↗</span></button>
        </div>
      </form>}
    </div>
  </Modal>;
}

function Row({ row, history, onChange, onDrop }: { row: SheetRow; history: LabHistory; onChange: (fn: (r: SheetRow) => SheetRow) => void; onDrop: () => void }) {
  const marker = history.markers.find(m => m.id === row.marker);
  const edit = (change: Partial<SheetRow>) => onChange(r => editRow(r, change));
  // A row they added themselves picks its test from the list; one read from a page keeps the page's own name.
  const [picking] = useState(!row.name);
  const [other, setOther] = useState(false);
  const say = row.name || 'this result';
  const units = marker ? [...new Set([...marker.units, ...(row.unit && !marker.units.some(u => u.toLowerCase() === row.unit.toLowerCase()) ? [row.unit] : [])])] : [];
  const unit = units.find(u => u.toLowerCase() === row.unit.toLowerCase()) ?? row.unit;
  const open = isOpen(row);
  return <li className={!row.keep ? 'lab-out' : open ? 'lab-check' : ''}>
    {picking ? <span /> : <input type="checkbox" checked={row.keep} aria-label={`Keep ${say}`} onChange={e => { const keep = e.target.checked; onChange(r => ({ ...r, keep })); }} />}
    <div className="lab-fields">
      {picking && !other ? <select aria-label="Test" required={row.keep} value={row.marker ?? ''} onChange={e => {
        if (e.target.value === 'other') { setOther(true); edit({ marker: null, name: '', unit: '' }); return; }
        const m = history.markers.find(x => x.id === e.target.value)!;
        edit({ marker: m.id, name: m.name, unit: m.unit });
      }}>
        <option value="" disabled>Which test?</option>
        {history.groups.map(g => <optgroup key={g.id} label={g.name}>{history.markers.filter(m => m.group === g.id).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>)}
        <option value="other">Something else</option>
      </select> : <input aria-label="Test" required={row.keep} value={row.name} maxLength={120} placeholder="Test name" onChange={e => edit({ name: e.target.value, marker: null })} />}
      <input aria-label={`Value of ${say}`} className={row.flag === 'H' || row.flag === 'L' ? 'lab-flagged' : ''} required={row.keep} value={row.value} maxLength={30} placeholder="Result" onChange={e => edit({ value: e.target.value })} />
      {marker ? (marker.unit === '' ? <span className="lab-no-unit">ratio</span> : <select aria-label={`Unit of ${say}`} value={unit} onChange={e => edit({ unit: e.target.value })}>{!unit && <option value="">Unit?</option>}{units.map(u => <option key={u} value={u}>{u}</option>)}</select>)
        : <input aria-label={`Unit of ${say}`} value={row.unit} maxLength={30} placeholder="Unit" onChange={e => edit({ unit: e.target.value })} />}
      <input aria-label={`Lab’s range for ${say}`} value={row.range} maxLength={60} placeholder="Range" onChange={e => edit({ range: e.target.value })} />
    </div>
    {picking && <button type="button" className="sym-remove" aria-label={`Take ${say} off the sheet`} onClick={onDrop}><Icon name="trash" /></button>}
    {row.keep && row.problems.length > 0 && <div className="lab-why">
      {row.problems.map((p, i) => <p key={i}>{p.reason}</p>)}
      {!row.problems.some(p => p.must) && <label><input type="checkbox" checked={!!row.confirmed} onChange={e => { const confirmed = e.target.checked; onChange(r => ({ ...r, confirmed })); }} /> It’s right as shown</label>}
    </div>}
    {!row.keep && <p className="lab-why">{row.problems.find(p => p.field === 'duplicate')?.reason ?? (row.marker ? 'Left out.' : 'Not a test I follow. Tick it to keep it anyway.')}</p>}
  </li>;
}
