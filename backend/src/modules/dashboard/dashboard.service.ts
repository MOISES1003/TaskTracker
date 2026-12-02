import type { TaskPriority, TaskStatus } from '../tasks/tasks.types.js';
import type {
  DashboardAssignedTask,
  DashboardProjectSummary,
  DashboardRepository,
  DashboardResponse,
} from './dashboard.types.js';

const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

function createEmptyCounts() {
  return { pending: 0, inProgress: 0, completed: 0 };
}

function incrementStatusCount(
  counts: { pending: number; inProgress: number; completed: number },
  status: TaskStatus,
): void {
  if (status === 'pending') counts.pending += 1;
  else if (status === 'in_progress') counts.inProgress += 1;
  else if (status === 'completed') counts.completed += 1;
}

/** Servicio de cálculo de métricas y tareas asignadas para el Dashboard. */
export class DashboardService {
  constructor(private readonly repo: DashboardRepository) {}

  async getDashboard(
    userId: string,
    now: Date = new Date(),
  ): Promise<DashboardResponse> {
    const raw = await this.repo.getDashboardRawData(userId);
    const nowMs = now.getTime();

    const projectNameById = new Map<string, string>();
    const projectCountsById = new Map<
      string,
      { pending: number; inProgress: number; completed: number }
    >();

    for (const p of raw.projects) {
      projectNameById.set(p.id, p.name);
      projectCountsById.set(p.id, createEmptyCounts());
    }

    const myCounts = createEmptyCounts();
    const workspaceCounts = createEmptyCounts();
    let overdueCount = 0;
    let myTotal = 0;
    const myAssignedTasks: DashboardAssignedTask[] = [];

    for (const task of raw.tasks) {
      incrementStatusCount(workspaceCounts, task.status);

      const projCounts = projectCountsById.get(task.projectId);
      if (projCounts) {
        incrementStatusCount(projCounts, task.status);
      }

      if (task.assigneeId === userId) {
        myTotal += 1;
        incrementStatusCount(myCounts, task.status);

        const isOverdue =
          task.dueDate !== null &&
          task.status !== 'completed' &&
          new Date(task.dueDate).getTime() < nowMs;

        if (isOverdue) {
          overdueCount += 1;
        }

        if (task.status !== 'completed') {
          myAssignedTasks.push({
            id: task.id,
            title: task.title,
            status: task.status,
            priority: task.priority,
            dueDate: task.dueDate,
            isOverdue,
            project: {
              id: task.projectId,
              name: projectNameById.get(task.projectId) ?? '',
            },
          });
        }
      }
    }

    // Vencidas primero, luego fecha límite más próxima (sin fecha al final) y prioridad
    myAssignedTasks.sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      if (a.dueDate && b.dueDate) {
        const diff =
          new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        if (diff !== 0) return diff;
      } else if (a.dueDate !== b.dueDate) {
        return a.dueDate ? -1 : 1;
      }
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    });

    const projectsSummary: DashboardProjectSummary[] = raw.projects.map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      taskCounts: projectCountsById.get(p.id) ?? createEmptyCounts(),
    }));

    return {
      summary: {
        totalProjects: raw.projects.length,
        pendingInvitations: raw.pendingInvitations,
        myTasks: {
          total: myTotal,
          ...myCounts,
          overdue: overdueCount,
        },
        workspaceTasks: workspaceCounts,
      },
      myAssignedTasks,
      projectsSummary,
    };
  }
}
