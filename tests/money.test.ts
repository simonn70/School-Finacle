import test from 'node:test';
import assert from 'node:assert/strict';
import { toMinor } from '../src/lib/money';
test('converts money without floating-point rounding', () => {
  assert.equal(toMinor('0.29'), 29);
  assert.equal(toMinor('1.2'), 120);
  assert.equal(toMinor('1999.99'), 199999);
  assert.equal(toMinor(' 25.00 '), 2500);
});
test('rejects invalid or ambiguous monetary values', () => {
  for (const input of ['0', '-1', '1.001', 'NaN', 'Infinity', '1e6', '1,000', '99999999999', ''])
    assert.throws(() => toMinor(input));
});
