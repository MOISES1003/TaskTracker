export type NotificationType =
  | 'project_invitation'
  | 'task_assigned'
  | 'task_moved';

export interface NotificationView {
  id: string;
  userId: string;
  type: NotificationType;
  message: string;
  projectId: string | null;
  referenceId: string | null;
  isRead: boolean;
  createdAt: string;
}

/** Contrato de persistencia para Notificaciones In-App. */
export interface NotificationsRepository {
  listForUser(
    userId: string,
    limit: number,
  ): Promise<{ notifications: NotificationView[]; unreadCount: number }>;
  findById(notificationId: string): Promise<NotificationView | null>;
  markAsRead(notificationId: string): Promise<NotificationView>;
  markAllAsRead(userId: string): Promise<number>;
}
