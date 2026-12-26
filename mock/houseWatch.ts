/**
 * DEV-ONLY: the security stance, the check-in and heads-up alerts.
 *   localStorage.mock_stance = home | elevated | locked_up | lock_down
 *   localStorage.mock_heads_up = off | on | orange (on, with an open situation)
 */
type Json = Record<string, unknown>;
const NAMES: Record<string, string> = { home: 'Home', elevated: 'Elevated', locked_up: 'Locked Up', lock_down: 'LOCK DOWN' };
const ORDER = Object.keys(NAMES);
const EFFECTS: Record<string, string[]> = {
  home: ['Alerts and checks go back to how they normally are'],
  elevated: ['Tell you about every unknown person or vehicle on camera', 'Tell you if a camera, a thermostat or the camera connection goes offline', 'Check the garage once now'],
  locked_up: ['Tell you about every person, vehicle and motion on camera', 'Tell you if a camera, a thermostat or the camera connection goes offline', 'Tell you about every thermostat change I see', 'Check the garage now and recheck anything open', 'Record a short clip by itself of each unknown person'],
  lock_down: ['Everything Locked Up does', 'Record a short clip by itself of each person', "Ask everyone in the household to tap I'm safe or I need help"],
};
const NOTE = 'This does not disconnect the internet. Alerts still depend on it.';
const get = (k: string, d: string) => localStorage.getItem(k) || d;
let setAt: string | null = null;
let mine: string | null = null;
let declined: string[] = [];
let reaction: Json = {};

const card = (action_id: string, params: Json, summary: string) => ({
  uuid: crypto.randomUUID(), action_id, label: action_id, summary, rationale: null, params, status: 'pending', approval: null, reversible: true, result_ref: null, error: null,
  created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 9e5).toISOString(), executed_at: null,
});

/** What approving one of these does in the mock. */
export function mockHouseApprove(action: { action_id: string; params: unknown }) {
  const p = action.params as { stance?: string; heads_up?: string };
  if (action.action_id === 'set_security_stance') { localStorage.setItem('mock_stance', p.stance!); setAt = new Date().toISOString(); mine = null; }
  if (action.action_id === 'set_heads_up_alerts') localStorage.setItem('mock_heads_up', p.heads_up === 'on' ? 'orange' : 'off');
}

const checkin = (kid: boolean) => get('mock_stance', 'home') !== 'lock_down' ? null : {
  uuid: '00000000-0000-4000-8000-0000000000c1', kind: 'lock_down', openedAt: new Date().toISOString(), mine,
  people: [{ name: kid ? 'Thomas' : 'Ross', me: true, status: mine, at: null }, ...(kid ? [] : [{ name: 'Thomas', me: false, status: 'safe', at: null }, { name: 'Skylar', me: false, status: null, at: null }])],
};
const headsUp = () => {
  const mode = get('mock_heads_up', 'off');
  const in6 = new Date(Date.now() + 6 * 36e5).toISOString();
  return {
    enabled: mode !== 'off', notifications: mode === 'off' ? false : true,
    situation: mode !== 'orange' ? null : {
      uuid: '00000000-0000-4000-8000-0000000000e1', level: 'orange', text: '', reasons: ['Ice Storm Warning from 9 PM', 'Wake County posted "County roads closed after 8 PM" (2:10 PM)', 'BMW X5 is at 18% gas'],
      links: [{ label: 'Wake County posted "County roads closed after 8 PM"', url: 'https://example.gov/roads' }], unchecked: ['911 calls'], deadline: in6,
      steps: [{ id: 'fuel', label: 'Fill up the car', url: '/properties' }, { id: 'nearby', label: "See what's nearby", url: '/community' }, { id: 'grocery', label: 'Check the pantry and grocery list', url: '/family/provisions' }],
      gotIt: false, muted: false, feedback: null, openedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...reaction,
    },
    offer: mode === 'off' && !declined.includes('heads') ? { reasons: [], text: 'Ice Storm Warning from 9 PM. BMW X5 is at 18% gas. Together, that would have been a heads-up. Want me to send these from now on?' } : null,
  };
};

/** undefined = not one of ours. `add` puts the card where /actions/:uuid/confirm finds it. */
export function mockHouseWatch(method: string, p: string, body: Json | undefined, add: (a: ReturnType<typeof card>) => void): unknown {
  const stance = get('mock_stance', 'home');
  const base = '/api/v1/projects/property/security/stance';
  const propose = (a: ReturnType<typeof card>) => { add(a); return { action: a }; };
  if (method === 'GET' && p === base) return {
    stance, setAt: stance === 'home' ? null : setAt || new Date(Date.now() - 36e5).toISOString(), setBy: 'Ross', reason: null, plannedEnd: null, owner: true, note: NOTE,
    options: ORDER.map(id => ({ id, name: NAMES[id], effects: EFFECTS[id], allowed: true, why: null, needsSignIn: stance === 'lock_down' && id !== 'lock_down' })),
    history: [{ from: 'locked_up', to: 'home', reason: null, at: new Date(Date.now() - 6 * 864e5).toISOString(), by: 'Ross' }],
  };
  if (p === `${base}/propose`) {
    const to = String(body?.stance);
    return propose(card('set_security_stance', { stance: to, from: stance }, `Switch the house from ${NAMES[stance]} to ${NAMES[to]}. ${EFFECTS[to].join('; ')}.${to === 'home' ? '' : ` ${NOTE}`}`));
  }
  if (p === `${base}/not-now`) { declined.push('stance'); return null; }
  if (p === '/api/v1/dashboard/security-stance') {
    const kid = localStorage.getItem('mock_kid') === 'true';
    return {
      stance: kid ? null : { id: stance, name: NAMES[stance], since: setAt || new Date(Date.now() - 36e5).toISOString(), plannedEnd: null, note: NOTE, canOpen: true },
      offer: kid || stance !== 'home' || declined.includes('stance') ? null : { key: 'trip:1', text: 'Your calendar has "Lake house" until Sunday, Dec 27. Is everyone out of the house?', choices: [{ stance: 'locked_up', label: "Everyone's out: Locked Up" }, { stance: 'elevated', label: "Someone's home: Elevated" }] },
      checkin: checkin(kid),
    };
  }
  if (/^\/api\/v1\/dashboard\/safety-checkins\/[^/]+\/reply$/.test(p)) { mine = String(body?.status); return { checkin: checkin(localStorage.getItem('mock_kid') === 'true') }; }
  if (method === 'GET' && p === '/api/v1/dashboard/heads-up') return headsUp();
  if (p === '/api/v1/dashboard/heads-up/propose') return propose(card('set_heads_up_alerts', { heads_up: body?.on ? 'on' : 'off' }, body?.on ? 'Turn on heads-up alerts: one message when separate warnings add up, updates when it changes, and one all-clear. Your other alerts stay as they are.' : 'Turn off heads-up alerts. Your other alerts stay as they are.'));
  if (p === '/api/v1/dashboard/heads-up/not-now') { declined.push('heads'); return null; }
  if (/^\/api\/v1\/dashboard\/heads-up\/[^/]+\/react$/.test(p)) {
    reaction = { ...reaction, ...(body?.reaction === 'got_it' ? { gotIt: true } : body?.reaction === 'mute' ? { muted: true } : { feedback: 'not_useful' }) };
    return headsUp();
  }
  return undefined;
}
