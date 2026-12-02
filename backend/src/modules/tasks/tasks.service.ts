import { AppError } from '../../middlewares/errorHandler.js';
import { isValidUuid } from '../../utils/validation.js';
import type {
  TaskFilters,
  TaskHistoryAction,
  TaskHistoryEntryView,
  TaskNotificationRecord,
  TaskPriority,
  TasksRepository,
  TaskStatus,
  TaskView,
} from './tasks.types.js';

const VALID_STATUSES = new Set<TaskStatus>([
  'pending',
  'in_progress',
  'completed',
]);
const VALID_PRIORITIES = new Set<TaskPriority>(['low', 'medium', 'high']);

const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pendiente',
  in_progress: 'En progreso',
  completed: 'Completada',
};

export type TaskRealtimeEvent =
  | { type: 'task:created'; projectId: string; payload: { task: TaskView } }
  | { type: 'task:updated'; projectId: string; payload: { task: TaskView } }
  | {
      type: 'task:moved';
      projectId: string;
      payload: {
        taskId: string;
        status: TaskStatus;
        position: number;
        updatedBy: string;
      };
    }
  | { type: 'task:deleted'; projectId: string; payload: { taskId: string } }
  | {
      type: 'history:created';
      projectId: string;
      payload: { entry: TaskHistoryEntryView };
    };

export interface TasksServiceOptions {
  onRealtimeEvent?: (event: TaskRealtimeEvent) => void;
  onNotificationCreated?: (notification: TaskNotificationRecord) => void;
}

/** Servicio de negocio para Tareas, Filtros, Permisos y Auditoría. */
export class TasksService {
  private readonly onRealtimeEvent?: (event: TaskRealtimeEvent) => void;
  private readonly onNotificationCreated?: (
    notification: TaskNotificationRecord,
  ) => void;

  constructor(
    private readonly repo: TasksRepository,
    options: TasksServiceOptions = {},
  ) {
    this.onRealtimeEvent = options.onRealtimeEvent;
    this.onNotificationCreated = options.onNotificationCreated;
  }

  private assertUuid(value: string, label: string): void {
    if (!isValidUuid(value)) {
      throw new AppError(400, 'VALIDATION_ERROR', `El ${label} no es válido.`);
    }
  }

