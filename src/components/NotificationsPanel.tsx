import { Drawer, Label, ago } from './Drawer';
import { ActionProposal } from './ActionProposal';
import type { ActionsState } from '../athena/useActions';
import type { InboxNotification } from '../api/dashboard';

/**
 * Everything Athena is waiting on you for, in one place.
 *
 * Pushes she sent that nobody has acknowledged, and proposals she needs
 * approved before she may act. Approvals used to live only at the foot of a
 * chat, where a person had to already know to look, so the bell is where they
 * meet. (Dreaming's questions lived here too until the owner turned dreaming
 * off, 2026-12-10.) Approving
 * still goes through the same card and the same server confirm as in chat;
 * this panel adds a place to see them, not a second way to consent.
 */
export function NotificationsPanel({ actions, inbox, recent, onAck, onAckAll, onOpenLink, onOpenActions, onClose }: {
  actions: ActionsState;
  /** Pushes she sent that nobody has acknowledged yet. */
  inbox: InboxNotification[];
  /** The last week of acknowledged ones, so a cleared one can still be found. */
  recent: InboxNotification[];
  onAck: (uuid: string) => void;
  onAckAll: () => void;
  /** Goes to the page a notification is about. */
  onOpenLink: (url: string) => void;
  onOpenActions: () => void;
  onClose: () => void;
}) {
  const proposals = actions.pending;
  const empty = !proposals.length && !inbox.length;
  return (
    <Drawer eyebrow="waiting on you" title="Notifications" onClose={onClose}
      footer={<button onClick={onOpenActions} className="w-full rounded-full border border-emerald-500/30 px-4 py-2 text-xs hover:bg-emerald-500/10">Actions &amp; permissions — what she may do, and what she has done ↗</button>}>
      {empty && <p className="text-sm opacity-60">Nothing is waiting for you. When she wants to add an event or save something, it shows up here.</p>}

      {inbox.length > 0 && (
        <section className="mb-8">
          <div className="flex items-center justify-between"><Label>notifications</Label>
            {inbox.length > 1 && <button onClick={onAckAll} className="text-[11px] underline opacity-60 hover:opacity-100">Acknowledge all</button>}
          </div>
          <ul className="space-y-2">
            {inbox.map(n => (
              <li key={n.uuid} className={`rounded border px-3 py-2 ${n.kind === 'system_health' ? 'border-red-500/50 bg-red-500/10' : 'border-emerald-500/20 bg-white/[0.03]'}`}>
                <p className="text-sm">{n.body}</p>
                <div className="mt-1 flex items-center justify-between gap-3">
                  <p className="font-mono text-[10px] opacity-45">{n.title} · {ago(n.createdAt)}</p>
                  <span className="flex gap-3">
                    {n.url && <button onClick={() => { onAck(n.uuid); onOpenLink(n.url!); }} className="text-[11px] underline opacity-80 hover:opacity-100">Open</button>}
                    <button onClick={() => onAck(n.uuid)} className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200">Acknowledge</button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {proposals.length > 0 && (
        <section className="mb-8">
          <Label>to approve</Label>
          <ul className="space-y-3">
            {proposals.map(a => (
              <li key={a.uuid}>
                <ActionProposal action={a} busy={actions.busyUuid === a.uuid}
                  onConfirm={() => void actions.confirm(a.uuid)} onDecline={() => void actions.decline(a.uuid)} onDismiss={() => actions.dismiss(a.uuid)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {recent.length > 0 && (
        <section>
          <Label>acknowledged this week</Label>
          <ul className="space-y-1">
            {recent.map(n => <li key={n.uuid} className="text-xs opacity-50">{n.body} <span className="font-mono text-[10px]">· {ago(n.createdAt)}</span></li>)}
          </ul>
        </section>
      )}
    </Drawer>
  );
}
