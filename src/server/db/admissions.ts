import type { Db } from 'mongodb';
import type { Store } from './index';
const COUNTER_ID = 'admissions';
type Counter = { _id: string; id: string; value: number; created_at: string };
function formatAdmissionNumber(sequence: number) {
  if (!Number.isSafeInteger(sequence) || sequence < 1)
    throw new Error('Admission number sequence is outside the supported range.');
  return `ADM-${String(sequence).padStart(4, '0')}`;
}
async function existingSequence(database: Db) {
  const [row] = await database
    .collection('students')
    .aggregate<{ maximum: number }>([
      { $match: { admission_number: /^ADM-[0-9]+$/ } },
      {
        $project: {
          sequence: {
            $convert: {
              input: {
                $substrBytes: [
                  '$admission_number',
                  4,
                  { $subtract: [{ $strLenBytes: '$admission_number' }, 4] },
                ],
              },
              to: 'long',
              onError: 0,
              onNull: 0,
            },
          },
        },
      },
      { $match: { sequence: { $gte: 0, $lt: Number.MAX_SAFE_INTEGER } } },
      { $group: { _id: null, maximum: { $max: '$sequence' } } },
    ])
    .toArray();
  return Number(row?.maximum || 0);
}
// A read-only preview never consumes a number. Allocation happens in registration's transaction.
export async function admissionNumberPreview(database: Db) {
  const [maximum, counter] = await Promise.all([
    existingSequence(database),
    database.collection<Counter>('counters').findOne({ id: COUNTER_ID }),
  ]);
  return formatAdmissionNumber(Math.max(maximum, counter?.value || 0) + 1);
}
export async function ensureAdmissionCounter(database: Db) {
  const maximum = await existingSequence(database);
  const update = {
    $max: { value: maximum },
    $setOnInsert: { _id: COUNTER_ID, id: COUNTER_ID, created_at: new Date().toISOString() },
  };
  try {
    await database
      .collection<Counter>('counters')
      .updateOne({ id: COUNTER_ID }, update, { upsert: true });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    // Two first registrations may initialize the counter together. Keep the larger sequence.
    await database.collection<Counter>('counters').updateOne({ id: COUNTER_ID }, update);
  }
}
export async function allocateAdmissionNumber(tx: Store) {
  while (true) {
    const counter = await tx.update('counters', { id: COUNTER_ID }, { $inc: { value: 1 } });
    if (!counter) throw new Error('Admission number counter is not initialized.');
    const candidate = formatAdmissionNumber(Number(counter.value));
    if (!(await tx.findOne('students', { admission_number: candidate }))) return candidate;
  }
}
