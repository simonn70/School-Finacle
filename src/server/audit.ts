import type { Store } from './db';
export async function audit(
  tx: Store,
  actor: string,
  action: string,
  type: string,
  entity: string,
  details: Record<string, unknown> = {},
) {
  await tx.insert('audit_events', {
    actor_id: actor,
    action,
    entity_type: type,
    entity_id: entity,
    details,
  });
}
