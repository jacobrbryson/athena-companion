import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { forgetPc, linkPcApi, pendingPc } from '../api/linkPc';

/**
 * Where a Windows PC sends an adult to link it. They type the code the PC shows, so a
 * link someone else sent them can't be approved by one press, and say who the PC is for.
 */
const box = 'w-full max-w-md rounded-xl border border-[#244453] bg-[#04161f] p-6 text-[#dcecf6]';
const button = 'min-h-11 rounded-lg border border-[#2b9ec4] bg-[#0a5d80] px-5 text-sm font-semibold text-white hover:bg-[#0c6f98] disabled:opacity-50';

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return <main className="flex min-h-dvh items-center justify-center bg-[#030e17] p-5">
    <div className={box}><h1 className="mb-3 text-xl font-semibold">{title}</h1><div className="grid gap-4 text-sm leading-relaxed text-[#b5ccd9]">{children}</div></div>
  </main>;
}

export function LinkPc() {
  const [pc] = useState(pendingPc);
  const { user, signOut } = useAuth();
  const [children, setChildren] = useState<{ uuid: string; name: string }[] | null>(null);
  const [who, setWho] = useState<string | null>(pc && !pc.forChild ? 'me' : null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; blocked?: boolean } | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!pc) return;
    linkPcApi.people().then((r) => setChildren(r.children))
      .catch((e: Error & { status?: number }) => setError(e.status === 403
        ? { text: 'A grown-up needs to do this. Sign out, then ask them to sign in with their own Google account.', blocked: true }
        : { text: 'Your family couldn’t be loaded. Reload this page to try again.', blocked: true }));
  }, [pc]);

  if (!pc) return <Shell title="Link a PC">
    <p>There’s no PC waiting here. On the PC, open Athena, choose <strong className="text-white">Go online</strong>, then <strong className="text-white">Open the sign-in page</strong>. A request lasts 10 minutes.</p>
    <a className="text-[#91f0ff] underline" href="/">Back to Athena</a>
  </Shell>;

  const child = children?.find((c) => c.uuid === who);
  if (done) return <Shell title={`${pc.name} is linked`}>
    <p role="status">Go back to Athena on the PC. It finishes within a few seconds.</p>
    <p>To unlink it later, open System, then Installations.</p>
    {pc.forChild
      ? <><p>You’re still signed in here. If this is your child’s PC, sign out before you hand it back.</p>
        <button className={button} onClick={() => void signOut()}>Sign out</button></>
      : <a className="text-[#91f0ff] underline" href="/">Open Athena here</a>}
  </Shell>;

  async function link(e: FormEvent) {
    e.preventDefault();
    if (!pc || !who) return;
    setBusy(true); setError(null);
    try {
      await linkPcApi.approve({ request: pc.request, code, name: pc.name, child: who === 'me' ? null : who });
      forgetPc(); setDone(true);
    } catch (err) {
      setError({ text: (err as Error).message || 'That didn’t work. Please try again.' });
    } finally { setBusy(false); }
  }

  const option = (id: string, label: string) => <label key={id} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-4 text-[#dcecf6] ${who === id ? 'border-[#2b9ec4] bg-[#0a3148]' : 'border-[#244453]'}`}>
    <input type="radio" name="who" checked={who === id} onChange={() => setWho(id)} /> {label}
  </label>;

  return <Shell title={`Link ${pc.name}?`}>
    <p>Signed in as {user?.email || 'you'}. Only go on if you opened this page from Athena on that PC.</p>
    {error?.blocked ? <><p role="alert" className="text-[#ffb4a8]">{error.text}</p><button className={button} onClick={() => void signOut()}>Sign out</button></>
      : !children ? <p>Checking…</p>
        : <form className="grid gap-4" onSubmit={(e) => void link(e)}>
          <fieldset className="grid gap-2"><legend className="mb-2 font-semibold text-[#dcecf6]">Who uses Athena on it?</legend>
            {!pc.forChild && option('me', 'Me')}
            {children.map((c) => option(c.uuid, c.name))}
            {pc.forChild && <p>{children.length ? 'It was set up for a child. To use it yourself, run setup there again and choose Me.' : 'It was set up for a child, but there’s no child in your family here yet. Add them in Athena first.'}</p>}
          </fieldset>
          {who === 'me' && <p>When it’s online, I’ll be the same Athena there as here. Chats and notes from that PC, older ones too, join your account, and a copy of your chats and what I remember about you is kept on that PC, encrypted.</p>}
          {child && <p>When it’s online, {child.name}’s chats and notes there, older ones too, go to Athena’s servers and are saved in {child.name}’s own account. {child.name} can forget the old ones first. A copy of what’s in the account is kept on that PC, encrypted. Nobody gets a report about it. If something serious comes up, I tell {child.name} to go to a grown-up. I don’t alert you.</p>}
          <label className="grid gap-2 font-semibold text-[#dcecf6]">Code shown on the PC
            <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12}
              className="h-12 rounded-lg border border-[#2a7596] bg-[#020b12] px-4 font-mono text-lg uppercase tracking-[0.2em] text-white" />
          </label>
          {error && <p role="alert" className="text-[#ffb4a8]">{error.text}</p>}
          <button className={button} disabled={busy || !who || code.replace(/[^a-z0-9]/gi, '').length !== 8}>{busy ? 'Linking…' : 'Link this PC'}</button>
        </form>}
  </Shell>;
}
