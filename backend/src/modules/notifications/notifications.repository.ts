import type { Pool } from 'pg';
import { getPool } from '../../db/pool.js';
import type {
  NotificationsRepository,
  NotificationType,
  NotificationView,
} from './notifications.types.js';

interface NotificationRow {
  id: string;
  user_id: string;
  type: NotificationType;
  message: string;
  project_id: string | null;
  reference_id: string | null;
  is_read: boolean;
  created_at: Date | string;
}

function mapNotification(row: NotificationRow): NotificationView {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    message: row.message,
    projectId: row.project_id,
    referenceId: row.reference_id,
    isRead: row.is_read,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
  };
}

/** Implementación PostgreSQL (Neon) para Notificaciones In-App. */
export class PgNotificationsRepository implements NotificationsRepository {
  constructor(private readonly poolProvider: () => Pool = getPool) {}

  async listForUser(userId: string, limit: number) {
    const pool = this.poolProvider();
    const listResult = await pool.query<NotificationRow>(
      `SELECT id, user_id, type, message, project_id, reference_id, is_read, created_at
       FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, limit],
    );

    const unreadResult = await pool.query<{ unread_count: number }>(
      `SELECT COUNT(*)::int AS unread_count
       FROM notifications
       WHERE user_id = $1 AND is_read = FALSE`,
      [userId],
    );

    return {
      notifications: listResult.rows.map(mapNotification),
      unreadCount: unreadResult.rows[0]?.unread_count ?? 0,
    };
  }

  async findById(notificationId: string): Promise<NotificationView | null> {
    const res = await this.poolProvider().query<NotificationRow>(
      `SELECT id, user_id, type, message, project_id, reference_id, is_read, created_at
       FROM notifications
       WHERE id = $1`,
      [notificationId],
    );
    return res.rows[0] ? mapNotification(res.rows[0]) : null;
  }

  async markAsRead(notificationId: string): Promise<NotificationView> {
    const res = await this.poolProvider().query<NotificationRow>(
      `UPDATE notifications
       SET is_read = TRUE
       WHERE id = $1
       RETURNING id, user_id, type, message, project_id, reference_id, is_read, created_at`,
      [notificationId],
    );
    return mapNotification(res.rows[0]);
  }

  async markAllAsRead(userId: string): Promise<number> {
    const res = await this.poolProvider().query(
      `UPDATE notifications
       SET is_read = TRUE
       WHERE user_id = $1 AND is_read = FALSE`,
      [userId],
    );
    return res.rowCount ?? 0;
  }
}
