import { apiRequest } from './client';

export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high';
export type ProjectRole = 'owner' | 'member';

export interface DashboardResponse {
  summary: {
    totalProjects: number;
    pendingInvitations: number;
    myTasks: {
      total: number;
      pending: number;
      inProgress: number;
      completed: number;
      overdue: number;
    };
    workspaceTasks: {
      pending: number;
      inProgress: number;
      completed: number;
    };
  };
  myAssignedTasks: Array<{
    id: string;
    title: string;
    status: TaskStatus;
    priority: TaskPriority;
    dueDate: string | null;
    isOverdue: boolean;
    project: {
      id: string;
      name: string;
    };
  }>;
  projectsSummary: Array<{
    id: string;
    name: string;
    role: ProjectRole;
    taskCounts: {
      pending: number;
      inProgress: number;
      completed: number;
    };
  }>;
}

export function fetchDashboard(): Promise<DashboardResponse> {
  return apiRequest<DashboardResponse>('/api/dashboard');
}
