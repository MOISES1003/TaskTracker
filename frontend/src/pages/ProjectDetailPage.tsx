import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import type { TaskPriority, TaskStatus } from '../api/dashboard';
import {
  deleteProject,
  fetchProjectDetail,
  fetchProjectInvitations,
  inviteProjectMember,
  removeProjectMember,
  type ProjectDetail,
  type ProjectInvitation,
} from '../api/projects';
import {
  createTask,
  deleteTask,
  fetchProjectHistory,
  fetchProjectTasks,
  moveTask,
  updateTask,
  type ProjectTask,
  type TaskHistoryEntry,
} from '../api/tasks';
import { KanbanBoard } from '../components/project/KanbanBoard';
import { ProjectHistoryPanel } from '../components/project/ProjectHistoryPanel';
import { ProjectMembersModal } from '../components/project/ProjectMembersModal';
import { TaskFormModal } from '../components/project/TaskFormModal';
import { TaskListView } from '../components/project/TaskListView';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { ROLE_LABELS } from '../utils/labels';

type ViewMode = 'kanban' | 'list' | 'history';

export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket } = useSocket();

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [history, setHistory] = useState<TaskHistoryEntry[]>([]);
  const [invitations, setInvitations] = useState<ProjectInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('kanban');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [priorityFilter, setPriorityFilter] = useState<string>('');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('');

  const [creatingTask, setCreatingTask] = useState(false);
  const [editingTask, setEditingTask] = useState<ProjectTask | null>(null);
  const [membersOpen, setMembersOpen] = useState(false);

  const loadProjectData = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const [detailRes, tasksRes, historyRes] = await Promise.all([
        fetchProjectDetail(projectId),
        fetchProjectTasks(projectId),
        fetchProjectHistory(projectId),
      ]);
      setProject(detailRes.project);
      setTasks(tasksRes.tasks);
      setHistory(historyRes.history);

      if (detailRes.project.role === 'owner') {
        const invRes = await fetchProjectInvitations(projectId);
        setInvitations(invRes.invitations);
      } else {
        setInvitations([]);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo cargar la información del proyecto.',
      );
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadProjectData();
  }, [loadProjectData]);

  // Suscripción en tiempo real a la sala del proyecto
  useEffect(() => {
    if (!socket || !projectId) return;

    socket.emit('project:join', { projectId });

    const onTaskCreated = (payload: { task: ProjectTask }) => {
      if (payload.task.projectId !== projectId) return;
      setTasks((prev) =>
        prev.some((t) => t.id === payload.task.id)
          ? prev
          : [...prev, payload.task],
      );
    };

    const onTaskUpdated = (payload: { task: ProjectTask }) => {
      if (payload.task.projectId !== projectId) return;
      setTasks((prev) =>
        prev.map((t) => (t.id === payload.task.id ? payload.task : t)),
      );
    };

    const onTaskMoved = (payload: {
      taskId: string;
      status: TaskStatus;
      position: number;
    }) => {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === payload.taskId
            ? { ...t, status: payload.status, position: payload.position }
            : t,
        ),
      );
    };

    const onTaskDeleted = (payload: { taskId: string }) => {
      setTasks((prev) => prev.filter((t) => t.id !== payload.taskId));
    };

    const onHistoryCreated = (payload: { entry: TaskHistoryEntry }) => {
      if (payload.entry.projectId !== projectId) return;
      setHistory((prev) =>
        prev.some((h) => h.id === payload.entry.id)
          ? prev
          : [payload.entry, ...prev],
      );
    };

    socket.on('task:created', onTaskCreated);
    socket.on('task:updated', onTaskUpdated);
    socket.on('task:moved', onTaskMoved);
    socket.on('task:deleted', onTaskDeleted);
    socket.on('history:created', onHistoryCreated);

    return () => {
      socket.emit('project:leave', { projectId });
      socket.off('task:created', onTaskCreated);
      socket.off('task:updated', onTaskUpdated);
      socket.off('task:moved', onTaskMoved);
      socket.off('task:deleted', onTaskDeleted);
      socket.off('history:created', onHistoryCreated);
    };
  }, [socket, projectId]);

  const filteredTasks = useMemo(() => {
    return tasks
      .filter((t) => !statusFilter || t.status === statusFilter)
      .filter((t) => !priorityFilter || t.priority === priorityFilter)
      .filter((t) => {
        if (!assigneeFilter) return true;
        if (assigneeFilter === 'unassigned') return t.assigneeId === null;
        return t.assigneeId === assigneeFilter;
      });
  }, [tasks, statusFilter, priorityFilter, assigneeFilter]);

  async function handleCreateTask(values: {
    title: string;
    description: string;
    status: TaskStatus;
    priority: TaskPriority;
    dueDate: string | null;
    assigneeId: string | null;
  }) {
    if (!projectId) return;
    const res = await createTask(projectId, values);
    setTasks((prev) =>
      prev.some((t) => t.id === res.task.id) ? prev : [...prev, res.task],
    );
  }

  async function handleUpdateTask(values: {
    title: string;
    description: string;
    status: TaskStatus;
    priority: TaskPriority;
    dueDate: string | null;
    assigneeId: string | null;
  }) {
    if (!editingTask) return;
    const isOwner = project?.role === 'owner';
    const res = await updateTask(editingTask.id, {
      title: values.title,
      description: values.description || null,
      status: values.status,
      priority: values.priority,
      dueDate: values.dueDate,
      ...(isOwner ? { assigneeId: values.assigneeId } : {}),
    });
    setTasks((prev) =>
      prev.map((t) => (t.id === res.task.id ? res.task : t)),
    );
  }

  async function handleMoveStatus(taskId: string, nextStatus: TaskStatus) {
    setError(null);
    try {
      const res = await moveTask(taskId, { status: nextStatus });
      setTasks((prev) =>
        prev.map((t) => (t.id === res.task.id ? res.task : t)),
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo mover la tarea.',
      );
    }
  }

  async function handleDeleteTask(task: ProjectTask) {
    if (!window.confirm(`¿Eliminar la tarea "${task.title}"?`)) return;
    setError(null);
    try {
      await deleteTask(task.id);
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo eliminar la tarea.',
      );
    }
  }

  async function handleInvite(email: string) {
    if (!projectId) return;
    const res = await inviteProjectMember(projectId, email);
    setInvitations((prev) => [res.invitation, ...prev]);
  }

  async function handleRemoveMember(memberId: string) {
    if (!projectId) return;
    if (!window.confirm('¿Remover a este miembro del proyecto?')) return;
    await removeProjectMember(projectId, memberId);
    await loadProjectData();
  }

  async function handleDeleteProject() {
    if (!projectId || !project) return;
    if (
      !window.confirm(
        `¿Eliminar definitivamente el proyecto "${project.name}"?`,
      )
    ) {
      return;
    }
    await deleteProject(projectId);
    navigate('/projects', { replace: true });
  }

  if (loading) {
    return <p className="muted">Cargando tablero del proyecto...</p>;
  }

  if (!project) {
    return (
      <div className="stack-lg">
        <div className="alert alert-error">
          {error ?? 'No se encontró el proyecto.'}
        </div>
        <Link to="/projects">← Volver a Proyectos</Link>
      </div>
    );
  }

  const isOwner = project.role === 'owner';

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <div className="breadcrumb">
            <Link to="/projects">Proyectos</Link> / <span>{project.name}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <h1 className="page-title">{project.name}</h1>
            <span className="pill">{ROLE_LABELS[project.role]}</span>
          </div>
          {project.description && (
            <p className="page-subtitle">{project.description}</p>
          )}
        </div>

        <div className="row-right">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setMembersOpen(true)}
          >
            Miembros ({project.members.length})
          </button>
          {isOwner && (
            <button
              type="button"
              className="btn btn-primary btn-auto"
              onClick={() => setCreatingTask(true)}
            >
              + Nueva tarea
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="toolbar">
        <div className="view-tabs" role="tablist">
          <button
            type="button"
            className={
              viewMode === 'kanban' ? 'btn btn-primary btn-auto' : 'btn btn-secondary'
            }
            onClick={() => setViewMode('kanban')}
          >
            Tablero Kanban
          </button>
          <button
            type="button"
            className={
              viewMode === 'list' ? 'btn btn-primary btn-auto' : 'btn btn-secondary'
            }
            onClick={() => setViewMode('list')}
          >
            Vista Lista
          </button>
          <button
            type="button"
            className={
              viewMode === 'history' ? 'btn btn-primary btn-auto' : 'btn btn-secondary'
            }
            onClick={() => setViewMode('history')}
          >
            Historial y Auditoría ({history.length})
          </button>
        </div>

        {viewMode !== 'history' && (
          <div className="filters-bar">
            <select
              aria-label="Filtrar por estado"
              className="form-input filter-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Todos los estados</option>
              <option value="pending">Pendiente</option>
              <option value="in_progress">En progreso</option>
              <option value="completed">Completada</option>
            </select>

            <select
              aria-label="Filtrar por prioridad"
              className="form-input filter-select"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
            >
              <option value="">Todas las prioridades</option>
              <option value="high">Alta</option>
              <option value="medium">Media</option>
              <option value="low">Baja</option>
            </select>

            <select
              aria-label="Filtrar por asignado"
              className="form-input filter-select"
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
            >
              <option value="">Todos los asignados</option>
              <option value="unassigned">Sin asignar</option>
              {project.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>

            {(statusFilter || priorityFilter || assigneeFilter) && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setStatusFilter('');
                  setPriorityFilter('');
                  setAssigneeFilter('');
                }}
              >
                Limpiar
              </button>
            )}
          </div>
        )}
      </div>

      {viewMode === 'kanban' && (
        <KanbanBoard
          tasks={filteredTasks}
          isOwner={isOwner}
          currentUserId={user?.id ?? ''}
          onMoveStatus={handleMoveStatus}
          onEditTask={setEditingTask}
          onDeleteTask={(t) => void handleDeleteTask(t)}
        />
      )}

      {viewMode === 'list' && (
        <TaskListView
          tasks={filteredTasks}
          isOwner={isOwner}
          currentUserId={user?.id ?? ''}
          onMoveStatus={handleMoveStatus}
          onEditTask={setEditingTask}
          onDeleteTask={(t) => void handleDeleteTask(t)}
        />
      )}

      {viewMode === 'history' && <ProjectHistoryPanel history={history} />}

      {creatingTask && (
        <TaskFormModal
          mode="create"
          members={project.members}
          isOwner={isOwner}
          onClose={() => setCreatingTask(false)}
          onSave={handleCreateTask}
        />
      )}

      {editingTask && (
        <TaskFormModal
          mode="edit"
          task={editingTask}
          members={project.members}
          isOwner={isOwner}
          onClose={() => setEditingTask(null)}
          onSave={handleUpdateTask}
        />
      )}

      {membersOpen && (
        <ProjectMembersModal
          projectName={project.name}
          isOwner={isOwner}
          members={project.members}
          invitations={invitations}
          onClose={() => setMembersOpen(false)}
          onInvite={handleInvite}
          onRemoveMember={handleRemoveMember}
          onDeleteProject={handleDeleteProject}
        />
      )}
    </div>
  );
}