  private parseStatus(value: unknown): TaskStatus {
    if (typeof value !== 'string' || !VALID_STATUSES.has(value as TaskStatus)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'El estado debe ser "pending", "in_progress" o "completed".',
      );
    }
    return value as TaskStatus;
  }

  private parsePriority(value: unknown): TaskPriority {
    if (
      typeof value !== 'string' ||
      !VALID_PRIORITIES.has(value as TaskPriority)
    ) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'La prioridad debe ser "low", "medium" o "high".',
      );
    }
    return value as TaskPriority;
  }

  private parseDueDate(value: unknown): string | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    if (typeof value !== 'string') {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'La fecha límite debe ser una fecha ISO válida.',
      );
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'La fecha límite no tiene un formato válido.',
      );
    }
    return parsed.toISOString();
  }

  private async validateAssignee(
    projectId: string,
    rawAssigneeId: unknown,
  ): Promise<{ id: string; name: string } | null> {
    if (rawAssigneeId === null || rawAssigneeId === undefined || rawAssigneeId === '') {
      return null;
    }
    if (!isValidUuid(rawAssigneeId)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'El identificador del usuario asignado no es válido.',
      );
    }
    const isMember = await this.repo.isProjectMember(projectId, rawAssigneeId);
    if (!isMember) {
      throw new AppError(
        400,
        'INVALID_ASSIGNEE',
        'Solo puedes asignar tareas a miembros activos del proyecto.',
      );
    }
    const summary = await this.repo.findUserSummary(rawAssigneeId);
    return summary ? { id: summary.id, name: summary.name } : null;
  }

  private async requireProjectMember(projectId: string, userId: string) {
    this.assertUuid(projectId, 'identificador del proyecto');
    const ctx = await this.repo.getProjectContext(projectId, userId);
    if (!ctx.exists) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'El proyecto no existe.');
    }
    if (!ctx.role || !ctx.ownerId) {
      throw new AppError(403, 'FORBIDDEN', 'No tienes acceso a este proyecto.');
    }
    return {
      role: ctx.role,
      ownerId: ctx.ownerId,
      projectName: ctx.projectName ?? '',
    };
  }

  private async requireTaskAccess(taskId: string, userId: string) {
    this.assertUuid(taskId, 'identificador de la tarea');
    const task = await this.repo.findTaskById(taskId);
    if (!task) {
      throw new AppError(404, 'TASK_NOT_FOUND', 'La tarea no existe.');
    }
    const ctx = await this.requireProjectMember(task.projectId, userId);
    return { task, ...ctx };
  }

  private emitHistoryEntries(
    projectId: string,
    entries: TaskHistoryEntryView[],
  ): void {
    for (const entry of entries) {
      this.onRealtimeEvent?.({
        type: 'history:created',
        projectId,
        payload: { entry },
      });
    }
  }

  private emitNotifications(notifications: TaskNotificationRecord[]): void {
    for (const notif of notifications) {
      this.onNotificationCreated?.(notif);
    }
  }

  async listTasks(
    projectId: string,
    userId: string,
    rawFilters: { status?: unknown; priority?: unknown; assigneeId?: unknown },
  ): Promise<{ tasks: TaskView[] }> {
    await this.requireProjectMember(projectId, userId);

    const filters: TaskFilters = {};
    if (rawFilters.status !== undefined && rawFilters.status !== '') {
      filters.status = this.parseStatus(rawFilters.status);
    }
    if (rawFilters.priority !== undefined && rawFilters.priority !== '') {
      filters.priority = this.parsePriority(rawFilters.priority);
    }
    if (rawFilters.assigneeId !== undefined && rawFilters.assigneeId !== '') {
      if (rawFilters.assigneeId === 'unassigned') {
        filters.assigneeId = 'unassigned';
      } else {
        this.assertUuid(String(rawFilters.assigneeId), 'filtro de asignado');
        filters.assigneeId = String(rawFilters.assigneeId);
      }
    }

    const tasks = await this.repo.listTasks(projectId, filters);
    return { tasks };
  }

  async createTask(
    projectId: string,
    userId: string,
    input: {
      title?: unknown;
      description?: unknown;
      status?: unknown;
      priority?: unknown;
      dueDate?: unknown;
      assigneeId?: unknown;
    },
  ): Promise<{ task: TaskView }> {
    const { role } = await this.requireProjectMember(projectId, userId);
    if (role !== 'owner') {
      throw new AppError(
        403,
        'OWNER_REQUIRED',
        'Solo el dueño del proyecto puede crear tareas.',
      );
    }

    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (title.length < 2 || title.length > 160) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'El título de la tarea debe tener entre 2 y 160 caracteres.',
      );
    }

    const rawDesc =
      typeof input.description === 'string' ? input.description.trim() : '';
    const status =
      input.status !== undefined ? this.parseStatus(input.status) : 'pending';
    const priority =
      input.priority !== undefined
        ? this.parsePriority(input.priority)
        : 'medium';
    const dueDate = this.parseDueDate(input.dueDate);
    const assignee = await this.validateAssignee(projectId, input.assigneeId);
    const position = await this.repo.getNextPosition(projectId, status);

    const historyEntries: Array<{
      action: TaskHistoryAction;
      changes: Record<string, unknown>;
    }> = [
      {
        action: 'created',
        changes: {
          status,
          priority,
          ...(assignee ? { assigneeName: assignee.name } : {}),
        },
      },
    ];

    if (assignee) {
      historyEntries.push({
        action: 'assigned',
        changes: {
          assigneeId: { from: null, to: assignee.id },
          assigneeName: { from: null, to: assignee.name },
        },
      });
    }

    const notification =
      assignee && assignee.id !== userId
        ? {
            userId: assignee.id,
            type: 'task_assigned' as const,
            message: `Se te asignó la tarea "${title}".`,
          }
        : undefined;

    const result = await this.repo.createTaskWithHistory({
      projectId,
      title,
      description: rawDesc || null,
      status,
      priority,
      position,
      dueDate,
      assigneeId: assignee?.id ?? null,
      createdBy: userId,
      historyEntries,
      notification,
    });

    this.onRealtimeEvent?.({
      type: 'task:created',
      projectId,
      payload: { task: result.task },
    });
    this.emitHistoryEntries(projectId, result.historyEntries);
    if (result.notification) {
      this.emitNotifications([result.notification]);
    }

    return { task: result.task };
  }

  async updateTask(
    taskId: string,
    userId: string,
    input: {
      title?: unknown;
      description?: unknown;
      status?: unknown;
      priority?: unknown;
      position?: unknown;
      dueDate?: unknown;
      assigneeId?: unknown;
    },
  ): Promise<{ task: TaskView }> {
    const { task, role, ownerId } = await this.requireTaskAccess(
      taskId,
      userId,
    );

    const isOwner = role === 'owner';
    const isAssignee = task.assigneeId === userId;
    if (!isOwner && !isAssignee) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Solo el dueño del proyecto o el usuario asignado pueden editar esta tarea.',
      );
    }

    const patch: {
      title?: string;
      description?: string | null;
      status?: TaskStatus;
      priority?: TaskPriority;
      position?: number;
      dueDate?: string | null;
      assigneeId?: string | null;
    } = {};

    const updatedFields: Record<string, { from: unknown; to: unknown }> = {};
    const historyEntries: Array<{
      taskTitle: string;
      action: TaskHistoryAction;
      changes: Record<string, unknown>;
    }> = [];
    const notifications: Array<{
      userId: string;
      type: 'task_assigned' | 'task_moved';
      message: string;
    }> = [];

    if (input.title !== undefined) {
      const nextTitle =
        typeof input.title === 'string' ? input.title.trim() : '';
      if (nextTitle.length < 2 || nextTitle.length > 160) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'El título de la tarea debe tener entre 2 y 160 caracteres.',
        );
      }
      if (nextTitle !== task.title) {
        patch.title = nextTitle;
        updatedFields.title = { from: task.title, to: nextTitle };
      }
    }

    if (input.description !== undefined) {
      const nextDesc =
        typeof input.description === 'string' && input.description.trim()
          ? input.description.trim()
          : null;
      if (nextDesc !== task.description) {
        patch.description = nextDesc;
        updatedFields.description = { from: task.description, to: nextDesc };
      }
    }

    if (input.priority !== undefined) {
      const nextPriority = this.parsePriority(input.priority);
      if (nextPriority !== task.priority) {
        patch.priority = nextPriority;
        updatedFields.priority = { from: task.priority, to: nextPriority };
      }
    }

    if (input.dueDate !== undefined) {
      const nextDueDate = this.parseDueDate(input.dueDate);
      if (nextDueDate !== task.dueDate) {
        patch.dueDate = nextDueDate;
        updatedFields.dueDate = { from: task.dueDate, to: nextDueDate };
      }
    }

    if (input.position !== undefined) {
      if (
        typeof input.position !== 'number' ||
        !Number.isInteger(input.position) ||
        input.position < 0
      ) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'La posición debe ser un número entero mayor o igual a 0.',
        );
      }
      if (input.position !== task.position) {
        patch.position = input.position;
      }
    }

    const effectiveTitle = patch.title ?? task.title;
    let statusMovedTo: TaskStatus | null = null;

    if (input.status !== undefined) {
      const nextStatus = this.parseStatus(input.status);
      if (nextStatus !== task.status) {
        patch.status = nextStatus;
        statusMovedTo = nextStatus;
        historyEntries.push({
          taskTitle: effectiveTitle,
          action: 'status_changed',
          changes: {
            status: { from: task.status, to: nextStatus },
          },
        });
      }
    }

    if (input.assigneeId !== undefined) {
      const requestedId =
        input.assigneeId === null || input.assigneeId === ''
          ? null
          : input.assigneeId;

      if (!isOwner && requestedId !== task.assigneeId) {
        throw new AppError(
          403,
          'OWNER_REQUIRED',
          'Solo el dueño del proyecto puede asignar o reasignar tareas.',
        );
      }

      if (isOwner && requestedId !== task.assigneeId) {
        const nextAssignee = await this.validateAssignee(
          task.projectId,
          requestedId,
        );
        patch.assigneeId = nextAssignee?.id ?? null;
        historyEntries.push({
          taskTitle: effectiveTitle,
          action: 'assigned',
          changes: {
            assigneeId: {
              from: task.assigneeId,
              to: nextAssignee?.id ?? null,
            },
            assigneeName: {
              from: task.assignee?.name ?? null,
              to: nextAssignee?.name ?? null,
            },
          },
        });

        if (nextAssignee && nextAssignee.id !== userId) {
          notifications.push({
            userId: nextAssignee.id,
            type: 'task_assigned',
            message: `Se te asignó la tarea "${effectiveTitle}".`,
          });
        }
      }
    }

    if (Object.keys(updatedFields).length > 0) {
      historyEntries.unshift({
        taskTitle: effectiveTitle,
        action: 'updated',
        changes: updatedFields,
      });
    }

    if (
      Object.keys(patch).length === 0 &&
      historyEntries.length === 0
    ) {
      return { task };
    }

    if (statusMovedTo) {
      const recipientId =
        userId !== ownerId
          ? ownerId
          : patch.assigneeId !== undefined
            ? patch.assigneeId
            : task.assigneeId;

      if (recipientId && recipientId !== userId) {
        notifications.push({
          userId: recipientId,
          type: 'task_moved',
          message: `La tarea "${effectiveTitle}" pasó a estado ${STATUS_LABELS[statusMovedTo]}.`,
        });
      }
    }

    const result = await this.repo.updateTaskWithHistory({
      taskId: task.id,
      projectId: task.projectId,
      actorId: userId,
      patch,
      historyEntries,
      notifications,
    });

    this.onRealtimeEvent?.({
      type: 'task:updated',
      projectId: task.projectId,
      payload: { task: result.task },
    });
    if (statusMovedTo) {
      this.onRealtimeEvent?.({
        type: 'task:moved',
        projectId: task.projectId,
        payload: {
          taskId: result.task.id,
          status: result.task.status,
          position: result.task.position,
          updatedBy: userId,
        },
      });
    }
    this.emitHistoryEntries(task.projectId, result.historyEntries);
    this.emitNotifications(result.notifications);

    return { task: result.task };
  }

  async moveTask(
    taskId: string,
    userId: string,
    input: { status?: unknown; position?: unknown },
  ): Promise<{ task: TaskView }> {
    const nextStatus = this.parseStatus(input.status);
    const { task, role, ownerId } = await this.requireTaskAccess(
      taskId,
      userId,
    );

    if (role !== 'owner' && task.assigneeId !== userId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Solo el dueño del proyecto o el usuario asignado pueden mover esta tarea.',
      );
    }

    let nextPosition = task.position;
    if (input.position !== undefined) {
      if (
        typeof input.position !== 'number' ||
        !Number.isInteger(input.position) ||
        input.position < 0
      ) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'La posición debe ser un número entero mayor o igual a 0.',
        );
      }
      nextPosition = input.position;
    } else if (nextStatus !== task.status) {
      nextPosition = await this.repo.getNextPosition(
        task.projectId,
        nextStatus,
      );
    }

    const statusChanged = nextStatus !== task.status;
    const positionChanged = nextPosition !== task.position;
    if (!statusChanged && !positionChanged) {
      return { task };
    }

    const historyEntries: Array<{
      taskTitle: string;
      action: TaskHistoryAction;
      changes: Record<string, unknown>;
    }> = statusChanged
      ? [
          {
            taskTitle: task.title,
            action: 'status_changed',
            changes: {
              status: { from: task.status, to: nextStatus },
            },
          },
        ]
      : [
          {
            taskTitle: task.title,
            action: 'updated',
            changes: {
              position: { from: task.position, to: nextPosition },
            },
          },
        ];

    const notifications: Array<{
      userId: string;
      type: 'task_moved';
      message: string;
    }> = [];

    if (statusChanged) {
      const recipientId = userId !== ownerId ? ownerId : task.assigneeId;
      if (recipientId && recipientId !== userId) {
        notifications.push({
          userId: recipientId,
          type: 'task_moved',
          message: `La tarea "${task.title}" pasó a estado ${STATUS_LABELS[nextStatus]}.`,
        });
      }
    }

    const result = await this.repo.updateTaskWithHistory({
      taskId: task.id,
      projectId: task.projectId,
      actorId: userId,
      patch: {
        status: nextStatus,
        position: nextPosition,
      },
      historyEntries,
      notifications,
    });

    this.onRealtimeEvent?.({
      type: 'task:moved',
      projectId: task.projectId,
      payload: {
        taskId: result.task.id,
        status: result.task.status,
        position: result.task.position,
        updatedBy: userId,
      },
    });
    this.emitHistoryEntries(task.projectId, result.historyEntries);
    this.emitNotifications(result.notifications);

    return { task: result.task };
  }

  async deleteTask(
    taskId: string,
    userId: string,
  ): Promise<{ message: string }> {
    const { task, role } = await this.requireTaskAccess(taskId, userId);
    if (role !== 'owner') {
      throw new AppError(
        403,
        'OWNER_REQUIRED',
        'Solo el dueño del proyecto puede eliminar tareas.',
      );
    }

    const result = await this.repo.deleteTaskWithHistory({
      taskId: task.id,
      projectId: task.projectId,
      taskTitle: task.title,
      actorId: userId,
    });

    this.onRealtimeEvent?.({
      type: 'task:deleted',
      projectId: task.projectId,
      payload: { taskId: task.id },
    });
    this.emitHistoryEntries(task.projectId, [result.historyEntry]);

    return { message: 'Tarea eliminada correctamente.' };
  }

  async listProjectHistory(
    projectId: string,
    userId: string,
  ): Promise<{ history: TaskHistoryEntryView[] }> {
    await this.requireProjectMember(projectId, userId);
    const history = await this.repo.listProjectHistory(projectId);
    return { history };
  }

  async listTaskHistory(
    taskId: string,
    userId: string,
  ): Promise<{ history: TaskHistoryEntryView[] }> {
    await this.requireTaskAccess(taskId, userId);
    const history = await this.repo.listTaskHistory(taskId);
    return { history };
  }
}
