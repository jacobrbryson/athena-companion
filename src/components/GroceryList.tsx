import { useCallback, useEffect, useRef, useState } from 'react';
import { actionsApi } from '../api/companion';
import { provisionsApi, type Provisions } from '../api/provisions';
import { GroceryAddField } from './GroceryAddField';
import { Icon } from './HealthPage';
import './family.css';
import './provisions.css';

/**
 * The shared Google Keep grocery list: ticking off and adding items, as
 * Family → Provisions and the Nutrition page both show it.
 */

type Ready = Extract<Provisions, { status: 'ready' }>;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function useProvisions() {
  const [state, setState] = useState<{ data: Provisions | null; loading: boolean; error: string | null }>({ data: null, loading: true, error: null });
  const load = useCallback(() => {
    let alive = true;
    provisionsApi.get().then(data => { if (alive) setState({ data, loading: false, error: null }); })
      .catch(e => { if (alive) setState(s => ({ data: s.data, loading: false, error: (e as Error).message || 'Unavailable' })); });
    return () => { alive = false; };
  }, []);
  useEffect(() => load(), [load]);
  return { ...state, reload: load, patch: (fn: (d: Ready) => Ready) => setState(s => (s.data?.status === 'ready' ? { ...s, data: fn(s.data) } : s)) };
}

/** The list and its writes, over whatever provisions read the page already holds. */
export function useGroceryList(ready: Ready | null, patch: (fn: (d: Ready) => Ready) => void) {
  const outOf = ready ? ready.grocery.lists.flatMap(l => l.toBuy) : [];
  // Add item and the checkbox write straight to Keep (owner, 2026-11-20): the click is the
  // approval. An add shows at once and saves behind a per-row "Saving…" → 3 s "Saved" pill
  // (owner: "make it look like it adds right away"); a failure puts the row back.
  const [saving, setSaving] = useState<Record<string, 'saving' | 'saved'>>({});
  const [addNote, setAddNote] = useState<{ ok: boolean; text: string; undo?: string } | null>(null);
  // A tick strikes the row through in place over 1.5 s, like Home's Tasks card (owner,
  // 2026-11-21); it leaves once both the strike and Keep's save are done.
  const [striking, setStriking] = useState<Record<string, boolean>>({});
  const timers = useRef<Record<string, number>>({});
  useEffect(() => () => Object.values(timers.current).forEach(t => window.clearTimeout(t)), []);
  const lc = (s: string) => s.toLowerCase().trim();
  const mark = (item: string, state: 'saving' | 'saved' | null) => {
    const k = lc(item);
    window.clearTimeout(timers.current[k]);
    setSaving(m => { const n = { ...m }; if (state) n[k] = state; else delete n[k]; return n; });
    if (state === 'saved') timers.current[k] = window.setTimeout(() => mark(item, null), 3000);
  };
  const setToBuy = (fn: (toBuy: string[]) => string[]) =>
    patch(d => ({ ...d, grocery: { ...d.grocery, lists: d.grocery.lists.map((l, i) => (i === 0 ? { ...l, toBuy: fn(l.toBuy) } : l)) } }));
  const dropFromList = (item: string) =>
    patch(d => ({ ...d, grocery: { ...d.grocery, lists: d.grocery.lists.map(l => ({ ...l, toBuy: l.toBuy.filter(t => lc(t) !== lc(item)) })) } }));
  const busyWith = (item: string) => saving[lc(item)] === 'saving';

  /** Add item: on the list at once, saved to Keep behind it. */
  async function add(raw: string): Promise<boolean> {
    const item = raw.trim();
    if (!item || busyWith(item) || outOf.some(o => lc(o) === lc(item))) return false;
    setAddNote(null);
    setToBuy(t => [...t, item]);
    mark(item, 'saving');
    void (async () => {
      try {
        const res = await actionsApi.perform('add_grocery_item', { item });
        const added = (res.action?.params as { item?: string } | undefined)?.item || item;
        if (added !== item) setToBuy(t => t.map(x => (x === item ? added : x)));
        mark(item, null); mark(added, 'saved');
      } catch (e) {
        dropFromList(item); mark(item, null);
        setAddNote({ ok: false, text: `Couldn’t add “${item}”: ${(e as Error).message || 'Keep didn’t take it'}` });
      }
    })();
    return true;
  }
  /** The checkbox: strikes through in place, then leaves once Keep has it. */
  async function tick(item: string) {
    const k = lc(item);
    if (striking[k] || busyWith(item)) return;
    setAddNote(null);
    setStriking(m => ({ ...m, [k]: true }));
    const shown = new Promise(r => setTimeout(r, 1500));
    try {
      await Promise.all([actionsApi.perform('mark_grocery_bought', { item }), shown]);
      dropFromList(item);
      setAddNote({ ok: true, text: `Marked “${item}” bought`, undo: item });
    } catch (e) {
      setAddNote({ ok: false, text: `Couldn’t tick off “${item}”: ${(e as Error).message || 'Keep didn’t take it'}` });
    } finally {
      setStriking(m => { const n = { ...m }; delete n[k]; return n; });
    }
  }
  /** Undo a tick: back on the list at once with the Saving… pill (Keep unticks the same item). */
  async function untick(item: string) {
    if (busyWith(item)) return;
    setAddNote(null);
    setToBuy(t => (t.some(x => lc(x) === lc(item)) ? t : [...t, item]));
    mark(item, 'saving');
    try {
      await actionsApi.perform('add_grocery_item', { item });
      mark(item, 'saved');
    } catch (e) {
      dropFromList(item);
      mark(item, null);
      setAddNote({ ok: false, text: `Couldn’t put “${item}” back: ${(e as Error).message || 'Keep didn’t take it'}`, undo: item });
    }
  }
  const pill = (item: string) => {
    const st = saving[lc(item)];
    return st === 'saving' ? <span className="prv-pill prv-pill-saving" role="status"><i aria-hidden="true" />Saving…</span>
      : st === 'saved' ? <span className="prv-pill prv-pill-saved" role="status"><Icon name="check" />Saved</span> : null;
  };
  // Suggestions, most likely first: what's due to run out, the regulars, then the pantry and photos.
  const known = ready ? [
    ...ready.restock.map(r => r.item),
    ...ready.grocery.lists.flatMap(l => [...(l.recentlyBought || []).map(b => b.text), ...(l.usuallyBuys || [])]),
    ...Object.values(ready.stock.items).flat(),
    ...(ready.photos.places || []).flatMap(p => p.items.map(i => i.name)),
  ] : [];
  return { outOf, known, striking, saving, addNote, add, tick, untick, pill, busyWith, lc };
}

