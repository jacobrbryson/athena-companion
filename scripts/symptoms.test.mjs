import test from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, agoWords, byDay, daysOf, monthCells, quickKinds, totalsOf } from '../src/components/symptomMath.ts';

const e = (kind, started_on, ended_on, severity = null, name = kind) => ({ uuid: `${kind}-${started_on}`, kind, name, label: null, severity, started_on, ended_on, started_time: null, ended_time: null, ongoing: ended_on == null, notes: null, source: 'manual' });

test('one still going runs to today, and a window cuts both ends', () => {
  assert.deepEqual(daysOf(e('sinus', '2026-12-10', null), '2026-12-01', '2026-12-12'), ['2026-12-10', '2026-12-11', '2026-12-12']);
  assert.deepEqual(daysOf(e('sinus', '2026-11-28', '2026-12-02'), '2026-12-01', '2026-12-12'), ['2026-12-01', '2026-12-02']);
  assert.deepEqual(daysOf(e('sinus', '2026-11-01', '2026-11-02'), '2026-12-01', '2026-12-12'), []);
  // Across the autumn clock change, still one day each.
  assert.equal(daysOf(e('sinus', '2026-10-30', '2026-11-03'), '2026-10-01', '2026-12-12').length, 5);
});

test('a day takes its worst rating, and stays unrated when nothing was', () => {
  const days = byDay([e('headache', '2026-12-05', '2026-12-05', 2), e('sinus', '2026-12-04', '2026-12-05', 4), e('rash', '2026-12-07', '2026-12-07')], '2026-12-01', '2026-12-12');
  assert.equal(days.get('2026-12-05').worst, 4);
  assert.equal(days.get('2026-12-05').entries.length, 2);
  assert.equal(days.get('2026-12-07').worst, null);
  assert.equal(days.has('2026-12-06'), false);
});

test('totals count days once, average only rated ones, and leave out older ones', () => {
  const [headache, sinus] = totalsOf([
    e('headache', '2026-12-05', '2026-12-05', 2), e('headache', '2026-12-05', '2026-12-06', 5), e('headache', '2026-12-09', '2026-12-09'), e('headache', '2026-01-01', '2026-01-01', 1),
    e('sinus', '2026-12-12', null, 3),
  ], '2026-12-01', '2026-12-12');
  assert.deepEqual(headache, { name: 'headache', times: 3, days: 3, average: 3.5, last: '2026-12-09', ongoing: false });
  assert.equal(sinus.ongoing, true);
  assert.equal(sinus.days, 1);
});

test('quick buttons lead with what they log most and never offer "other"', () => {
  const kinds = ['headache', 'sinus', 'constipation', 'stomach_pain', 'fatigue', 'back_pain', 'rash', 'other'].map(kind => ({ kind, name: kind }));
  const quick = quickKinds([e('rash', '2026-12-01', '2026-12-01'), e('rash', '2026-12-02', '2026-12-02'), e('sinus', '2026-12-02', '2026-12-02'), e('other', '2026-12-03', '2026-12-03')], kinds).map(k => k.kind);
  assert.deepEqual(quick, ['rash', 'sinus', 'headache', 'constipation', 'stomach_pain', 'fatigue']);
});

test('a month starts on its Monday and knows its length', () => {
  const december = monthCells('2026-12');
  assert.deepEqual(december.slice(0, 2), [null, '2026-12-01']);
  assert.equal(december.at(-1), '2026-12-31');
  assert.equal(monthCells('2028-02').at(-1), '2028-02-29');
  assert.equal(addMonths('2026-01', -1), '2025-12');
});

test('how long ago, in words', () => {
  assert.equal(agoWords('2026-12-12', '2026-12-12'), 'today');
  assert.equal(agoWords('2026-12-11', '2026-12-12'), 'yesterday');
  assert.equal(agoWords('2026-12-01', '2026-12-12'), '11 days ago');
});
