import type { Document } from 'mongodb';
import { db, type Store } from './index';
// Compute balances in MongoDB so the same rules serve reports and transaction writes.
export const chargeBalancePipeline: Document[] = [
  {
    $lookup: {
      from: 'adjustments',
      localField: 'id',
      foreignField: 'charge_id',
      as: '_adjustments',
    },
  },
  {
    $lookup: {
      from: 'allocations',
      let: { charge: '$id' },
      pipeline: [
        { $match: { $expr: { $eq: ['$charge_id', '$$charge'] } } },
        {
          $lookup: {
            from: 'payments',
            localField: 'payment_id',
            foreignField: 'id',
            as: '_payment',
          },
        },
        { $match: { '_payment.status': 'POSTED' } },
      ],
      as: '_allocations',
    },
  },
  {
    $set: {
      net_amount: { $add: ['$amount', { $sum: '$_adjustments.amount' }] },
      paid_amount: { $sum: '$_allocations.amount' },
    },
  },
  { $unset: ['_adjustments', '_allocations'] },
];
export const paymentBalancePipeline: Document[] = [
  {
    $lookup: {
      from: 'allocations',
      localField: 'id',
      foreignField: 'payment_id',
      as: '_allocations',
    },
  },
  { $set: { allocated_amount: { $sum: '$_allocations.amount' } } },
  { $unset: '_allocations' },
];
export const chargeBalances = (filter: Document, store: Store = db(), tail: Document[] = []) =>
  store.aggregate('charges', [{ $match: filter }, ...chargeBalancePipeline, ...tail]);
export const paymentBalances = (filter: Document, store: Store = db(), tail: Document[] = []) =>
  store.aggregate('payments', [{ $match: filter }, ...paymentBalancePipeline, ...tail]);
