import { useState } from 'react';
import type { GroupVoice } from '../athena/liveConversation';

/**
 * Who is in a group conversation, above the message box. The letters come from
 * the voice matcher in this browser; names from people saying "I, …, consent
 * to my voice being recorded". Only a tap here makes a voice the owner's.
 */
export function GroupVoices({ voices, speaking, ownerName, onTap }: {
  voices: GroupVoice[];
  speaking: string | null | undefined;
  ownerName: string | null;
  onTap: (voice: string, change: { owner: true } | { child: boolean }) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const me = ownerName || 'you';
  const label = (v: GroupVoice) => (v.owner ? `${v.name || ownerName || 'You'} (you)` : v.name || `Voice ${v.voice}`);
  const state = (v: GroupVoice) => (v.owner ? 'saved as yours' : v.child ? 'child · not saved' : v.agreed ? 'agreed · saved' : 'not saved');
  const picked = voices.find((v) => v.voice === open);
  const ownerKnown = voices.some((v) => v.owner);
  return (
    <div className="border-t border-emerald-500/10 px-4 py-2 text-xs text-emerald-100/80">
      {!voices.length && <p className="opacity-70">Each voice she hears will show up here. To have your words kept, say: “I, your name, consent to my voice being recorded.”</p>}
      {!!voices.length && (
        <ul className="flex flex-wrap gap-2">
          {voices.map((v) => (
            <li key={v.voice}>
              <button type="button" aria-expanded={open === v.voice} onClick={() => setOpen(open === v.voice ? null : v.voice)}
                className={`rounded-full border px-3 py-1.5 text-left ${speaking === v.voice ? 'border-emerald-300 bg-emerald-500/20' : 'border-emerald-500/30 hover:bg-emerald-500/10'}`}>
                <span className="font-medium text-emerald-50">{label(v)}</span>
                <span className="ml-2 opacity-60">{state(v)}</span>
              </button>
            </li>
          ))}
          {speaking === null && <li className="self-center opacity-60">Not sure who that was</li>}
        </ul>
      )}
      {picked && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {!picked.owner && (
            <button type="button" onClick={() => { onTap(picked.voice, { owner: true }); setOpen(null); }}
              className="rounded-lg border border-emerald-500/40 px-3 py-1.5 hover:bg-emerald-500/10">That’s me{ownerName ? ` (${ownerName})` : ''}</button>
          )}
          {!picked.owner && (
            <button type="button" onClick={() => { onTap(picked.voice, { child: !picked.child }); setOpen(null); }}
              className="rounded-lg border border-emerald-500/40 px-3 py-1.5 hover:bg-emerald-500/10">{picked.child ? 'Not a child' : 'This is a child'}</button>
          )}
          {!picked.owner && !picked.agreed && !picked.child && <span className="opacity-70">To have their words kept, they say: “I, their name, consent to my voice being recorded.”</span>}
          {picked.owner && <span className="opacity-70">Your words are saved, and she can look up your things when you ask.</span>}
        </div>
      )}
      {!!voices.length && !ownerKnown && !picked && <p className="mt-1.5 opacity-70">Tap your own voice and choose “That’s me”. Until then nothing {me} {ownerName ? 'says' : 'say'} is saved.</p>}
    </div>
  );
}
