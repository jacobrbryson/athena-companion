import type { BpDraft, BpHistory, BpSitting, BpSlot, BpWeekState, LabHistory, LabMarker, LabPage, LabReport, LabReportDraft, LabResult, LabRowDraft } from '../src/api/healthRecords';

/** Made-up blood pressure and labs for dev:mock. mock_bp='[]' / mock_labs='[]' preview the empty cards. A scan answers with a page that needs a look. */

type Fail = (status: number, message: string) => never;
const add = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const mean = (v: number[]) => Math.round(v.reduce((a, b) => a + b, 0) / v.length);

function sittings(today: string): BpDraftRow[] {
  const stored = localStorage.getItem('mock_bp');
  if (stored) return JSON.parse(stored);
  return [0, 1, 2, 4, 6, 9, 13, 16, 20, 21, 22, 27, 33, 40, 48, 55, 63, 70, 71, 73, 82, 95, 120].map((ago, i) => ({
    uuid: `bp-${ago}`, taken_on: add(today, -ago), taken_time: i % 3 ? '07:15' : '20:40', arm: null, notes: ago === 40 ? 'At the doctor’s' : null, source: 'manual',
    readings: Array.from({ length: i % 2 ? 2 : 1 }, (_, n) => ({ systolic: 117 + ((ago * 7) % 13) + Math.round(ago / 12) - n * 2, diastolic: 74 + ((ago * 5) % 9), pulse: 56 + (ago % 9) })),
  }));
}
type BpDraftRow = BpDraft & { uuid: string; source: string };

