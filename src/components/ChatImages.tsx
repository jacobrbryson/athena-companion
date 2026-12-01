import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  blobToBase64, chatImagesApi, forgetImageUrl, imageUrl, QUALITIES, SHAPES,
  type ChatImage, type ImageMode,
} from '../api/chatImages';
import type { ImageDraft } from '../athena/useImageDraft';
import { useStayAwake } from '../athena/idle';
import { isAndroidCompanion } from '../native/android';
import { Drawer, ago } from './Drawer';

const POLL_MS = 2500;
const EMERALD_BUTTON = 'rounded-full border border-emerald-500/40 bg-black/70 px-3 py-1.5 text-xs text-emerald-100 hover:bg-emerald-500/10 disabled:opacity-40';

/** A finished picture's URL, or null while it loads. `failed` when it can't be had. */
function useImageUrl(uuid: string | null) {
  const [state, setState] = useState<{ url: string | null; failed: boolean }>({ url: null, failed: false });
  useEffect(() => {
    let alive = true;
    setState({ url: null, failed: false });
    if (!uuid) return;
    imageUrl(uuid).then(
      (url) => alive && setState({ url, failed: false }),
      () => alive && setState({ url: null, failed: true })
    );
    return () => { alive = false; };
  }, [uuid]);
  return state;
}

/** The images on one message. */
export function MessageImages({ images, onOpen, onGrow }: {
  images: ChatImage[];
  onOpen: (image: ChatImage) => void;
  /** A picture has just taken up its space, so the log can stay at the end. */
  onGrow?: () => void;
}) {
  return (
    <div className={`my-1.5 grid items-start gap-2 ${images.length > 1 ? 'grid-cols-2' : ''}`}>
      {images.map((image) => <MessageImage key={image.uuid} image={image} onOpen={onOpen} onGrow={onGrow} />)}
    </div>
  );
}

