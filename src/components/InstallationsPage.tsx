import { useEffect, useState, type ReactNode } from 'react';
import { installationsApi, LINK_LASTS_MS, type Installation } from '../api/installations';
import { devicesApi } from '../api/companion';
import { Panel, SectionPage, useSystemRead, type SectionContext } from './Dashboard';
import { ago } from './Drawer';
import { Stat } from './SectionMetric';
import './models.css';
import './installations.css';

/**
 * System → Installations: everywhere Athena is installed, what version each
 * one runs, how it is and when it last checked in. Read-only. Someone else's
 * install shows its last check-in in whole days, because the server sends no
 * time for it: this page looks after the software, not the person.
 */

const KIND: Record<Installation['kind'], string> = { phone: 'Phone or tablet', car: 'Car', pc: 'Windows PC', home: 'Home computer', server: 'Cloud' };
const HEALTH = { ok: { word: 'Healthy', tone: 'good' }, attention: { word: 'Needs a look', tone: 'warn' }, quiet: { word: 'Not heard from', tone: 'idle' } } as const;
const VERSION = { current: { word: 'Up to date', tone: 'good' }, behind: { word: 'Update available', tone: 'warn' }, unknown: null } as const;

function lastCheckIn(i: Installation) {
  if (i.lastCheckInAt) return ago(i.lastCheckInAt);
  if (i.lastCheckInDays === null) return 'Never';
  return i.lastCheckInDays === 0 ? 'In the last day' : `${i.lastCheckInDays} day${i.lastCheckInDays === 1 ? '' : 's'} ago`;
}

function Row({ install: i }: { install: Installation }) {
  const [unlink, setUnlink] = useState<'no' | 'ask' | 'busy' | 'done' | 'failed'>('no');
  async function go() {
    setUnlink('busy');
    try { await devicesApi.revoke(i.id); setUnlink('done'); } catch { setUnlink('failed'); }
  }
  const health = HEALTH[i.health.status];
  const version = VERSION[i.versionStatus];
  return <li className="ins-row">
    <div className="ins-name"><strong>{i.name}</strong><small>{KIND[i.kind]}{i.mine ? ' · Yours' : i.person ? ` · ${i.person}` : ''}</small>
      {i.canUnlink && (unlink === 'done' ? <small role="status">Unlinked. It stops using your account within a minute.</small>
        : unlink === 'ask' || unlink === 'busy' ? <small>It keeps working offline. <button className="source-fix" disabled={unlink === 'busy'} onClick={() => void go()}>Unlink</button> <button className="source-fix" onClick={() => setUnlink('no')}>Keep</button></small>
          : <><button className="source-fix" onClick={() => setUnlink('ask')}>Unlink this PC</button>{unlink === 'failed' && <small role="alert">That didn’t work. Please try again.</small>}</>)}
    </div>
    <dl>
      <div><dt>Health</dt><dd><span className={`mdl-badge mdl-${health.tone}`}>{health.word}</span><small>{i.health.detail}</small></dd></div>
      <div><dt>Version</dt><dd>{version && <span className={`mdl-badge mdl-${version.tone}`}>{version.word}</span>}<small>{i.version || 'Not reported'}</small></dd></div>
      <div><dt>Last check-in</dt><dd>{lastCheckIn(i)}</dd></div>
    </dl>
  </li>;
}