const M = (id: string, name: string, group: string, ...units: string[]): LabMarker => ({ id, name, group, unit: units[0], units });
// The real catalog (core_api services/labMarkers.js).
const MARKERS: LabMarker[] = [
  M('apob', 'ApoB', 'arteries', 'mg/dL', 'g/L'), M('lpa_nmol', 'Lp(a), particles', 'arteries', 'nmol/L'), M('lpa_mg', 'Lp(a), mass', 'arteries', 'mg/dL'), M('ldl', 'LDL (calculated)', 'arteries', 'mg/dL', 'mmol/L'), M('ldl_direct', 'LDL (direct)', 'arteries', 'mg/dL', 'mmol/L'), M('hdl', 'HDL', 'arteries', 'mg/dL', 'mmol/L'), M('non_hdl', 'Non-HDL cholesterol', 'arteries', 'mg/dL', 'mmol/L'), M('total_cholesterol', 'Total cholesterol', 'arteries', 'mg/dL', 'mmol/L'), M('triglycerides', 'Triglycerides', 'arteries', 'mg/dL', 'mmol/L'), M('vldl', 'VLDL', 'arteries', 'mg/dL', 'mmol/L'), M('chol_hdl_ratio', 'Cholesterol/HDL ratio', 'arteries', ''), M('hs_crp', 'hs-CRP', 'arteries', 'mg/L', 'mg/dL'),
  M('a1c', 'A1c', 'metabolism', '%', 'mmol/mol'), M('glucose', 'Glucose', 'metabolism', 'mg/dL', 'mmol/L'), M('insulin', 'Insulin', 'metabolism', 'uIU/mL', 'mIU/L', 'uU/mL'), M('uric_acid', 'Uric acid', 'metabolism', 'mg/dL', 'umol/L'),
  M('creatinine', 'Creatinine', 'kidney', 'mg/dL', 'umol/L'), M('egfr', 'eGFR', 'kidney', 'mL/min/1.73m2', 'mL/min'), M('cystatin_c', 'Cystatin C', 'kidney', 'mg/L'), M('bun', 'BUN', 'kidney', 'mg/dL', 'mmol/L'), M('bun_creatinine_ratio', 'BUN/creatinine ratio', 'kidney', ''), M('uacr', 'Urine albumin/creatinine', 'kidney', 'mg/g', 'mcg/mg', 'mg/mmol'),
  M('alt', 'ALT', 'liver', 'U/L', 'IU/L'), M('ast', 'AST', 'liver', 'U/L', 'IU/L'), M('ggt', 'GGT', 'liver', 'U/L', 'IU/L'), M('alp', 'ALP', 'liver', 'U/L', 'IU/L'), M('bilirubin', 'Bilirubin', 'liver', 'mg/dL', 'umol/L'), M('albumin', 'Albumin', 'liver', 'g/dL', 'g/L'), M('total_protein', 'Total protein', 'liver', 'g/dL', 'g/L'), M('globulin', 'Globulin', 'liver', 'g/dL', 'g/L'), M('ag_ratio', 'Albumin/globulin ratio', 'liver', ''),
  M('hemoglobin', 'Hemoglobin', 'blood', 'g/dL', 'g/L'), M('hematocrit', 'Hematocrit', 'blood', '%', 'L/L'), M('wbc', 'White blood cells', 'blood', 'K/uL', 'cells/uL'), M('platelets', 'Platelets', 'blood', 'K/uL', 'cells/uL'), M('mcv', 'MCV', 'blood', 'fL'), M('rdw', 'RDW', 'blood', '%'),
  M('tsh', 'TSH', 'other', 'uIU/mL', 'mIU/L', 'uU/mL', 'mU/L'), M('free_t4', 'Free T4', 'other', 'ng/dL', 'pmol/L'), M('vitamin_d', 'Vitamin D', 'other', 'ng/mL', 'nmol/L'), M('b12', 'Vitamin B12', 'other', 'pg/mL', 'pmol/L'), M('ferritin', 'Ferritin', 'other', 'ng/mL', 'ug/L'), M('sodium', 'Sodium', 'other', 'mmol/L', 'mEq/L'), M('potassium', 'Potassium', 'other', 'mmol/L', 'mEq/L'), M('chloride', 'Chloride', 'other', 'mmol/L', 'mEq/L'), M('co2', 'CO2', 'other', 'mmol/L', 'mEq/L'), M('calcium', 'Calcium', 'other', 'mg/dL', 'mmol/L'), M('testosterone', 'Testosterone', 'other', 'ng/dL', 'nmol/L'),
];
const GROUPS = [{ id: 'arteries', name: 'Arteries' }, { id: 'metabolism', name: 'Metabolism' }, { id: 'kidney', name: 'Kidney' }, { id: 'liver', name: 'Liver' }, { id: 'blood', name: 'Blood' }, { id: 'other', name: 'Other' }];
let n = 0;
function resultOf(r: LabRowDraft): LabResult {
  const m = MARKERS.find(x => x.id === r.marker);
  const v = /^([<>])?\s*([\d.]+)$/.exec(r.value)!;
  const both = /^([\d.]+)-([\d.]+)$/.exec(r.range), one = /^([<>])([\d.]+)$/.exec(r.range);
  const low = both ? Number(both[1]) : one?.[1] === '>' ? Number(one[2]) : null, high = both ? Number(both[2]) : one?.[1] === '<' ? Number(one[2]) : null;
  const value = Number(v[2]);
  return { uuid: `lr-${++n}`, marker: m?.id ?? null, name: m?.name ?? r.name, printed_name: r.name, comparator: v[1] ?? null, value, unit: r.unit || null, ref_low: low, ref_high: high, flag: r.flag || null,
    printed_value: r.value, printed_unit: r.unit || null, printed_range: r.range || null, status: low == null && high == null ? null : high != null && value > high ? 'high' : low != null && value < low ? 'low' : 'in' };
}
const row = (marker: string | null, name: string, value: string, unit: string, range = '', flag = ''): LabRowDraft => ({ marker, name, value, unit, range, flag });
function reports(today: string): LabReport[] {
  const stored = localStorage.getItem('mock_labs');
  if (stored) return JSON.parse(stored);
  const one = (ago: number, lab: string, hours: number | null, rows: LabRowDraft[]): LabReport => ({ uuid: `lab-${ago}`, collected_on: add(today, -ago), lab_name: lab, fasting: hours == null ? null : hours >= 8, fasting_hours: hours, notes: null, source: 'photo', results: rows.map(resultOf) });
  return [
    one(30, 'Riverside Family Clinic', 10, [row('apob', 'Apo B', '104', 'mg/dL', '<90', 'H'), row('ldl_direct', 'LDL Direct', '131', 'mg/dL', '0-100', 'H'), row('hdl', 'HDL', '58', 'mg/dL', '>40'), row('chol_hdl_ratio', 'Chol/HDL', '3.5', '', '0.0-5.0'), row('hs_crp', 'hs-CRP', '<0.3', 'mg/L', '0-3'), row('a1c', 'HbA1c', '5.4', '%', '4.0-5.6'), row('glucose', 'Gluc', '91', 'mg/dL', '74-99'), row('egfr', 'eGFR', '>90', 'mL/min/1.73m2', '>60'), row('alt', 'ALT', '58', 'U/L', '10-49', 'H'),
      row('bun', 'BUN', '14', 'mg/dL', '9-23'), row('creatinine', 'Creat', '0.98', 'mg/dL', '0.70-1.30'), row('sodium', 'NA', '139', 'mmol/L', '136-145'), row('potassium', 'K', '4.3', 'mmol/L', '3.5-5.1'), row('chloride', 'CL', '101', 'mmol/L', '98-107'), row('co2', 'CO2', '27', 'mmol/L', '20-31'), row('calcium', 'Ca', '9.6', 'mg/dL', '8.3-10.6'), row('albumin', 'Alb', '4.4', 'g/dL', '3.2-4.8'), row('ast', 'AST', '26', 'U/L', '0-34'), row('alp', 'ALP', '61', 'U/L', '46-116'), row('triglycerides', 'Trig', '88', 'mg/dL', '0-150'), row('total_cholesterol', 'Chol', '208', 'mg/dL', '<201', 'H'), row(null, 'Zinc', '84', 'ug/dL', '60-120')]),
    one(395, 'Riverside Family Clinic', null, [row('ldl_direct', 'LDL Direct', '142', 'mg/dL', '0-100', 'H'), row('hdl', 'HDL', '55', 'mg/dL', '>40'), row('hs_crp', 'hs-CRP', '0.6', 'mg/L', '0-3'), row('a1c', 'HbA1c', '5.2', '%', '4.0-5.6'), row('glucose', 'Gluc', '94', 'mg/dL', '74-99'), row('alt', 'ALT', '41', 'U/L', '7-55')]),
    one(560, 'Quarry Lab', null, [row('ldl_direct', 'LDL Direct', '138', 'mg/dL', '0-130', 'H'), row('a1c', 'HbA1c', '5.5', '%', '4.0-5.6')]),
  ];
}

