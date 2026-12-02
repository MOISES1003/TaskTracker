import { apiRequest } from './client';
import type { TaskPriority, TaskStatus } from './dashboard';

export interface TaskAssignee {
  id: string;
  name: string;
  email: string;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  dueDate: string | null;
  assigneeId: string | null;
  assignee: TaskAssignee | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type TaskHistoryAction =
  | 'created'
  | 'updated'
  | 'status_changed'
  | 'assigned'
  | 'deleted';

export interface TaskHistoryEntry {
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

export function fetchProjectTasks(
  projectId: string,
): Promise<{ tasks: ProjectTask[] }> {
  return apiRequest(`/api/projects/${projectId}/tasks`);
}

export function createTask(
  projectId: string,
  input: {
    title: string;
    description?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    dueDate?: string | null;
    assigneeId?: string | null;
  },
): Promise<{ task: ProjectTask }> {
  return apiRequest(`/api/projects/${projectId}/tasks`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateTask(
  taskId: string,
  input: {
    title?: string;
    description?: string | null;
    status?: TaskStatus;
    priority?: TaskPriority;
    dueDate?: string | null;
    assigneeId?: string | null;
  },
): Promise<{ task: ProjectTask }> {
  return apiRequest(`/api/tasks/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function moveTask(
  taskId: string,
  input: { status: TaskStatus; position?: number },
): Promise<{ task: ProjectTask }> {
  return apiRequest(`/api/tasks/${taskId}/move`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteTask(taskId: string): Promise<{ message: string }> {
  return apiRequest(`/api/tasks/${taskId}`, {
    method: 'DELETE',
  });
}

export function fetchProjectHistory(
  projectId: string,
): Promise<{ history: TaskHistoryEntry[] }> {
  return apiRequest(`/api/projects/${projectId}/history`);
}