/** Offline Athena on a kid's own PC. The link carries only the setup file. */
function KidsPc() {
  const { data, error } = useSystemRead(installationsApi.windows);
  const [link, setLink] = useState<{ url: string; until: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // An expired link would open an error page, so it goes away on time.
  useEffect(() => {
    if (!link) return;
    const timer = window.setTimeout(() => { setLink(null); setNote('That link has expired. Get a new one.'); }, Math.max(0, link.until - Date.now()));
    return () => window.clearTimeout(timer);
  }, [link]);

  async function get() {
    setBusy(true); setNote(null);
    try {
      const made = await installationsApi.windowsLink();
      setLink({ url: made.url, until: Date.now() + LINK_LASTS_MS });
    } catch (e) {
      setNote((e as Error).message || 'Couldn’t make a download link. Please retry.');
    } finally { setBusy(false); }
  }

  async function copy(url: string) {
    try { await navigator.clipboard.writeText(url); setNote('Copied. Send it to the PC and open it there.'); }
    catch { setNote('Couldn’t copy. Open this page on the PC instead.'); }
  }

  return <Panel title="Install on a Windows PC" note={data?.available ? `version ${data.versionName}` : undefined} wide>
    <p className="ins-about">I can live on your own PC or your child’s and work with no internet. On any recent PC I look things up in an encyclopedia kept there. On a stronger one I also chat, tell stories and help with homework. Chats stay on that PC until you link it to a Google account. Once it’s linked and online, I’m the same Athena there as here.</p>
    {error ? <p className="dashboard-empty" role="status">{error}</p>
      : !data ? <p className="source-note">Checking…</p>
        : !data.available ? <p className="dashboard-empty" role="status">The setup file hasn’t been published yet.</p>
          : <>
            <ul className="ins-steps">
              <li>Setup checks the PC and offers only what it can run. Chatting needs an NVIDIA graphics card with 8 GB or more, 12 GB of memory and about 13 GB of free space. The encyclopedia alone needs about 3 GB of free space.</li>
              <li>For a child, the Windows account must be a standard one, not an administrator.</li>
              <li>Windows will say it doesn’t recognize the file. Choose <strong>More info</strong>, then <strong>Run anyway</strong>, and enter your administrator password.</li>
              <li>Setup downloads 1.2 GB for the encyclopedia, or 7.6 GB with chatting. After that I need no internet there. For a PC with no internet, open setup on this one and choose <strong>Make a USB copy</strong>.</li>
              <li>To link it, open me on that PC and choose <strong>Go online</strong>.</li>
            </ul>
            {link
              ? <div className="ins-get"><a className="ins-button" href={link.url}>Download setup</a><button className="ins-button ins-quiet" onClick={() => void copy(link.url)}>Copy link</button><small>Works for 15 minutes.</small></div>
              : <div className="ins-get"><button className="ins-button" disabled={busy} onClick={() => void get()}>{busy ? 'Preparing…' : 'Get the setup file'}</button></div>}
          </>}
    {note && <p className="source-note" role="status">{note}</p>}
  </Panel>;
}

export function InstallationsPage({ ctx, tabs }: { ctx: SectionContext; tabs?: ReactNode }) {
  const { data, loading, error } = useSystemRead(installationsApi.list);
  const count = (test: (i: Installation) => boolean) => data ? data.installs.filter(test).length : loading ? '…' : '—';
  const attention = count(i => i.health.status === 'attention');
  const behind = count(i => i.versionStatus === 'behind');
  const noVersion = data?.installs.some(i => (i.kind === 'phone' || i.kind === 'car') && !i.version);

  return <SectionPage ctx={ctx} tabs={tabs}
    eyebrow="WHERE I RUN" title="Installations"
    blurb="Everywhere I’m installed, which version each one has, how it’s doing and when it last checked in."
    ask="Where are you installed, and does anything need an update?"
    stats={<>
      <Stat label="Installed" value={count(() => true)} note="places I’m running" />
      <Stat label="Need a look" value={attention} note={attention === 0 ? 'nothing reported wrong' : 'see the list below'} tone={attention === 0 ? 'good' : data ? 'ok' : 'idle'} />
      <Stat label="Updates" value={behind} note="behind the latest app" tone={data && behind !== 0 ? 'ok' : 'idle'} />
      <Stat label="Not heard from" value={count(i => i.health.status === 'quiet')} note="often just switched off" />
    </>}
  >
    <Panel title="All installations" note={data?.latestAndroid ? `latest Android app ${data.latestAndroid.versionName}` : undefined} wide>
      {error ? <p className="dashboard-empty" role="status">{error}</p>
        : !data ? <p className="source-note">Checking…</p>
          : <ul className="ins-list">{data.installs.map(i => <Row key={i.id} install={i} />)}</ul>}
      {data && data.unavailable.length > 0 && <p className="dashboard-empty" role="status">Couldn’t read: {data.unavailable.join(', ')}.</p>}
      {noVersion && <p className="source-note">Android apps report their version from the next app update on. Until then it says “Not reported”.</p>}
      {data?.owner && <p className="source-note">For your family’s devices you see the day of the last check-in, not the time.</p>}
      <button className="source-fix" onClick={() => ctx.onPanel('devices')}>Install or remove a phone</button>
    </Panel>
    <KidsPc />
  </SectionPage>;
}
