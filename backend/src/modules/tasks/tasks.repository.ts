import type { Pool, PoolClient } from 'pg';
import { getPool } from '../../db/pool.js';
import type { ProjectRole } from '../projects/projects.types.js';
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

function toIso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

interface TaskRow {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  due_date: Date | string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_email: string | null;
  created_by: string;
  created_at: Date | string;
  updated_at: Date | string;
}

function mapTaskRow(row: TaskRow): TaskView {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    position: row.position,
    dueDate: row.due_date ? toIso(row.due_date) : null,
    assigneeId: row.assignee_id,
    assignee:
      row.assignee_id && row.assignee_name && row.assignee_email
        ? {
            id: row.assignee_id,
            name: row.assignee_name,
            email: row.assignee_email,
          }
        : null,
    createdBy: row.created_by,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

interface HistoryRow {
  id: string;
  project_id: string;
  task_id: string | null;
  task_title: string;
  actor_id: string;
  actor_name: string;
  action: TaskHistoryAction;
  changes: Record<string, unknown>;
  created_at: Date | string;
}

function mapHistoryRow(row: HistoryRow): TaskHistoryEntryView {
  return {
    id: row.id,
    projectId: row.project_id,
    taskId: row.task_id,
    taskTitle: row.task_title,
    actorId: row.actor_id,
    actorName: row.actor_name,
    action: row.action,
    changes: row.changes ?? {},
    createdAt: toIso(row.created_at),
  };
}

const TASK_SELECT_BASE = `
  SELECT
    t.id,
    t.project_id,
    t.title,
    t.description,
    t.status,
    t.priority,
    t.position,
    t.due_date,
    t.assignee_id,
    u.name AS assignee_name,
    u.email AS assignee_email,
    t.created_by,
    t.created_at,
    t.updated_at
  FROM tasks t
  LEFT JOIN users u ON u.id = t.assignee_id
`;

/** Implementación PostgreSQL (Neon) para Tareas y Auditoría. */
export class PgTasksRepository implements TasksRepository {
  constructor(private readonly poolProvider: () => Pool = getPool) {}

  async getProjectContext(projectId: string, userId: string) {
    const result = await this.poolProvider().query<{
      id: string;
      name: string;
      owner_id: string;
      role: ProjectRole | null;
    }>(
      `SELECT p.id, p.name, p.owner_id, pm.role
       FROM projects p
       LEFT JOIN project_members pm
         ON pm.project_id = p.id AND pm.user_id = $2
       WHERE p.id = $1`,
      [projectId, userId],
    );

    const row = result.rows[0];
    if (!row) {
      return { exists: false, ownerId: null, projectName: null, role: null };
    }
    return {
      exists: true,
      ownerId: row.owner_id,
      projectName: row.name,
      role: row.role,
    };
  }

  async isProjectMember(projectId: string, userId: string): Promise<boolean> {
    const result = await this.poolProvider().query<{ id: string }>(
      `SELECT id FROM project_members WHERE project_id = $1 AND user_id = $2`,
      [projectId, userId],
    );
    return result.rows.length > 0;
  }

  async findUserSummary(userId: string) {
    const result = await this.poolProvider().query<{
      id: string;
      name: string;
      email: string;
    }>('SELECT id, name, email FROM users WHERE id = $1', [userId]);
    return result.rows[0] ?? null;
  }

  async listTasks(projectId: string, filters: TaskFilters): Promise<TaskView[]> {
    const conditions: string[] = ['t.project_id = $1'];
    const params: unknown[] = [projectId];

    if (filters.status) {
      params.push(filters.status);
      conditions.push(`t.status = $${params.length}`);
    }
    if (filters.priority) {
      params.push(filters.priority);
      conditions.push(`t.priority = $${params.length}`);
    }
    if (filters.assigneeId === 'unassigned') {
      conditions.push('t.assignee_id IS NULL');
    } else if (filters.assigneeId) {
      params.push(filters.assigneeId);
      conditions.push(`t.assignee_id = $${params.length}`);
    }

    const result = await this.poolProvider().query<TaskRow>(
      `${TASK_SELECT_BASE}
       WHERE ${conditions.join(' AND ')}
       ORDER BY t.position ASC, t.created_at ASC`,
      params,
    );
    return result.rows.map(mapTaskRow);
  }

  private async fetchTaskById(
    runner: Pool | PoolClient,
    taskId: string,
  ): Promise<TaskView | null> {
    const result = await runner.query<TaskRow>(
      `${TASK_SELECT_BASE} WHERE t.id = $1`,
      [taskId],
    );
    return result.rows[0] ? mapTaskRow(result.rows[0]) : null;
  }

  async findTaskById(taskId: string): Promise<TaskView | null> {
    return this.fetchTaskById(this.poolProvider(), taskId);
  }

  async getNextPosition(
    projectId: string,
    status: TaskStatus,
  ): Promise<number> {
    const result = await this.poolProvider().query<{ next_pos: number }>(
      `SELECT COALESCE(MAX(position), -1) + 1 AS next_pos
       FROM tasks
       WHERE project_id = $1 AND status = $2`,
      [projectId, status],
    );
    return result.rows[0]?.next_pos ?? 0;
  }

  private async insertHistoryEntry(
    client: PoolClient,
    input: {
      projectId: string;
      taskId: string | null;
      taskTitle: string;
      actorId: string;
      action: TaskHistoryAction;
      changes: Record<string, unknown>;
    },
  ): Promise<TaskHistoryEntryView> {
    const inserted = await client.query<{
      id: string;
      project_id: string;
      task_id: string | null;
      task_title: string;
      actor_id: string;
      action: TaskHistoryAction;
      changes: Record<string, unknown>;
      created_at: Date | string;
    }>(
      `INSERT INTO task_history (project_id, task_id, task_title, actor_id, action, changes)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING id, project_id, task_id, task_title, actor_id, action, changes, created_at`,
      [
        input.projectId,
        input.taskId,
        input.taskTitle,
        input.actorId,
        input.action,
        JSON.stringify(input.changes),
      ],
    );
    const row = inserted.rows[0];
    const actorRes = await client.query<{ name: string }>(
      'SELECT name FROM users WHERE id = $1',
      [input.actorId],
    );

    return {
      id: row.id,
      projectId: row.project_id,
      taskId: row.task_id,
      taskTitle: row.task_title,
      actorId: row.actor_id,
      actorName: actorRes.rows[0]?.name ?? 'Usuario',
      action: row.action,
      changes: row.changes ?? {},
      createdAt: toIso(row.created_at),
    };
  }

  private async insertNotification(
    client: PoolClient,
    input: {
      userId: string;
      type: 'task_assigned' | 'task_moved';
      message: string;
      projectId: string;
      referenceId: string;
    },
  ): Promise<TaskNotificationRecord> {
    const res = await client.query<{
      id: string;
      user_id: string;
      type: 'task_assigned' | 'task_moved';
      message: string;
      project_id: string;
      reference_id: string;
      is_read: boolean;
      created_at: Date | string;
    }>(
      `INSERT INTO notifications (user_id, type, message, project_id, reference_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, type, message, project_id, reference_id, is_read, created_at`,
      [
        input.userId,
        input.type,
        input.message,
        input.projectId,
        input.referenceId,
      ],
    );
    const row = res.rows[0];
    return {
      id: row.id,
      userId: row.user_id,
      type: row.type,
      message: row.message,
      projectId: row.project_id,
      referenceId: row.reference_id,
      isRead: row.is_read,
      createdAt: toIso(row.created_at),
    };
  }

  async createTaskWithHistory(input: {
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
  }) {
    const client = await this.poolProvider().connect();
    try {
      await client.query('BEGIN');

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO tasks (project_id, title, description, status, priority, position, due_date, assignee_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          input.projectId,
          input.title,
          input.description,
          input.status,
          input.priority,
          input.position,
          input.dueDate,
          input.assigneeId,
          input.createdBy,
        ],
      );
      const taskId = inserted.rows[0].id;

      const historyEntries: TaskHistoryEntryView[] = [];
      for (const entry of input.historyEntries) {
        historyEntries.push(
          await this.insertHistoryEntry(client, {
            projectId: input.projectId,
            taskId,
            taskTitle: input.title,
            actorId: input.createdBy,
            action: entry.action,
            changes: entry.changes,
          }),
        );
      }

      let notification: TaskNotificationRecord | undefined;
      if (input.notification) {
        notification = await this.insertNotification(client, {
          ...input.notification,
          projectId: input.projectId,
          referenceId: taskId,
        });
      }

      const task = (await this.fetchTaskById(client, taskId))!;
      await client.query('COMMIT');
      return { task, historyEntries, notification };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateTaskWithHistory(input: {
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
  }) {
    const client = await this.poolProvider().connect();
    try {
      await client.query('BEGIN');

      const setClauses: string[] = ['updated_at = NOW()'];
      const params: unknown[] = [];

      const mappings: Array<[keyof typeof input.patch, string]> = [
        ['title', 'title'],
        ['description', 'description'],
        ['status', 'status'],
        ['priority', 'priority'],
        ['position', 'position'],
        ['dueDate', 'due_date'],
        ['assigneeId', 'assignee_id'],
      ];

      for (const [key, column] of mappings) {
        if (input.patch[key] !== undefined) {
          params.push(input.patch[key]);
          setClauses.push(`${column} = $${params.length}`);
        }
      }

      params.push(input.taskId);
      await client.query(
        `UPDATE tasks SET ${setClauses.join(', ')} WHERE id = $${params.length}`,
        params,
      );

      const historyEntries: TaskHistoryEntryView[] = [];
      for (const entry of input.historyEntries) {
        historyEntries.push(
          await this.insertHistoryEntry(client, {
            projectId: input.projectId,
            taskId: input.taskId,
            taskTitle: entry.taskTitle,
            actorId: input.actorId,
            action: entry.action,
            changes: entry.changes,
          }),
        );
      }

      const notifications: TaskNotificationRecord[] = [];
      for (const notif of input.notifications) {
        notifications.push(
          await this.insertNotification(client, {
            ...notif,
            projectId: input.projectId,
            referenceId: input.taskId,
          }),
        );
      }

      const task = (await this.fetchTaskById(client, input.taskId))!;
      await client.query('COMMIT');
      return { task, historyEntries, notifications };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteTaskWithHistory(input: {
    taskId: string;
    projectId: string;
    taskTitle: string;
    actorId: string;
  }) {
    const client = await this.poolProvider().connect();
    try {
      await client.query('BEGIN');

      // Guardamos primero el registro 'deleted' con task_id = NULL para preservarlo tras eliminar la fila
      const historyEntry = await this.insertHistoryEntry(client, {
        projectId: input.projectId,
        taskId: null,
        taskTitle: input.taskTitle,
        actorId: input.actorId,
        action: 'deleted',
        changes: { deletedTitle: input.taskTitle },
      });

      await client.query('DELETE FROM tasks WHERE id = $1', [input.taskId]);
      await client.query('COMMIT');
      return { historyEntry };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listProjectHistory(projectId: string): Promise<TaskHistoryEntryView[]> {
    const result = await this.poolProvider().query<HistoryRow>(
      `SELECT
         th.id,
         th.project_id,
         th.task_id,
         th.task_title,
         th.actor_id,
         u.name AS actor_name,
         th.action,
         th.changes,
         th.created_at
       FROM task_history th
       INNER JOIN users u ON u.id = th.actor_id
       WHERE th.project_id = $1
       ORDER BY th.created_at DESC`,
      [projectId],
    );
    return result.rows.map(mapHistoryRow);
  }

  async listTaskHistory(taskId: string): Promise<TaskHistoryEntryView[]> {
    const result = await this.poolProvider().query<HistoryRow>(
      `SELECT
         th.id,
         th.project_id,
         th.task_id,
         th.task_title,
         th.actor_id,
         u.name AS actor_name,
         th.action,
         th.changes,
         th.created_at
       FROM task_history th
       INNER JOIN users u ON u.id = th.actor_id
       WHERE th.task_id = $1
       ORDER BY th.created_at DESC`,
      [taskId],
    );
    return result.rows.map(mapHistoryRow);
  }
}
