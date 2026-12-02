import type { ProjectRole } from '../projects/projects.types.js';

export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskHistoryAction =
  | 'created'
  | 'updated'
  | 'status_changed'
  | 'assigned'
  | 'deleted';

export interface TaskAssigneeInfo {
  id: string;
  name: string;
  email: string;
}

export interface TaskView {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  dueDate: string | null;
  assigneeId: string | null;
  assignee: TaskAssigneeInfo | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskHistoryEntryView {
  id: string;
  projectId: string;
  taskId: string | null;
  taskTitle: string;
  actorId: string;
  actorName: string;
  action: TaskHistoryAction;
  changes: Record<string, unknown>;
  createdAt: string;
}

export interface TaskNotificationRecord {
  id: string;
  userId: string;
  type: 'task_assigned' | 'task_moved';
  message: string;
  projectId: string;
  referenceId: string;
  isRead: boolean;
  createdAt: string;
}

export interface TaskFilters {
  status?: TaskStatus;
  priority?: TaskPriority;
  assigneeId?: string; // UUID o 'unassigned'
}

/** Contrato de persistencia para Tareas e Historial de Auditoría. */
export interface TasksRepository {
  getProjectContext(
    projectId: string,
    userId: string,
  ): Promise<{
    exists: boolean;
    ownerId: string | null;
    projectName: string | null;
    role: ProjectRole | null;
  }>;
  isProjectMember(projectId: string, userId: string): Promise<boolean>;
  findUserSummary(userId: string): Promise<TaskAssigneeInfo | null>;

  listTasks(projectId: string, filters: TaskFilters): Promise<TaskView[]>;
  findTaskById(taskId: string): Promise<TaskView | null>;
  getNextPosition(projectId: string, status: TaskStatus): Promise<number>;

  createTaskWithHistory(input: {
    projectId: string;
    title: string;
    description: string | null;
    status: TaskStatus;
    priority: TaskPriority;
    position: number;
    dueDate: string | null;
    assigneeId: string | null;
    createdBy: string;
    historyEntries: Array<{
      action: TaskHistoryAction;
      changes: Record<string, unknown>;
    }>;
    notification?: {
      userId: string;
      type: 'task_assigned';
      message: string;
    };
  }): Promise<{
    task: TaskView;
    historyEntries: TaskHistoryEntryView[];
    notification?: TaskNotificationRecord;
  }>;

  updateTaskWithHistory(input: {
    taskId: string;
    projectId: string;
    actorId: string;
    patch: {
      title?: string;
      description?: string | null;
      status?: TaskStatus;
      priority?: TaskPriority;
      position?: number;
      dueDate?: string | null;
      assigneeId?: string | null;
    };
    historyEntries: Array<{
      taskTitle: string;
      action: TaskHistoryAction;
      changes: Record<string, unknown>;
    }>;
    notifications: Array<{
      userId: string;
      type: 'task_assigned' | 'task_moved';
      message: string;
    }>;
  }): Promise<{
    task: TaskView;
    historyEntries: TaskHistoryEntryView[];
    notifications: TaskNotificationRecord[];
  }>;

  deleteTaskWithHistory(input: {
    taskId: string;
    projectId: string;
    taskTitle: string;
    actorId: string;
  }): Promise<{
    historyEntry: TaskHistoryEntryView;
  }>;

  listProjectHistory(projectId: string): Promise<TaskHistoryEntryView[]>;
  listTaskHistory(taskId: string): Promise<TaskHistoryEntryView[]>;
}
