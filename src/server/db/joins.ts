import type { Document } from 'mongodb';
// Flatten a reference into named display fields, leaving persisted documents untouched.
export function join(
  from: string,
  localField: string,
  fields: Record<string, string>,
  optional = false,
): Document[] {
  return [
    { $lookup: { from, localField, foreignField: 'id', as: '_joined' } },
    { $unwind: { path: '$_joined', preserveNullAndEmptyArrays: optional } },
    {
      $set: Object.fromEntries(
        Object.entries(fields).map(([out, field]) => [out, `$_joined.${field}`]),
      ),
    },
    { $unset: '_joined' },
  ];
}
