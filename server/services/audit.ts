import type { DatabaseSync } from 'node:sqlite';
import { newId, nowIso } from '../db/database.js';

export type LogSeverity = 'INFO' | 'WARN' | 'SECURITY';

export function writeAuditLog(
  db: DatabaseSync,
  entry: {
    actorId?: string | null;
    action: string;
    targetType: string;
    targetId?: string | null;
    severity?: LogSeverity;
    details?: Record<string, unknown>;
    ipAddress?: string | null;
  }
) {
  try {
    db.prepare(
      `INSERT INTO admin_logs (id, actor_id, action, target_type, target_id, severity, details, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId('log'),
      entry.actorId ?? null,
      entry.action,
      entry.targetType,
      entry.targetId ?? null,
      entry.severity ?? 'INFO',
      entry.details ? JSON.stringify(entry.details) : null,
      entry.ipAddress ?? null,
      nowIso()
    );
  } catch (err) {
    console.error('[AUDIT] Failed to write audit log:', err);
  }
}
