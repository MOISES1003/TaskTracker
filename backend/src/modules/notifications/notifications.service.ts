import { AppError } from '../../middlewares/errorHandler.js';
import { isValidUuid } from '../../utils/validation.js';
import type {
  NotificationsRepository,
  NotificationView,
} from './notifications.types.js';

const DEFAULT_NOTIFICATIONS_LIMIT = 30;

/** Servicio de negocio para Notificaciones In-App. */
export class NotificationsService {
  constructor(private readonly repo: NotificationsRepository) {}

  async listNotifications(userId: string): Promise<{
    notifications: NotificationView[];
    unreadCount: number;
  }> {
    return this.repo.listForUser(userId, DEFAULT_NOTIFICATIONS_LIMIT);
  }

  async markAsRead(
    notificationId: string,
    userId: string,
  ): Promise<{ notification: NotificationView }> {
    if (!isValidUuid(notificationId)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'El identificador de la notificación no es válido.',
      );
    }

    const existing = await this.repo.findById(notificationId);
    if (!existing) {
      throw new AppError(
        404,
        'NOTIFICATION_NOT_FOUND',
        'La notificación no existe.',
      );
    }

    if (existing.userId !== userId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'No tienes permiso para modificar esta notificación.',
      );
    }

    const notification = await this.repo.markAsRead(notificationId);
    return { notification };
  }

  async markAllAsRead(userId: string): Promise<{ updatedCount: number }> {
    const updatedCount = await this.repo.markAllAsRead(userId);
    return { updatedCount };
  }
}
