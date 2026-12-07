import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feePosition, prioritizeAccounts } from '../src/lib/overview';
import { activityDescription } from '../src/lib/activity';
test('term fee position reconciles bills and applied payments, independent of receipt totals', () => {
  assert.deepEqual(feePosition(25000, 10000), {
    billed: 25000,
    paid: 10000,
    owed: 15000,
    percent: 40,
  });
  assert.equal(feePosition(0, 0).percent, null);
  assert.equal(feePosition(10000, 9999).percent, 99.9);
  assert.equal(feePosition(10000, 10000).percent, 100);
});
test('priority accounts rank overdue debt rather than names, excluding balances not yet due', () => {
  const accounts = [
    { id: 'a', overdue: 0, billed: 90000 },
    { id: 'b', overdue: 10000 },
    { id: 'c', overdue: 45000 },
    { id: 'd', overdue: 10000 },
  ];
  assert.deepEqual(
    prioritizeAccounts(accounts).map((account) => account.id),
    ['c', 'b', 'd'],
  );
  assert.equal(accounts[0].id, 'a');
});
test('activity explains the payment and preserves correction reasons without technical codes', () => {
  const posted = activityDescription('PAYMENT_POSTED', 'Ama Owusu', {}, 'GHS', 60000, 12);
  assert.equal(posted.title, 'Payment recorded');
  assert.match(posted.description, /Ama Owusu/);
  assert.match(posted.description, /600\.00/);
  assert.match(posted.description, /RCT-000012/);
  assert.equal(posted.correction, false);
  const reversed = activityDescription(
    'PAYMENT_REVERSED',
    'Ama Owusu',
    { reason: 'Incorrect cash entry' },
    'GHS',
    60000,
    12,
  );
  assert.equal(reversed.title, 'Payment reversed');
  assert.equal(reversed.reason, 'Incorrect cash entry');
  assert.equal(reversed.correction, true);
  assert.equal(
    activityDescription('UNRECOGNIZED_EVENT', 'School record', {}, 'GHS').title,
    'School record updated',
  );
});