function MessageImage({ image: given, onOpen, onGrow }: { image: ChatImage; onOpen: (image: ChatImage) => void; onGrow?: () => void }) {
  const [live, setLive] = useState(given);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => setLive(given), [given.uuid, given.status]);
  const working = live.status === 'working';
  // Someone is waiting for this: keep the connection (and the server) up.
  useStayAwake(working);

  useEffect(() => {
    if (!working) return;
    let alive = true;
    let timer = 0;
    const tick = async () => {
      const next = await chatImagesApi.read(live.uuid).catch(() => null);
      if (!alive) return;
      if (next) setLive(next);
      if (!next || next.status === 'working') timer = window.setTimeout(tick, POLL_MS);
    };
    // Soon the first time: the message can be older than the picture (a remount,
    // a thread reopened) and it may be done already.
    timer = window.setTimeout(tick, 300);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [working, live.uuid]);

  // The picture forming, while the model is still drawing it.
  useEffect(() => {
    if (!working || !live.preview) { setPreview(null); return; }
    let alive = true;
    let url = '';
    chatImagesApi.file(live.uuid, live.preview).then((b) => {
      if (!alive) return;
      url = URL.createObjectURL(b);
      setPreview(url);
    }).catch(() => undefined);
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [working, live.uuid, live.preview]);

  const { url, failed } = useImageUrl(live.status === 'ready' ? live.uuid : null);
  const label = live.kind === 'made' ? 'Image Athena made' : live.name || 'Attached image';

  if (live.status === 'deleted') return <p className="rounded-xl border border-white/10 px-3 py-2 text-xs opacity-50">Image deleted</p>;
  if (live.status === 'failed' || failed) {
    return (
      <div className="rounded-xl border border-amber-300/30 bg-amber-300/5 px-3 py-2 text-xs text-amber-100/90">
        <p>{failed ? 'This image could not be loaded.' : live.error || 'This image didn’t come out.'}</p>
        {!failed && live.kind === 'made' && (
          <button type="button" disabled={busy} className={`mt-2 ${EMERALD_BUTTON}`} onClick={() => {
            setBusy(true);
            chatImagesApi.retry(live.uuid)
              .then(setLive, (e) => setLive((l) => ({ ...l, error: (e as Error).message })))
              .finally(() => setBusy(false));
          }}>{busy ? 'Starting…' : 'Try again'}</button>
        )}
      </div>
    );
  }
  const ratio = live.width && live.height ? `${live.width} / ${live.height}` : '1 / 1';
  if (working || !url) {
    return (
      <div role="status" aria-label={working ? 'Athena is making an image' : 'Loading image'}
        className="relative w-64 max-w-full overflow-hidden rounded-xl border border-emerald-500/20 bg-white/5" style={{ aspectRatio: preview ? undefined : ratio }}>
        {preview
          ? <img src={preview} alt="" className="block w-full opacity-80" onLoad={onGrow} />
          : <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-emerald-500/10 via-transparent to-cyan-400/10" />}
        {working && <p className="absolute bottom-2 left-2 rounded-full bg-black/70 px-2 py-1 text-[11px] text-emerald-100">{preview ? 'Finishing' : 'Making it'}<span className="animate-caret">…</span></p>}
      </div>
    );
  }
  return (
    <button type="button" onClick={() => onOpen(live)} aria-label={`Open: ${label}`} className="block max-w-full overflow-hidden rounded-xl border border-emerald-500/20 hover:border-emerald-400/60"
      style={TRANSPARENCY}>
      <img src={url} alt={label} width={live.width || undefined} height={live.height || undefined} onLoad={onGrow}
        className="block h-auto w-auto max-w-full" style={{ maxHeight: live.kind === 'made' ? '42vh' : '24vh' }} />
    </button>
  );
}

/** A faint checkerboard, so a transparent picture reads as one. */
const TRANSPARENCY = { background: 'repeating-conic-gradient(#ffffff10 0% 25%, transparent 0% 50%) 0 0 / 18px 18px' };

/** Above the input: what's attached, and the image mode's choices. */
export function ImageDraftBar({ draft }: { draft: ImageDraft }) {
  const { images, mode, setMode } = draft;
  if (!images.length && !mode && !draft.error) return null;
  const select = 'rounded-full border border-emerald-500/30 bg-[#06131c] px-2 py-1 text-xs text-emerald-100';
  const set = (change: Partial<ImageMode>) => mode && setMode({ ...mode, ...change });
  return (
    <div className="border-t border-emerald-500/10 px-4 pt-3">
      {images.length > 0 && (
        <ul className="flex gap-2 overflow-x-auto pb-2 pt-1">
          {images.map((i) => (
            <li key={i.key} className="relative shrink-0" title={i.error || i.name}>
              <div className={`h-16 w-16 overflow-hidden rounded-lg border ${i.status === 'failed' ? 'border-red-400' : 'border-emerald-500/30'}`}>
                {i.url && <img src={i.url} alt={i.name} className={`h-full w-full object-cover ${i.status === 'ready' ? '' : 'opacity-40'}`} />}
              </div>
              {i.status === 'uploading' && <span role="status" className="absolute inset-0 grid place-items-center text-[10px] text-emerald-100">Adding…</span>}
              {i.status === 'failed' && <span role="alert" className="absolute inset-0 grid place-items-center text-[10px] text-red-200">Failed</span>}
              <button type="button" onClick={() => draft.remove(i.key)} aria-label={`Remove ${i.name}`}
                className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border border-emerald-500/40 bg-black text-[10px] leading-none">✕</button>
            </li>
          ))}
        </ul>
      )}
      {mode && (
        <div className="flex flex-wrap items-center gap-2 pb-1 text-xs">
          <button type="button" onClick={() => setMode(null)} aria-label="Turn off image mode"
            className="flex items-center gap-1.5 rounded-full border border-emerald-400/60 bg-emerald-500/20 px-2.5 py-1 text-emerald-50">
            <span aria-hidden>🎨</span>Create image<span aria-hidden>✕</span>
          </button>
          <select aria-label="Shape" className={select} value={mode.shape} onChange={(e) => set({ shape: e.target.value as ImageMode['shape'] })}>
            {SHAPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select aria-label="Quality" className={select} value={mode.quality} onChange={(e) => set({ quality: e.target.value as ImageMode['quality'] })}>
            {QUALITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select aria-label="How many" className={select} value={mode.count} onChange={(e) => set({ count: Number(e.target.value) })}>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n === 1 ? '1 image' : `${n} images`}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-emerald-100/80">
            <input type="checkbox" checked={mode.transparent} onChange={(e) => set({ transparent: e.target.checked })} />Transparent
          </label>
        </div>
      )}
      {draft.error && <p role="alert" className="pb-1 text-xs text-red-300">{draft.error}</p>}
    </div>
  );
}

/**
 * One image, large: save it, use it in the next message, delete it, or paint
 * over a part of it and say what to change there.
 */
export function ImageViewer({ image, onClose, onUse, onEdit, onDeleted }: {
  image: ChatImage;
  onClose: () => void;
  onUse: (image: ChatImage, url: string) => void;
  /** Resolves once the edit has been sent. */
  onEdit: (text: string, edit: { image: string; mask: string }) => Promise<void>;
  onDeleted: (uuid: string) => void;
}) {
  const { url, failed } = useImageUrl(image.uuid);
  const [mine, setMine] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [painted, setPainted] = useState(false);
  const [brush, setBrush] = useState(6);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    chatImagesApi.read(image.uuid).then((i) => setMine(!!i.mine)).catch(() => undefined);
  }, [image.uuid]);
  useEffect(() => {
    // Escape belongs to whatever is on top, so a drawer underneath stays open.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  useLayoutEffect(() => {
    const c = canvasRef.current;
    const img = imgRef.current;
    if (selecting && c && img) { c.width = img.naturalWidth; c.height = img.naturalHeight; }
  }, [selecting]);

  function clearSelection() {
    const c = canvasRef.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    setPainted(false);
  }

  function startSelecting() {
    setError(null);
    setPainted(false);
    setSelecting((v) => !v);
  }

  /** Painted in the image's own pixels, so the selection lines up exactly. */
  function paint(e: ReactPointerEvent<HTMLCanvasElement>) {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const box = c.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * c.width;
    const y = ((e.clientY - box.top) / box.height) * c.height;
    ctx.lineWidth = (Math.max(c.width, c.height) * brush) / 100;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(last.current?.x ?? x, last.current?.y ?? y);
    ctx.lineTo(x + 0.01, y);
    ctx.stroke();
    last.current = { x, y };
    setPainted(true);
  }

  async function sendEdit() {
    const img = imgRef.current;
    const selection = canvasRef.current;
    if (!img || !selection || !painted || !text.trim()) return;
    setBusy('edit');
    setError(null);
    try {
      const size = { width: img.naturalWidth, height: img.naturalHeight };
      const sheet = () => {
        const c = document.createElement('canvas');
        c.width = size.width;
        c.height = size.height;
        return { c, ctx: c.getContext('2d')! };
      };
      const png = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The selection could not be saved.'))), 'image/png'));
      // The mask: solid everywhere except the part to change.
      const mask = sheet();
      mask.ctx.fillRect(0, 0, size.width, size.height);
      mask.ctx.globalCompositeOperation = 'destination-out';
      mask.ctx.drawImage(selection, 0, 0);
      const maskImage = await chatImagesApi.upload({ imageBase64: await blobToBase64(await png(mask.c)), kind: 'mask', ...size });
      // The image and its mask must be the same format, so a photo goes as PNG.
      let target = image.uuid;
      const stored = await fetch(img.src).then((r) => r.blob());
      if (stored.type !== 'image/png') {
        const copy = sheet();
        copy.ctx.drawImage(img, 0, 0);
        target = (await chatImagesApi.upload({ imageBase64: await blobToBase64(await png(copy.c)), name: image.name || undefined, ...size })).uuid;
      }
      await onEdit(text.trim(), { image: target, mask: maskImage.uuid });
      onClose();
    } catch (e) {
      setError((e as Error).message || 'That edit could not be sent.');
    } finally {
      setBusy('');
    }
  }

  async function remove() {
    if (!confirming) { setConfirming(true); return; }
    setBusy('delete');
    setError(null);
    try {
      await chatImagesApi.remove(image.uuid);
      forgetImageUrl(image.uuid);
      onDeleted(image.uuid);
      onClose();
    } catch (e) {
      setError((e as Error).message || 'That image could not be deleted.');
    } finally {
      setBusy('');
    }
  }

  const label = image.kind === 'made' ? 'Image Athena made' : image.name || 'Attached image';
  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col bg-black font-sans text-emerald-50" role="dialog" aria-modal="true" aria-label={label}>
      <header className="flex flex-wrap items-center gap-2 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} autoFocus className={EMERALD_BUTTON}>Close</button>
        <span className="flex-1" />
        {url && !isAndroidCompanion() && (
          <a className={EMERALD_BUTTON} href={url} download={`athena-${image.uuid.slice(0, 8)}`}>Download</a>
        )}
        {url && <button type="button" className={EMERALD_BUTTON} aria-pressed={selecting} onClick={startSelecting}>{selecting ? 'Cancel selection' : 'Select area'}</button>}
        {url && <button type="button" className={EMERALD_BUTTON} onClick={() => { onUse(image, url); onClose(); }}>Use in chat</button>}
        {mine && <button type="button" disabled={busy === 'delete'} className={EMERALD_BUTTON} onClick={() => void remove()}>{confirming ? 'Delete for good?' : 'Delete'}</button>}
      </header>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-4">
        {failed && <p className="text-sm opacity-70">This image could not be loaded.</p>}
        {url && (
          <div className="relative inline-flex max-h-full max-w-full" style={TRANSPARENCY}>
            <img ref={imgRef} src={url} alt={label} draggable={false} className="block max-w-full select-none object-contain" style={{ maxHeight: 'calc(100dvh - 190px)' }} />
            {selecting && (
              <canvas
                ref={canvasRef}
                aria-label="Paint over the part to change"
                className="absolute inset-0 h-full w-full cursor-crosshair touch-none opacity-50"
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = null; paint(e); }}
                onPointerMove={(e) => { if (e.buttons) paint(e); }}
                onPointerUp={() => { last.current = null; }}
              />
            )}
          </div>
        )}
      </div>
      <footer className="min-h-[3.5rem] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {error && <p role="alert" className="mb-2 text-center text-xs text-red-300">{error}</p>}
        {selecting ? (
          <form className="mx-auto flex max-w-2xl flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void sendEdit(); }}>
            <label className="flex items-center gap-2 text-xs opacity-80">Brush
              <input type="range" min={1} max={20} value={brush} onChange={(e) => setBrush(Number(e.target.value))} />
            </label>
            <button type="button" className={EMERALD_BUTTON} disabled={!painted} onClick={clearSelection}>Clear</button>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label="What to change there"
              placeholder={painted ? 'What should change there?' : 'Paint over the part to change'}
              className="h-11 min-w-[12rem] flex-1 rounded-full bg-white/10 px-4 text-base outline-none placeholder:opacity-50" />
            <button type="submit" disabled={!painted || !text.trim() || !!busy} className="h-11 rounded-full bg-emerald-500/80 px-5 font-semibold text-black disabled:opacity-30">{busy === 'edit' ? 'Sending…' : 'Edit'}</button>
          </form>
        ) : image.brief && <p className="mx-auto max-w-2xl text-center text-xs opacity-60 line-clamp-2" title={image.brief}>{image.brief}</p>}
      </footer>
    </div>,
    document.body
  );
}

