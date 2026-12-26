import test from 'node:test';
import assert from 'node:assert/strict';
import { axisOf, bpAverage, changeOf, doctorText, editRow, isOpen, mergePage, newRow, nextWords, rangeWords, samePage, seriesOf, sheetOrder, valueWords } from '../src/components/healthRecordMath.ts';

const sit = (taken_on, readings, taken_time = '08:00') => ({ taken_on, taken_time, readings: readings.map(([systolic, diastolic]) => ({ systolic, diastolic })) });
const res = (marker, value, over = {}) => ({ marker, printed_name: marker ?? 'Zinc', name: marker ?? 'Zinc', value, comparator: null, unit: 'mg/dL', ref_low: null, ref_high: null, ...over });
const row = (marker, value, unit = 'mg/dL', problems = [], name = marker ?? 'Zinc') => ({ marker, name, value, unit, range: '', flag: '', problems });
const page = (results, over = {}) => ({ collected_on: '2026-12-01', accession: null, results, ...over });

test('a sitting counts once in an average, and the window has edges', () => {
  const all = [sit('2026-12-10', [[140, 90], [140, 90], [140, 90]]), sit('2026-12-01', [[120, 80]], '20:00'), sit('2026-11-30', [[200, 100]])];
  assert.deepEqual(bpAverage(all, '2026-12-01', '2026-12-10'), { systolic: 130, diastolic: 85, sittings: 2 });
  assert.equal(bpAverage(all, '2026-12-01', '2026-12-10', s => s.taken_time < '12:00').systolic, 140);
  assert.equal(bpAverage(all, '2027-01-01', '2027-01-02'), null);
});

test('small changes keep their decimals on the axis', () => {
  assert.deepEqual(axisOf([5.2, 5.5]).ticks, [5.2, 5.3, 5.4, 5.5]);
  const bp = axisOf([72, 131]);
  assert.ok(bp.lo <= 72 && bp.hi >= 131 && bp.ticks.length <= 6);
  assert.ok(axisOf([93]).ticks.length >= 3);
  assert.ok(axisOf([0]).hi > 0);
});

test('series follow the catalog, newest first; a limit is never subtracted', () => {
  const data = { markers: [{ id: 'apob', group: 'arteries' }, { id: 'alt', group: 'liver' }], reports: [
    { uuid: 'b', collected_on: '2026-12-01', fasting: null, results: [res('alt', 40), res(null, 80), res('apob', 82.5)] }, { uuid: 'a', collected_on: '2025-12-01', fasting: null, results: [res('apob', 95), res('alt', 30, { comparator: '<' })] }] };
  const s = seriesOf(data);
  assert.deepEqual(s.map(x => [x.name, x.group, x.points.length]), [['apob', 'arteries', 2], ['alt', 'liver', 2], ['Zinc', 'other', 1]]);
  assert.deepEqual([changeOf(s[0].points), changeOf(s[1].points), changeOf(s[2].points)], [-12.5, null, null]);
  assert.deepEqual([valueWords({ comparator: '>', value: 90 }), valueWords({ comparator: null, value: 154.678 })], ['>90', '154.68']);
  assert.deepEqual([rangeWords({ ref_low: 74, ref_high: 99 }), rangeWords({ ref_low: null, ref_high: 201 }), rangeWords({ ref_low: 60, ref_high: null }), rangeWords({ ref_low: null, ref_high: null })], ['74–99', 'up to 201', '60 or more', null]);
});

test('overlapping pages drop the repeat and ask about a clash', () => {
  const first = mergePage([], page([row('alt', '40', 'U/L'), row('apob', '82')]));
  const both = mergePage(first, page([row('alt', '40', 'u/l'), row('apob', '28'), row(null, '80')]));
  assert.equal(both.length, 4);
  assert.equal(isOpen(both[2]), true);
  assert.match(both[2].problems[0].reason, /Another page says 82 mg\/dL/);
  assert.equal(both[3].keep, false);
});

test('a page from another day is not mixed in', () => {
  const sheet = { collected_on: '2026-12-01', accession: 'A1' };
  assert.equal(samePage(sheet, page([], { collected_on: '2026-06-01' })), false);
  assert.equal(samePage(sheet, page([], { collected_on: '2026-06-01', accession: 'A1' })), true);
  assert.equal(samePage(sheet, page([], { collected_on: null })), true);
  assert.equal(samePage({ collected_on: '', accession: null }, page([])), true);
});

test('a row closes by being fixed, confirmed when it may be, or left out', () => {
  const soft = newRow({ problems: [{ field: 'value', reason: 'x', must: false }] }), must = newRow({ problems: [{ field: 'unit', reason: 'x', must: true }] });
  assert.deepEqual([isOpen(soft), isOpen({ ...soft, confirmed: true }), isOpen({ ...must, confirmed: true }), isOpen({ ...must, keep: false }), isOpen(editRow(must, { unit: 'U/L' }))], [true, false, true, false, false]);
  const plain = newRow(), out = newRow({ keep: false });
  assert.deepEqual(sheetOrder([out, plain, must]).map(r => r.id), [must.id, plain.id, out.id]);
});

test('the week says what is next, and the doctor gets only what was measured', () => {
  const slot = (date, part, status, systolic = null, diastolic = null) => ({ date, part, status, systolic, diastolic });
  const week = { starts_on: '2026-12-26', ends_on: '2027-01-01', morning: '07:30', evening: '20:30', today: '2026-12-26', next: slot('2026-12-26', 'evening', 'upcoming') };
  assert.equal(nextWords(week), 'This evening at 8:30 PM');
  assert.equal(nextWords({ ...week, next: slot('2026-12-27', 'morning', 'upcoming') }), 'Tomorrow morning at 7:30 AM');
  assert.equal(nextWords({ ...week, next: slot('2026-12-26', 'morning', 'due') }), 'This morning, now');
  const one = { systolic: 121, diastolic: 77, pulse: 60, sittings: 1 };
  const text = doctorText({ ...week, slots: [slot('2026-12-26', 'morning', 'done', 121, 77), slot('2026-12-26', 'evening', 'missed')], report: { overall: one, morning: one, evening: null } });
  assert.match(text, /^Home blood pressure, Dec 26 to Jan 1, 2027\nAverage: 121\/77 mm Hg, pulse 60 \(1 session\)\nMornings/);
  assert.match(text, /Sat, Dec 26: 121\/77, -\n/);
  assert.doesNotMatch(text, /Evenings/);
});
