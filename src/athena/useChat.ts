import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { AthenaAction } from '../api/companion';
import type { ChatImage, ImageMode } from '../api/chatImages';
import { localTimezone, wsUrl } from '../config';
import { isIdle, useIdle, useStayAwake } from './idle';

/**
 * Chat hook — the Guardians app's useChat, adapted for Companion. Same proxy
 * endpoints and WebSocket contract:
 *
 *   GET  /api/v1/session?sessionId=...        -> { session: { uuid, ... } }
 *   GET  /api/v1/message?sessionId=...        -> Message[]
 *   POST /api/v1/message { text, sessionId }  -> { message }
 *   WS   /ws?sessionId=...                     -> rpc: addMessage | sessionStatus
 *                                                     | actionProposed | dashboardUpdated
 *                                                     | heartRateLive
 *
 * Auth rides on the httpOnly session cookie (sent automatically). Because
 * Safari does not reliably attach the cross-site cookie to WebSocket upgrades
 * (ITP) — and drops sockets aggressively on backgrounding — the socket is
 * additionally authenticated with a short-lived ticket fetched over plain
 * HTTP, and the whole conversation degrades to HTTP polling whenever the
 * WebSocket is unavailable, so chat keeps working even with no socket at all.
 *
 * When nobody has touched the page for a while (see idle.ts) the socket is
 * released and polling stops — an open socket keeps Cloud Run billing all
 * day — and both come back, with a catch-up sync, on the next input.
 */

export interface Message {
  uuid: string;
  is_human: boolean;
  text: string;
  created_at?: string | number;
  reply_to_uuid?: string;
  action_uuid?: string;
  action?: AthenaAction;
  thread_root_only?: boolean;
  /** Images they attached, or that she made (some may still be in the works). */
  images?: ChatImage[];
  /**
   * A song she sings after saying `text`. Live socket replies only; the
   * stored message holds both, so history shows the song as plain text.
   */
  lyrics?: string;
  /**
   * The pages a web search grounded this reply on, saved with the message
   * and returned in live replies, history and polling.
   */
  sources?: { title: string; url: string }[];
  /**
   * Which model wrote this reply and why. Live socket replies only, so the
   * transcript can mark one that came from a backup during an outage.
   */
  served_by?: { endpoint_id: string | null; tier: string | null; fallback: boolean; why: string | null };
}

/** Where Athena is talking from, sent with every message (see message.js). */
export interface CompanionContext {
  device: 'web' | 'android' | 'car';
  driving?: boolean;
  /** Said out loud in conversation mode (useConversation): she replies like talk. */
  conversation?: boolean;
  /** They talked over her last reply; this is what of it they heard. */
  cutOff?: { heard: string; singing: boolean };
}

export interface SendOptions {
  companion?: Partial<CompanionContext>;
  replyTo?: string;
  /** Uploaded images to attach. */
  images?: string[];
  /** Make an image from this message, like so. */
  imageMode?: ImageMode;
  /** Change only the painted part of an image already here. */
  imageEdit?: { image: string; mask: string };
}

export interface ChatOptions {
  /**
   * Awaited before an incoming Athena message is appended to the transcript
   * (the "thinking" state persists while it runs). Used to hold the text
   * reveal until her generated voice is ready so both land together. A gate
   * that throws or hangs never blocks the reveal beyond its own timeout —
   * callers are expected to cap themselves (see MAX_VOICE_HOLD_MS).
   */
  onBeforeAthenaMessage?: (message: Message) => Promise<void>;
  /**
   * Called once per sent message with the line she says while she works
   * ("Let me check your calendar, hmm…"), when the server guessed one. For
   * speaking it; the transcript's thinking bubble shows it either way.
   */
  onFiller?: (text: string) => void;
}

/** Fired when Athena proposes an action. See useActions. */
export const ACTION_PROPOSED_EVENT = 'athena-action-proposed';

/**
 * Fired when the server says this person's dashboard data has moved. This is
 * how the dashboard stays current — it has no refresh control of its own.
 * Re-broadcast as a DOM event rather than held in chat state because the
 * dashboard and the chat share nothing but this socket.
 */
