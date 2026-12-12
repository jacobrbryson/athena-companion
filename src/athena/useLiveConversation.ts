import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveConversation, liveSupported, type GroupVoice, type LiveStatus } from './liveConversation';
import { isAndroidCompanion } from '../native/android';

/** Not in the phone app yet: the voice matcher runs in a desktop browser. */
const groupSupported = () => liveSupported() && typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined' && !isAndroidCompanion();

/**
 * React face of LiveConversation (Gemini Live). One at a time; turning it on
 * stops the older conversation mode first (the caller does that), and it
 * stops itself when the tab is hidden or the page goes away.
 */
export function useLiveConversation(sessionId: string | null, onSaved: () => void, onCard: () => void = () => undefined) {
  const [status, setStatus] = useState<LiveStatus>('off');
  const [error, setError] = useState<string | null>(null);
  const [heard, setHeard] = useState('');
  const [said, setSaid] = useState('');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [level, setLevel] = useState(0);
  const [group, setGroup] = useState(false);
  const [voices, setVoices] = useState<GroupVoice[]>([]);
  const [speaking, setSpeaking] = useState<string | null | undefined>(undefined);
  const cardRef = useRef(onCard);
  cardRef.current = onCard;
  const startRef = useRef<(opts?: { idleMs?: number; group?: boolean }) => void>(() => undefined);
  const liveRef = useRef<LiveConversation | null>(null);
  const savedRef = useRef(onSaved);
  savedRef.current = onSaved;

  const stop = useCallback(() => {
    liveRef.current?.stop();
    liveRef.current = null;
    setHeard('');
    setSaid('');
    setLevel(0);
  }, []);

  /** `idleMs`: stop after this long with nobody talking (default two minutes). */
  const start = useCallback((opts: { idleMs?: number; group?: boolean } = {}) => {
    if (!sessionId || liveRef.current) return;
    setError(null);
    setLatencyMs(null);
    setGroup(!!opts.group);
    setVoices([]);
    setSpeaking(undefined);
    const live = new LiveConversation(sessionId, {
      onStatus: (s, detail) => {
        setStatus(s);
        if (s === 'error') setError(detail || 'Live conversation stopped');
        if (s === 'off' && liveRef.current === live) liveRef.current = null;
      },
      onCaptions: (h, s) => { setHeard(h); setSaid(s); },
      onLatency: (ms) => {
        setLatencyMs(ms);
        console.info('[live] end of speech → her first sound', ms, 'ms');
      },
      onSaved: () => savedRef.current(),
      onLevel: setLevel,
      onVoices: (all, now) => { setVoices(all); setSpeaking(now); },
      onCard: () => cardRef.current(),
      // She was asked out loud for a group conversation: end this one, start that one.
      ...(groupSupported() && !opts.group ? { onGroupAsked: () => { liveRef.current?.stop(); liveRef.current = null; startRef.current({ group: true }); } } : {}),
    }, { idleMs: opts.idleMs ?? (opts.group ? 300_000 : 120_000), group: opts.group });
    liveRef.current = live;
    void live.start();
  }, [sessionId]);
  startRef.current = start;

  const tapVoice = useCallback((voice: string, change: { owner: true } | { child: boolean }) => { void liveRef.current?.tapVoice(voice, change); }, []);

  const toggle = useCallback(() => (liveRef.current ? stop() : start()), [start, stop]);
  // A conversation that ended on its own (goodbye, quiet) clears the captions too.
  useEffect(() => { if (status === 'off') { setHeard(''); setSaid(''); setLevel(0); setVoices([]); setSpeaking(undefined); } }, [status]);

  useEffect(() => {
    const onHide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, [stop]);

  return {
    active: status !== 'off' && status !== 'error',
    status,
    error,
    heard,
    said,
    latencyMs,
    level,
    isSupported: liveSupported() && !!sessionId,
    group,
    voices,
    speaking,
    tapVoice,
    isGroupSupported: groupSupported() && !!sessionId,
    start,
    stop,
    toggle,
  };
}
