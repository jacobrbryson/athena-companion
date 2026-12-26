import type { PreventionItem, PreventionList } from '../src/api/healthRecords';

/** The prevention checklist for a made-up 41-year-old, one item of each kind of row. localStorage: mock_prv, mock_prv_new (not set up). */
type Row = Partial<PreventionItem>;
const base: PreventionItem = { id: '', kind: 'vaccine', group: 'todo', name: '', when: '', by: 'US Preventive Services Task Force', why: '', once: false, choices: null, had: false, done_on: null, due_on: null, from_records: false };
const ITEMS: PreventionItem[] = ([
  { id: 'tdap', name: 'Tetanus booster (Tdap or Td)', when: 'Every 10 years', by: 'CDC', why: 'Protects against tetanus and diphtheria. At least one should be Tdap, which adds whooping cough.', had: true, done_on: '2015-06-01', due_on: '2025-06-01', overdue: true },
  { id: 'flu', name: 'Flu shot', when: 'Every fall', by: 'American Academy of Family Physicians', why: 'Flu is one of the likeliest ways to a severe illness in any given year. The shot makes a bad case less likely.' },
  { id: 'hepb', name: 'Hepatitis B vaccine', when: 'One series, 2 to 4 doses', by: 'American Academy of Family Physicians', once: true, why: 'Hepatitis B can scar the liver and cause liver cancer. Many adults never had the series as children.' },
  { id: 'lpa', kind: 'screening', name: 'Lp(a) blood test', when: 'Once', by: 'American Heart Association', once: true, why: 'An inherited artery risk an ordinary cholesterol test doesn’t show. It barely changes, so once is enough.' },
  { id: 'hepc', kind: 'screening', name: 'Hepatitis C blood test', when: 'Once', once: true, why: 'It can damage the liver silently for years, and pills now cure it.' },
  { id: 'covid', group: 'ask', name: 'COVID-19 vaccine', when: 'Advice differs', by: 'Family physicians recommend it; others leave it to you and your doctor', why: 'It lowers the chance of severe illness. How much you gain depends on your age and health.' },
  { id: 'blood_pressure', group: 'done', kind: 'screening', name: 'Blood pressure check', when: 'Every year', had: true, from_records: true, done_on: '2026-11-05', due_on: '2027-11-05', why: 'High blood pressure damages arteries for years without symptoms.' },
  { id: 'hiv', group: 'done', kind: 'screening', name: 'HIV test', when: 'At least once', once: true, had: true, why: 'Recommended for every adult once, whatever their risk.' },
  { id: 'colon', group: 'later', kind: 'screening', name: 'Colon cancer screening', when: 'From 45 to 75', from_age: 45, from_year: 2030, choices: [{ id: 'colonoscopy', name: 'Colonoscopy' }, { id: 'stool_dna', name: 'Stool DNA test (Cologuard)' }, { id: 'stool', name: 'Yearly stool test (FIT)' }], why: 'It finds growths before they turn into cancer. Ask about starting earlier if a parent, brother or sister had colon cancer.' },
  { id: 'shingles', group: 'later', name: 'Shingles vaccine (Shingrix)', when: '2 doses at 50', by: 'CDC', once: true, from_age: 50, from_year: 2035, why: 'Shingles can leave nerve pain that lasts for months.' },
] as Row[]).map(r => ({ ...base, ...r }));
const ORDER = ['todo', 'ask', 'done', 'later', 'off'];

export function mockPrevention(p: string, method: string, body: any, today: string, fail: (status: number, message: string) => never): PreventionList {
  const kept: Record<string, Row> = JSON.parse(localStorage.getItem('mock_prv') || '{}');
  const id = p.split('/')[7] || '';
  if (p.endsWith('/setup')) {
    if (!body.birth_year && localStorage.getItem('mock_prv_new') === 'year') fail(400, 'Enter the year you were born, so I know which ones apply.');
    localStorage.removeItem('mock_prv_new');
  } else if (method === 'DELETE') { kept[id] = { group: 'todo', had: false, done_on: null, due_on: null, overdue: false, from_records: false }; }
  else if (method === 'PUT') {
    if (body.done_on && body.done_on > today) fail(400, "That day hasn't happened yet.");
    kept[id] = body.status === 'not_for_me' ? { group: 'off' } : { group: 'done', had: true, from_records: false, done_on: body.done_on, overdue: false, due_on: ITEMS.find(i => i.id === id)!.once ? null : `${Number(body.done_on.slice(0, 4)) + 1}${body.done_on.slice(4)}` };
  }
  localStorage.setItem('mock_prv', JSON.stringify(kept));
  const fresh = localStorage.getItem('mock_prv_new');
  return {
    today, needs_setup: !!fresh, setup: { screenings: fresh ? null : 'men', birth_year: null, knows_birthday: fresh !== 'year' },
    items: fresh ? [] : ITEMS.map(i => ({ ...i, ...kept[i.id] })).sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group)),
  };
}
