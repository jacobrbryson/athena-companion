import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveConversation, liveSupported, type LiveStatus } from './liveConversation';

/**
 * React face of LiveConversation (Gemini Live). One at a time; turning it on
 * stops the older conversation mode first (the caller does that), and it
 * stops itself when the tab is hidden or the page goes away.
 */
export function useLiveConversation(sessionId: string | null, onSaved: () => void) {
  const [status, setStatus] = useState<LiveStatus>('off');
  const [error, setError] = useState<string | null>(null);
  const [heard, setHeard] = useState('');
  const [said, setSaid] = useState('');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [level, setLevel] = useState(0);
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
  const start = useCallback((opts: { idleMs?: number } = {}) => {
    if (!sessionId || liveRef.current) return;
    setError(null);
    setLatencyMs(null);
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
    }, { idleMs: opts.idleMs ?? 120_000 });
    liveRef.current = live;
    void live.start();
  }, [sessionId]);

  const toggle = useCallback(() => (liveRef.current ? stop() : start()), [start, stop]);
  // A conversation that ended on its own (goodbye, quiet) clears the captions too.
  useEffect(() => { if (status === 'off') { setHeard(''); setSaid(''); setLevel(0); } }, [status]);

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
    start,
    stop,
    toggle,
  };
}