export function GroceryList({ grocery }: { grocery: ReturnType<typeof useGroceryList> }) {
  const { outOf, known, striking, saving, addNote, add, tick, untick, pill, busyWith, lc } = grocery;
  return <>
    <small className="fp-groceries-label">{outOf.length ? `Out of ${plural(outOf.length, 'thing')}` : 'Nothing on the list'}</small>
    {outOf.length ? <ul className="prv-list">{outOf.slice(0, 12).map((item, i) => {
      const struck = !!striking[lc(item)];
      return <li key={`${item}-${i}`} className={struck ? 'prv-striking' : saving[lc(item)] === 'saving' ? 'prv-row-saving' : ''}>
        <button type="button" className={`fp-check fp-check-btn${struck ? ' fp-on' : ''}`} aria-pressed={struck} aria-label={struck ? `“${item}” is bought` : `Mark “${item}” bought`}
          title="Mark it bought in Keep" disabled={struck || busyWith(item)} onClick={() => void tick(item)}>{struck && <Icon name="check" />}</button>
        <span>{item}</span>{pill(item)}
      </li>;
    })}{outOf.length > 12 && <li className="prv-more">+{outOf.length - 12} more in Keep</li>}</ul>
      : <p className="hp-empty">You’re stocked up — nothing waiting to be bought.</p>}
    <GroceryAddField known={known} onList={outOf} busy={false} onAdd={add} />
    {addNote ? <p className={`prv-fine${addNote.ok ? ' prv-fine-ok' : ' prv-fine-err'}`} role={addNote.ok ? 'status' : 'alert'}>{addNote.text}{addNote.undo && <button type="button" className="prv-undo" onClick={() => void untick(addNote.undo!)}>{addNote.ok ? 'Undo' : 'Retry'}</button>}</p>
      : <p className="prv-fine">Goes straight onto the Keep list.</p>}
  </>;
}
