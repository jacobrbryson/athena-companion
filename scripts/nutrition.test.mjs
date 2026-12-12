import test from 'node:test';
import assert from 'node:assert/strict';
import { axisOf, fullDays, insightsOf, nutrientAverage, onTarget, scaleFood, scoreOf, takeLines } from '../src/components/nutritionMath.ts';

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

test('servings multiply what is known and leave the rest unknown', () => {
  const three = scaleFood({ calories: 310, protein_g: 17, sodium_mg: 820, fiber_g: null, micros: { iron_mg: 1.5 } }, 3);
  assert.deepEqual([three.calories, three.protein_g, three.sodium_mg, three.fiber_g, three.caffeine_mg, three.micros.iron_mg], [930, 51, 2460, null, null, 4.5]);
  assert.equal(scaleFood({ calories: 100 }, 1 / 3).calories, 33);
});

test('the sodium average skips days whose foods mostly had no number', () => {
  const on = (date, total, known, foods) => ({ ...day(date, 2000, 1, 1, 1), nutrients: total == null ? {} : { sodium_mg: { total, known, foods } } });
  assert.deepEqual(nutrientAverage([on('a', 2000, 4, 4), on('b', 3000, 3, 4), on('c', 200, 1, 4), on('d', null)], 'sodium_mg'), { average: 2500, days: 2, of: 4 });
  assert.equal(nutrientAverage([day('a', 1, 1, 1, 1)], 'fiber_g').average, null);
});

test('the axis is round and always covers the tallest bar', () => {
  for (const max of [0, 3, 70, 151, 2400, 2510, 9100]) assert.ok(axisOf(max).top >= max);
  assert.deepEqual(axisOf(2500).ticks, [0, 500, 1000, 1500, 2000, 2500]);
});