/** mock_bp_week holds { starts_on, morning, evening }. An earlier starts_on previews a week under way, or a finished one. */
function mockWeek(method: string, body: any, today: string, rows: BpDraftRow[]): BpWeekState | { ok: true } {
  if (method === 'DELETE') { localStorage.removeItem('mock_bp_week'); return { ok: true }; }
  const now = new Date().toTimeString().slice(0, 5), mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const stored = JSON.parse(localStorage.getItem('mock_bp_week') || 'null');
  const running = stored && add(stored.starts_on, 6) >= today;
  if (method === 'POST') localStorage.setItem('mock_bp_week', JSON.stringify({ starts_on: running ? stored.starts_on : now < '14:00' ? today : add(today, 1), morning: body.morning, evening: body.evening }));
  const w = JSON.parse(localStorage.getItem('mock_bp_week') || 'null');
  const reminders = !localStorage.getItem('mock_no_push');
  if (!w) return { week: null, reminders };
  const partOf = (t: string) => (mins(t) < (mins(w.morning) + mins(w.evening)) / 2 ? 'morning' : 'evening');
  const inside = rows.filter(r => r.taken_on >= w.starts_on && r.taken_on <= add(w.starts_on, 6) && r.taken_time);
  const avg = (list: BpDraftRow[]) => (list.length ? { systolic: mean(list.map(r => mean(r.readings.map(x => x.systolic)))), diastolic: mean(list.map(r => mean(r.readings.map(x => x.diastolic)))), pulse: 60, sittings: list.length } : null);
  const slots = Array.from({ length: 7 }, (_, d) => add(w.starts_on, d)).flatMap(date => (['morning', 'evening'] as const).map((part): BpSlot => {
    const a = avg(inside.filter(r => r.taken_on === date && partOf(r.taken_time!) === part));
    const passed = date < today || (date === today && part === 'morning' && partOf(now) === 'evening');
    return { date, part, at: '', status: a ? 'done' : passed ? 'missed' : date === today && now >= w[part] ? 'due' : 'upcoming', systolic: a?.systolic ?? null, diastolic: a?.diastolic ?? null };
  }));
  const finished = today > add(w.starts_on, 6) || slots[13].status === 'done', all = avg(inside), days = new Set(inside.map(r => r.taken_on)).size;
  return { reminders, week: { uuid: 'week', ...w, ends_on: add(w.starts_on, 6), today, day: Math.round((Date.parse(today) - Date.parse(w.starts_on)) / 86400000) + 1, slots, done: slots.filter(s => s.status === 'done').length, finished,
    next: finished ? null : slots.find(s => s.status === 'due' || s.status === 'upcoming') ?? null,
    report: finished ? { week: { days, sittings: inside.length, needed: 3, systolic: days < 3 ? null : all!.systolic, diastolic: days < 3 ? null : all!.diastolic, category: days < 3 ? null : all!.systolic >= 130 || all!.diastolic >= 80 ? 'stage1' : all!.systolic >= 120 ? 'elevated' : 'normal' }, overall: all, morning: avg(inside.filter(r => partOf(r.taken_time!) === 'morning')), evening: avg(inside.filter(r => partOf(r.taken_time!) === 'evening')) } : null } };
}