export const DASHBOARD_REFRESH_EVENT = 'athena-dashboard-refresh';

/** A live heart-rate reading relayed from their phone: detail is { bpm, at }. */
export const HEART_LIVE_EVENT = 'athena-heart-live';

/**
 * The line she says while she works ("Let me check your calendar, hmm…"),
 * pushed by the server once it has guessed what a message needs. Re-broadcast
 * as a DOM event like the two above, so mock mode (which has no socket) can
 * stand in for the push the same way.
 */
export const CHAT_FILLER_EVENT = 'athena-chat-filler';

/**
 * What she is genuinely doing right now — "calendar", "email" — pushed by the
 * server only while a real read is under way, and ended when it ends. The
 * avatar acts it out (see UnityAthena); nothing else should invent one.
 * Detail is `{ activity, state: 'start' | 'end' }`.
 */
export const CHAT_ACTIVITY_EVENT = 'athena-chat-activity';

/** `idle`: nobody is here, so neither the socket nor polling is running. */
export type ChatTransport = 'connecting' | 'ws' | 'polling' | 'idle';

export interface ChatState {
  sessionId: string | null;
  messages: Message[];
  isThinking: boolean;
  /**
   * What she says while she works — "Let me check your calendar, hmm…" —
   * when the server guessed one for the pending reply. Null otherwise (and
   * always on the polling transport, which has no push to carry it).
   */
  filler: string | null;
  wsConnected: boolean;
  /** Which channel is currently delivering Athena's replies. */
  transport: ChatTransport;
  /** True when replies can arrive at all (live socket OR polling fallback). */
  connected: boolean;
  ready: boolean;
  sendMessage: (text: string, opts?: SendOptions) => Promise<void>;
  loadHistory: (thread?: string | null, earlier?: boolean) => Promise<void>;
  /**
   * Append a local Athena message (e.g. the arrival greeting). Not persisted.
   * Returns the generated uuid (or null for empty text) so callers can reconcile
   * it with side effects like TTS.
   */
  injectAthenaMessage: (text: string) => string | null;
}

// Safari can sit in CONNECTING indefinitely without firing an error.
const WS_CONNECT_TIMEOUT_MS = 8000;
const WS_BACKOFF_BASE_MS = 1000;
const WS_BACKOFF_MAX_MS = 30_000;
// Polling fallback cadence: fast while a reply is pending, relaxed otherwise.
const POLL_FAST_MS = 2000;
const POLL_SLOW_MS = 8000;
// Never leave the UI stuck on "thinking" if a reply is lost in transit.
const THINKING_WATCHDOG_MS = 90_000;

