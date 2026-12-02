import type { ProjectRole } from '../projects/projects.types.js';
import type { TaskPriority, TaskStatus } from '../tasks/tasks.types.js';

export interface DashboardAssignedTask {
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
}

export interface DashboardProjectSummary {
  id: string;
  name: string;
  role: ProjectRole;
  taskCounts: {
    pending: number;
    inProgress: number;
    completed: number;
  };
}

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
  myAssignedTasks: DashboardAssignedTask[];
  projectsSummary: DashboardProjectSummary[];
}

export interface DashboardRawData {
  pendingInvitations: number;
  projects: Array<{
    id: string;
    name: string;
    role: ProjectRole;
  }>;
  tasks: Array<{
    id: string;
    projectId: string;
    title: string;
    status: TaskStatus;
    priority: TaskPriority;
    dueDate: string | null;
    assigneeId: string | null;
  }>;
}

/** Contrato de lectura para construir el Dashboard del usuario. */
export interface DashboardRepository {
  getDashboardRawData(userId: string): Promise<DashboardRawData>;
}
