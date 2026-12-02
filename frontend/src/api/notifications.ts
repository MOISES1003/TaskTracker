import { apiRequest } from './client';

export type NotificationType =
  | 'project_invitation'
  | 'task_assigned'
  | 'task_moved';

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  message: string;
  projectId: string | null;
  referenceId: string | null;
  isRead: boolean;
  createdAt: string;
}

export function fetchNotifications(): Promise<{
  notifications: AppNotification[];
  unreadCount: number;
}> {
  return apiRequest('/api/notifications');
}

export function markNotificationRead(
  notificationId: string,
): Promise<{ notification: AppNotification }> {
  return apiRequest(`/api/notifications/${notificationId}/read`, {
    method: 'PATCH',
  });
}

export function markAllNotificationsRead(): Promise<{ updatedCount: number }> {
  return apiRequest('/api/notifications/read-all', {
    method: 'PATCH',
  });
}
