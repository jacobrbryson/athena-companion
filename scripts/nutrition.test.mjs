import test from 'node:test';
import assert from 'node:assert/strict';
import { axisOf, fullDays, insightsOf, onTarget, scoreOf, takeLines } from '../src/components/nutritionMath.ts';

const day = (date, calories, protein_g, carbs_g, fat_g, logged = true) => ({ date, logged, totals: { calories, protein_g, carbs_g, fat_g, water_oz: 0 } });
const goals = { calories: 2400, protein_g: 150, carbs_g: 300, fat_g: 70 };

test('protein may run over; calories may not', () => {
  assert.ok(onTarget('protein_g', 220, 150));
  assert.ok(!onTarget('protein_g', 130, 150));
  assert.ok(onTarget('calories', 2640, 2400));
  assert.ok(!onTarget('calories', 2700, 2400));
  assert.ok(onTarget('fat_g', 56, 70));
});

test('today and unlogged days are never scored', () => {
  const days = [day('2026-11-28', 2400, 150, 300, 70), day('2026-11-29', 0, 0, 0, 0, false), day('2026-11-30', 500, 20, 60, 10)];
  assert.deepEqual(fullDays(days, '2026-11-30').map(d => d.date), ['2026-11-28']);
});

test('the score is the share of day-and-target pairs hit', () => {
  const s = scoreOf([day('a', 2400, 150, 300, 70), day('b', 2400, 100, 300, 70)], goals);
  assert.equal(s.percent, 88);
  assert.deepEqual(s.macros.map(m => m.hits), [2, 1, 2, 2]);
  assert.equal(scoreOf([], goals).percent, null);
  assert.equal(scoreOf([day('a', 1, 1, 1, 1)], null).percent, null);
  // A target nobody set isn't counted as missed.
  assert.equal(scoreOf([day('a', 2400, 0, 0, 0)], { calories: 2400 }).percent, 100);
});

test('insights and the take say nothing about what was not measured', () => {
  assert.deepEqual(insightsOf(scoreOf([], goals), 3), []);
  assert.match(takeLines(scoreOf([], null), 'last 7 days')[0], /Set your daily targets/);
  assert.match(takeLines(scoreOf([], goals), 'last 7 days')[0], /No full days/);
  const s = scoreOf([day('a', 2400, 150, 300, 40)], goals);
  assert.equal(insightsOf(s, 0)[0].title, 'More fat');
  assert.match(takeLines(s, 'last 7 days').join(' '), /energy, protein and carbs are right on target.*nuts or avocado/);
});

test('the axis is round and always covers the tallest bar', () => {
  for (const max of [0, 3, 70, 151, 2400, 2510, 9100]) assert.ok(axisOf(max).top >= max);
  assert.deepEqual(axisOf(2500).ticks, [0, 500, 1000, 1500, 2000, 2500]);
});
