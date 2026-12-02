import type { TaskStatus } from '../../api/dashboard';
import type { ProjectTask } from '../../api/tasks';
import {
  formatShortDate,
  PRIORITY_LABELS,
  STATUS_LABELS,
} from '../../utils/labels';

interface TaskListViewProps {
  tasks: ProjectTask[];
  isOwner: boolean;
  currentUserId: string;
  onMoveStatus: (taskId: string, nextStatus: TaskStatus) => Promise<void>;
  onEditTask: (task: ProjectTask) => void;
  onDeleteTask: (task: ProjectTask) => void;
}

export function TaskListView({
  tasks,
  isOwner,
  currentUserId,
  onMoveStatus,
  onEditTask,
  onDeleteTask,
}: TaskListViewProps) {
  if (tasks.length === 0) {
    return (
      <div className="card">
        <p className="muted" style={{ margin: 0 }}>
          No hay tareas que coincidan con los filtros seleccionados.
        </p>
      </div>
    );
  }

  return (
    <div className="card table-wrap">
      <table className="tasks-table">
        <thead>
          <tr>
            <th>Tarea</th>
            <th>Estado</th>
            <th>Prioridad</th>
            <th>Asignado</th>
            <th>Fecha límite</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => {
            const editable = isOwner || task.assigneeId === currentUserId;
            return (
              <tr key={task.id}>
                <td>
                  <strong>{task.title}</strong>
                  {task.description && (
                    <div className="row-meta">{task.description}</div>
                  )}
                </td>
                <td>
                  {editable ? (
                    <select
                      aria-label={`Estado de ${task.title}`}
                      className="status-select"
                      value={task.status}
                      onChange={(e) =>
                        void onMoveStatus(task.id, e.target.value as TaskStatus)
                      }
                    >
                      <option value="pending">Pendiente</option>
                      <option value="in_progress">En progreso</option>
                      <option value="completed">Completada</option>
                    </select>
                  ) : (
                    <span className="pill">{STATUS_LABELS[task.status]}</span>
                  )}
                </td>
                <td>
                  <span className={`pill priority-${task.priority}`}>
                    {PRIORITY_LABELS[task.priority]}
                  </span>
                </td>
                <td>
                  {task.assignee ? task.assignee.name : 'Sin asignar'}
                </td>
                <td>{formatShortDate(task.dueDate)}</td>
                <td>
                  <div className="row-right">
                    {editable && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onEditTask(task)}
                      >
                        Editar
                      </button>
                    )}
                    {isOwner && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => onDeleteTask(task)}
                      >
                        Eliminar
                      </button>
                    )}
                    {!editable && !isOwner && (
                      <span className="muted">Solo lectura</span>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
