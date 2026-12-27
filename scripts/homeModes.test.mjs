import test from 'node:test';
import assert from 'node:assert/strict';
import { HOME_MODES, homeModeFrom, withHomeMode } from '../src/components/homeModes.ts';

test('the address wins, then the last one used, then Optimized', () => {
  assert.equal(homeModeFrom('?mode=fitness', 'work'), 'fitness');
  assert.equal(homeModeFrom('', 'work'), 'work');
  assert.equal(homeModeFrom('', null), 'optimized');
});
test('an unknown mode is ignored', () => {
  assert.equal(homeModeFrom('?mode=party', 'nope'), 'optimized');
  assert.equal(homeModeFrom('?mode=party', 'tasks'), 'tasks');
});
test('switching keeps other parameters and Optimized leaves a clean address', () => {
  assert.equal(withHomeMode('?a=1', 'work'), '?a=1&mode=work');
  assert.equal(withHomeMode('?mode=work', 'optimized'), '');
  for (const m of HOME_MODES) assert.equal(homeModeFrom(withHomeMode('', m.id), null), m.id);
});