export function mockHealthRecords(p: string, method: string, body: any, today: string, fail: Fail): unknown {
  const uuid = decodeURIComponent(p.split('/')[6] || '');
  if (p.startsWith('/api/v1/dashboard/health/blood-pressure')) {
    const rows = sittings(today);
    if (uuid === 'week') return mockWeek(method, body, today, rows);
    const keep = (next: BpDraftRow[]) => localStorage.setItem('mock_bp', JSON.stringify(next));
    const shape = (s: BpDraftRow): BpSitting => ({ ...s, systolic: mean(s.readings.map(r => r.systolic)), diastolic: mean(s.readings.map(r => r.diastolic)), pulse: s.readings[0].pulse, average: null });
    if (method === 'GET') {
      const all = rows.map(shape).sort((a, b) => `${b.taken_on}${b.taken_time}`.localeCompare(`${a.taken_on}${a.taken_time}`));
      const week = (end: string) => {
        const inside = all.filter(s => s.taken_on <= end && s.taken_on >= add(end, -6)), days = new Set(inside.map(s => s.taken_on)).size;
        const [systolic, diastolic] = days < 3 ? [null, null] : [mean(inside.map(s => s.systolic)), mean(inside.map(s => s.diastolic))];
        return { days, sittings: inside.length, needed: 3, systolic, diastolic, category: systolic == null ? null : systolic >= 140 || diastolic! >= 90 ? 'stage2' : systolic >= 130 || diastolic! >= 80 ? 'stage1' : systolic >= 120 ? 'elevated' : 'normal' } as BpHistory['week'];
      };
      return { today, from: add(today, -365), week: week(today), sittings: all.map(s => { const w = week(s.taken_on); return { ...s, average: w.systolic == null ? null : { systolic: w.systolic, diastolic: w.diastolic! } }; }) };
    }
    if (method === 'DELETE') { keep(rows.filter(r => r.uuid !== uuid)); return { ok: true }; }
    for (const r of body.readings) if (!(r.systolic > r.diastolic)) fail(400, 'The top number has to be higher than the bottom one.');
    const saved: BpDraftRow = { ...body, uuid: uuid || `bp-${Date.now()}`, source: 'manual' };
    keep([...rows.filter(r => r.uuid !== saved.uuid), saved]);
    const high = body.readings.some((r: { systolic: number; diastolic: number }) => r.systolic >= 180 || r.diastolic >= 120);
    return { sitting: shape(saved), warning: high ? "That's very high. Rest for a minute and measure again. If it's still this high, contact your doctor today. Call 911 now if you have chest pain, shortness of breath, back pain, numbness or weakness, a change in vision, or trouble speaking." : null };
  }
  const all = reports(today);
  const keep = (next: LabReport[]) => localStorage.setItem('mock_labs', JSON.stringify(next.sort((a, b) => b.collected_on.localeCompare(a.collected_on))));
  if (method === 'GET') return { groups: GROUPS, markers: MARKERS, reports: all, recheck_on: localStorage.getItem('mock_recheck') } satisfies LabHistory;
  if (uuid === 'recheck') { if (body.recheck_on) localStorage.setItem('mock_recheck', body.recheck_on); else localStorage.removeItem('mock_recheck'); return { recheck_on: body.recheck_on }; }
  if (uuid === 'scan') return new Promise<LabPage>(done => setTimeout(() => done({
    collected_on: today, lab_name: 'Riverside Family Clinic', accession: 'A-1', fasting_hours: 8, fasting: null, other_name: localStorage.getItem('mock_lab_name'),
    results: [
      { ...row('apob', 'Apo B', '96', 'mg/dL', '<90', 'H'), problems: [] }, { ...row('hdl', 'HDL', '61', 'mg/dL', '>40'), problems: [] }, { ...row('chol_hdl_ratio', 'Chol/HDL', '3.4', '', '0.0-5.0'), problems: [] },
      { ...row('potassium', 'K', '48', 'mmol/L', '3.5-5.1'), problems: [{ field: 'value', reason: '48 would be very unusual for Potassium. Check the decimal point and the unit.', must: false }] },
      { ...row('alt', 'ALT', '35', '', '10-49'), problems: [{ field: 'unit', reason: 'The unit is missing.', must: true }] },
      { ...row('glucose', 'Glucose', '93', 'mg/dL', '74-99'), problems: [] }, { ...row(null, 'Selenium', '120', 'ug/L'), problems: [] },
    ],
  }), 700));
  if (method === 'DELETE') { localStorage.setItem('mock_lab_gone', JSON.stringify(all.find(r => r.uuid === uuid))); keep(all.filter(r => r.uuid !== uuid)); return { ok: true }; }
  if (p.endsWith('/restore')) { keep([...all, JSON.parse(localStorage.getItem('mock_lab_gone')!)]); return { ok: true }; }
  const draft = body as LabReportDraft;
  const bad = draft.results.flatMap((r, index) => (/^[<>]?\s*[\d.]+$/.test(r.value) ? [] : [{ index, problems: [{ field: 'value', reason: "That isn't a number I can keep.", must: true }] }]));
  if (bad.length) throw Object.assign(new Error('Some results need a look before I save them.'), { status: 422, body: { rows: bad } });
  const saved: LabReport = { uuid: uuid || `lab-${Date.now()}`, collected_on: draft.collected_on, lab_name: draft.lab_name, fasting: draft.fasting, fasting_hours: draft.fasting_hours, notes: draft.notes, source: 'photo', results: draft.results.map(resultOf) };
  keep([...all.filter(r => r.uuid !== saved.uuid), saved]);
  return { uuid: saved.uuid };
}