/** Everything she has made for this person. */
export function ImageLibrary({ onClose, onOpen, removed }: { onClose: () => void; onOpen: (image: ChatImage) => void; removed: Set<string> }) {
  const [images, setImages] = useState<ChatImage[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = (before?: string) => {
    setError(null);
    chatImagesApi.library(before)
      .then((next) => { setImages((all) => [...(before ? all || [] : []), ...next]); setMore(next.length >= 40); })
      .catch((e) => { setImages((all) => all || []); setError((e as Error).message || 'Your images could not be loaded.'); });
  };
  useEffect(() => load(), []);
  const shown = (images || []).filter((i) => !removed.has(i.uuid));
  return (
    <Drawer eyebrow="made by athena" title="Your images" onClose={onClose} wide>
      {error && <p role="alert" className="mb-3 text-xs text-red-300">{error}</p>}
      {!images && <p className="text-xs opacity-50">Loading…</p>}
      {images && !shown.length && !error && <p className="text-sm opacity-60">Nothing yet. Ask Athena to draw, design or edit something in chat.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {shown.map((i) => <LibraryTile key={i.uuid} image={i} onOpen={() => onOpen(i)} />)}
      </div>
      {more && images && <button type="button" className="mt-4 w-full py-2 text-xs opacity-60 hover:opacity-100" onClick={() => load(images[images.length - 1]?.created_at)}>Show older</button>}
    </Drawer>
  );
}

function LibraryTile({ image, onOpen }: { image: ChatImage; onOpen: () => void }) {
  const { url, failed } = useImageUrl(image.uuid);
  return (
    <button type="button" onClick={onOpen} className="text-left" aria-label={`Open: ${image.brief || 'image'}`}>
      <span className="block aspect-square overflow-hidden rounded-lg border border-emerald-500/20" style={TRANSPARENCY}>
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center text-[11px] opacity-50">{failed ? 'Unavailable' : 'Loading…'}</span>}
      </span>
      <span className="mt-1 block truncate text-xs opacity-80">{image.brief || 'Image'}</span>
      <span className="block text-[10px] opacity-40">{ago(image.created_at)}</span>
    </button>
  );
}