export function useChat(profileUuid: string, options?: ChatOptions): ChatState {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [filler, setFiller] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [transport, setTransport] = useState<ChatTransport>('connecting');
  const [ready, setReady] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRef = useRef<string | null>(null);
  const closedRef = useRef(false);
  const attemptRef = useRef(0);
  const isThinkingRef = useRef(false);

  // A pending reply keeps the page awake: the answer should land live.
  useStayAwake(isThinking);
  const idle = useIdle();
  const idleRef = useRef(idle);
  idleRef.current = idle;

  // Every message uuid ever ingested. The WS push and the polling fallback
  // overlap by design, so this is what keeps the transcript duplicate-free.
  const seenRef = useRef<Set<string>>(new Set());
  // Incoming messages are revealed strictly in arrival order, even when the
  // voice-sync gate makes individual reveals asynchronous.
  const gateChainRef = useRef<Promise<void>>(Promise.resolve());

  // Latest options, mirrored to refs so the stable callbacks can read them
  // without being re-created on every render.
  const gateRef = useRef<ChatOptions['onBeforeAthenaMessage']>(options?.onBeforeAthenaMessage);
  gateRef.current = options?.onBeforeAthenaMessage;
  const onFillerRef = useRef<ChatOptions['onFiller']>(options?.onFiller);
  onFillerRef.current = options?.onFiller;

  const storageKey = `companion_sessionId:${profileUuid}`;

  const setThinking = useCallback((value: boolean) => {
    isThinkingRef.current = value;
    setIsThinking(value);
    // A filler belongs to one pending reply; it goes when the reply does.
    if (!value) setFiller(null);
  }, []);

  /**
   * Route one message (from the WS or a poll) into the transcript exactly
   * once. Athena's messages are held behind the optional gate (voice sync);
   * a gate failure reveals the text anyway.
   */
  const ingest = useCallback(
    (message: Message) => {
      if (!message?.uuid) return;
      if (seenRef.current.has(message.uuid)) {
        setMessages((prev) => {
          const existing = prev.find((m) => m.uuid === message.uuid);
          if (!existing || JSON.stringify(existing.action) === JSON.stringify(message.action)) return prev;
          return prev.map((m) => m.uuid === message.uuid
            ? { ...m, action: message.action, action_uuid: message.action_uuid } : m);
        });
        return;
      }
      seenRef.current.add(message.uuid);

      const place = (prev: Message[]) => {
        if (message.created_at && (message.thread_root_only || message.reply_to_uuid)) {
          const time = new Date(message.created_at).getTime();
          const at = prev.findIndex((m) => m.created_at && new Date(m.created_at).getTime() > time);
          if (at >= 0) return [...prev.slice(0, at), message, ...prev.slice(at)];
        }
        return [...prev, message];
      };

      if (message.is_human) {
        gateChainRef.current = gateChainRef.current.then(() => {
          if (!closedRef.current) setMessages(place);
        });
        return;
      }

      const gate = gateRef.current;
      gateChainRef.current = gateChainRef.current.then(async () => {
        if (gate) {
          try {
            await gate(message);
          } catch {
            // Voice preparation failed — reveal the text regardless.
          }
        }
        if (closedRef.current) return;
        setMessages(place);
        setThinking(false);
      });
    },
    [setThinking]
  );

  /** Fetch the transcript and ingest anything we have not seen yet. */
  const syncMessages = useCallback(async () => {
    const session = sessionRef.current;
    if (!session || closedRef.current) return;
    try {
      const history = await api.get<Message[]>(
        `/api/v1/message?sessionId=${encodeURIComponent(session)}`
      );
      if (Array.isArray(history)) history.forEach(ingest);
    } catch {
      // Transient — the next poll or reconnect retries.
    }
  }, [ingest]);

  // Background outcomes and reminder updates can come from jobs with no chat
  // socket. Refresh existing cards as well as ingesting new messages.
  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(() => { if (!isIdle()) void syncMessages(); }, 20_000);
    const changed = () => void syncMessages();
    window.addEventListener('athena-action-updated', changed);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('athena-action-updated', changed);
    };
  }, [ready, syncMessages]);

  // Breaks the connect <-> reconnect callback cycle.
  const connectRef = useRef<() => void>(() => {});

  const scheduleReconnect = useCallback(() => {
    if (reconnectRef.current || closedRef.current || idleRef.current) return;
    const delay =
      Math.min(WS_BACKOFF_MAX_MS, WS_BACKOFF_BASE_MS * 2 ** attemptRef.current) +
      Math.floor(Math.random() * 500);
    attemptRef.current += 1;
    reconnectRef.current = setTimeout(() => {
      reconnectRef.current = null;
      connectRef.current();
    }, delay);
  }, []);

  const connectWebSocket = useCallback(() => {
    const session = sessionRef.current;
    if (!session || closedRef.current || idleRef.current) return;
    const existing = wsRef.current;
    if (
      existing &&
      (existing.readyState === WebSocket.OPEN ||
        existing.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    // Safari does not reliably attach the cross-site session cookie to the
    // WebSocket upgrade request, so exchange the cookie (over a regular
    // fetch, which does carry it) for a short-lived ticket. The ticket rides
    // in the subprotocol list, never the URL: request logs record URLs.
    // If the ticket fetch fails we still try cookie auth on the upgrade.
    void (async () => {
      let ticket: string | null = null;
      try {
        const res = await api.get<{ ticket?: string }>('/auth/companion/ws-ticket');
        ticket = res?.ticket || null;
      } catch {
        ticket = null;
      }
      if (closedRef.current || idleRef.current || sessionRef.current !== session) return;

      const params = new URLSearchParams({ sessionId: session });
      const protocols = ticket ? ['athena.v1', `athena.ticket.${ticket}`] : ['athena.v1'];
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl(`/ws?${params.toString()}`), protocols);
      } catch (err) {
        // Some privacy modes refuse to even construct a socket — fall back to
        // polling and keep retrying on the normal backoff schedule.
        console.warn('useChat: WebSocket unavailable', err);
        setTransport('polling');
        scheduleReconnect();
        return;
      }
      wsRef.current = ws;

      const deadline = window.setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) ws.close();
      }, WS_CONNECT_TIMEOUT_MS);

      ws.onopen = () => {
        window.clearTimeout(deadline);
        attemptRef.current = 0;
        setWsConnected(true);
        setTransport('ws');
        // Catch up on anything broadcast while the socket was down.
        void syncMessages();
      };

      ws.onmessage = (event: MessageEvent) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg?.rpc === 'addMessage' && msg.message) {
            ingest(msg.message as Message);
          }
          if (msg?.rpc === 'sessionStatus' && msg.session?.is_busy === true) {
            setThinking(true);
          }
          if (msg?.rpc === 'sessionStatus' && msg.session?.is_busy === false) {
            setThinking(false);
            void syncMessages();
          }
          // The line she says while she works. Arrives only while a reply is
          // pending (a hands-free turn may be the first sign of one).
          if (msg?.rpc === 'filler' && typeof msg.filler?.text === 'string') {
            window.dispatchEvent(new CustomEvent(CHAT_FILLER_EVENT, { detail: msg.filler.text }));
          }
          // A real read is under way (or has finished): the avatar shows it.
          if (
            msg?.rpc === 'activity' &&
            typeof msg.activity === 'string' &&
            (msg.state === 'start' || msg.state === 'end')
          ) {
            window.dispatchEvent(
              new CustomEvent(CHAT_ACTIVITY_EVENT, {
                detail: { activity: msg.activity, state: msg.state },
              })
            );
          }
          // Athena proposed doing something. Re-broadcast as a DOM event
          // rather than adding it to chat state: the proposal card lives
          // outside the transcript, and useActions also polls, so this is
          // purely the fast path — everything still works on the polling
          // transport where no socket message ever arrives.
          if (msg?.rpc === 'actionProposed' && msg.action) {
            window.dispatchEvent(
              new CustomEvent(ACTION_PROPOSED_EVENT, { detail: msg.action })
            );
          }
          // Something behind the dashboard changed — an approval decided, an
          // app disconnected, a proposal raised. Same reasoning as above: the
          // dashboard owns its own data, this is only the nudge to re-read it.
          if (msg?.rpc === 'dashboardUpdated') {
            window.dispatchEvent(
              new CustomEvent(DASHBOARD_REFRESH_EVENT, { detail: msg.reason ?? null })
            );
          }
          // Their phone's band, relayed while a Health page is watching.
          if (msg?.rpc === 'heartRateLive' && typeof msg.bpm === 'number') {
            window.dispatchEvent(
              new CustomEvent(HEART_LIVE_EVENT, { detail: { bpm: msg.bpm, at: msg.at } })
            );
          }
        } catch (err) {
          console.error('useChat: invalid WS JSON', err);
        }
      };

      ws.onclose = () => {
        window.clearTimeout(deadline);
        if (wsRef.current === ws) wsRef.current = null;
        setWsConnected(false);
        if (closedRef.current) return;
        if (idleRef.current) {
          setTransport('idle');
          return;
        }
        setTransport('polling');
        scheduleReconnect();
      };

      ws.onerror = () => ws.close();
    })();
  }, [ingest, scheduleReconnect, setThinking, syncMessages]);
  connectRef.current = connectWebSocket;

  // Boot: resolve session, load history, open WebSocket.
  useEffect(() => {
    closedRef.current = false;
    let cancelled = false;
    seenRef.current = new Set();
    gateChainRef.current = Promise.resolve();
    attemptRef.current = 0;
    setTransport('connecting');

    (async () => {
      try {
        const stored = localStorage.getItem(storageKey);
        const params = new URLSearchParams();
        if (stored) params.set('sessionId', stored);
        // Companion mode, bound to the signed-in profile: binding moves the
        // session off IP checks onto identity (survives network changes) and
        // turns on long-term memory for this conversation.
        params.set('mode', 'companion');
        params.set('profile_uuid', profileUuid);

        const res = await api.get<{ session?: { uuid?: string } }>(
          `/api/v1/session?${params.toString()}`
        );
        const uuid = res?.session?.uuid;
        if (!uuid || cancelled) return;

        localStorage.setItem(storageKey, uuid);
        sessionRef.current = uuid;
        setSessionId(uuid);

        const history = await api
          .get<Message[]>(`/api/v1/message?sessionId=${encodeURIComponent(uuid)}`)
          .catch(() => []);
        if (!cancelled && Array.isArray(history)) {
          history.forEach((m) => m?.uuid && seenRef.current.add(m.uuid));
          setMessages(history);
        }

        if (!cancelled) {
          setReady(true);
          connectWebSocket();
        }
      } catch (err) {
        console.error('useChat: session init failed', err);
        if (!cancelled) setReady(true);
      }
    })();

    return () => {
      cancelled = true;
      closedRef.current = true;
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      reconnectRef.current = null;
      wsRef.current?.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  // HTTP polling fallback: whenever the WebSocket is down (Safari, flaky
  // networks, proxies that block upgrades), keep the conversation alive over
  // plain fetches. Athena's replies then arrive via syncMessages instead of a
  // WS push — same ingest path, same voice-sync gating.
  useEffect(() => {
    if (!ready || wsConnected || idle) return;
    let cancelled = false;
    let timer: number | undefined;

    const tick = async () => {
      if (cancelled) return;
      await syncMessages();
      if (cancelled) return;
      timer = window.setTimeout(tick, isThinkingRef.current ? POLL_FAST_MS : POLL_SLOW_MS);
    };
    // First poll comes quickly when a reply is pending.
    timer = window.setTimeout(tick, isThinking ? 400 : 2000);

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [ready, wsConnected, idle, isThinking, syncMessages]);

  // Release the socket when nobody is here; reopen it and catch up the moment
  // they are back. Acts only on a change, so boot's own connect stands alone.
  const wasIdleRef = useRef(idle);
  useEffect(() => {
    if (!ready || wasIdleRef.current === idle) return;
    wasIdleRef.current = idle;
    if (idle) {
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      reconnectRef.current = null;
      setTransport('idle');
      wsRef.current?.close();
      return;
    }
    setTransport('connecting');
    attemptRef.current = 0;
    connectRef.current();
    void syncMessages();
  }, [idle, ready, syncMessages]);

  // Safari aggressively drops sockets for background tabs and restores pages
  // from the back/forward cache. Whenever the page comes back (or the network
  // returns), retry the socket immediately and sync any missed messages.
  useEffect(() => {
    const revive = () => {
      if (closedRef.current || idleRef.current || document.visibilityState === 'hidden') return;
      if (reconnectRef.current) {
        clearTimeout(reconnectRef.current);
        reconnectRef.current = null;
      }
      attemptRef.current = 0;
      connectRef.current();
      void syncMessages();
    };
    document.addEventListener('visibilitychange', revive);
    window.addEventListener('pageshow', revive);
    window.addEventListener('online', revive);
    return () => {
      document.removeEventListener('visibilitychange', revive);
      window.removeEventListener('pageshow', revive);
      window.removeEventListener('online', revive);
    };
  }, [syncMessages]);

  useEffect(() => {
    const onFiller = (event: Event) => {
      const text = (event as CustomEvent<unknown>).detail;
      if (typeof text !== 'string' || !text.trim()) return;
      setThinking(true);
      setFiller(text.trim());
    };
    window.addEventListener(CHAT_FILLER_EVENT, onFiller);
    return () => window.removeEventListener(CHAT_FILLER_EVENT, onFiller);
  }, [setThinking]);

  // Thinking watchdog: a reply that never arrives (server error, dropped
  // broadcast) must not pin the UI on "Athena is thinking" forever.
  useEffect(() => {
    if (!isThinking) return;
    const timer = window.setTimeout(() => setThinking(false), THINKING_WATCHDOG_MS);
    return () => window.clearTimeout(timer);
  }, [isThinking, setThinking]);

  const sendMessage = useCallback(
    async (text: string, opts?: SendOptions) => {
      const session = sessionRef.current;
      const trimmed = text.trim();
      if (!session || (!trimmed && !opts?.images?.length)) return;

      const body: Record<string, unknown> = {
        text: trimmed,
        sessionId: session,
        ...(opts?.replyTo ? { replyTo: opts.replyTo } : {}),
        ...(opts?.images?.length ? { images: opts.images } : {}),
        ...(opts?.imageMode ? { imageMode: opts.imageMode } : {}),
        ...(opts?.imageEdit ? { imageEdit: opts.imageEdit } : {}),
        // Surface + timezone: lets Athena keep replies speakable when driving
        // and read "yesterday" in the person's local day during recall.
        // `filler`: ask for the "let me check…" line in the reply to this
        // POST, so it shows (and is spoken) even when the socket is down.
        companion: { device: 'web', driving: false, ...opts?.companion, filler: true, timezone: localTimezone() },
      };

      // Last turn's line never carries over to this one.
      setFiller(null);
      setThinking(true);
      try {
        const res = await api.post<{ message?: Partial<Message>; filler?: { text?: string } }>(
          '/api/v1/message',
          body
        );
        const line = typeof res?.filler?.text === 'string' ? res.filler.text.trim() : '';
        if (line && isThinkingRef.current) {
          setFiller(line);
          try {
            onFillerRef.current?.(line);
          } catch (err) {
            console.warn('useChat: onFiller failed', err);
          }
        }
        if (res?.message) {
          const message = res.message;
          if (typeof message.text === 'string' && typeof message.is_human === 'boolean') {
            const echoed: Message = {
              uuid:
                typeof message.uuid === 'string' && message.uuid
                  ? message.uuid
                  : `local-user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              is_human: message.is_human,
              text: message.text,
              created_at: message.created_at,
              reply_to_uuid: message.reply_to_uuid,
              images: message.images,
            };
            // Registered as seen so the polling fallback can't re-append it.
            seenRef.current.add(echoed.uuid);
            setMessages((prev) => [...prev, echoed]);
          }
        }
      } catch (err) {
        setThinking(false);
        throw err;
      }
    },
    [setThinking]
  );

  const loadHistory = useCallback(async (thread?: string | null, earlier = false) => {
    const session = sessionRef.current;
    if (!session) return;
    const candidates = messages.filter((m) => !m.thread_root_only && m.created_at
      && (!thread || m.uuid === thread || m.reply_to_uuid === thread));
    const oldest = candidates[0];
    const query = thread ? `&thread=${encodeURIComponent(thread)}` : '';
    const before = (!thread || earlier) && oldest ? `&before=${encodeURIComponent(oldest.uuid)}` : '';
    const history = await api.get<Message[]>(`/api/v1/message?sessionId=${encodeURIComponent(session)}${query}${before}`);
    history.forEach((m) => seenRef.current.add(m.uuid));
    setMessages((prev) => {
      const combined = new Map(prev.map((m) => [m.uuid, m]));
      history.forEach((m) => combined.set(m.uuid, m));
      return [...combined.values()].sort((a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());
    });
  }, [messages]);

  const injectAthenaMessage = useCallback((text: string): string | null => {
    if (!text?.trim()) return null;
    const uuid = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    seenRef.current.add(uuid);
    setMessages((prev) => [
      ...prev,
      {
        uuid,
        is_human: false,
        text: text.trim(),
      },
    ]);
    return uuid;
  }, []);

  return {
    sessionId,
    messages,
    isThinking,
    filler,
    wsConnected,
    transport,
    connected: wsConnected || (ready && transport === 'polling'),
    ready,
    sendMessage,
    loadHistory,
    injectAthenaMessage,
  };
}
