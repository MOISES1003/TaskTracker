import { useState, type FormEvent } from 'react';
import type { TaskPriority, TaskStatus } from '../../api/dashboard';
import type { ProjectMember } from '../../api/projects';
import type { ProjectTask } from '../../api/tasks';

interface TaskFormModalProps {
  mode: 'create' | 'edit';
  task?: ProjectTask;
  members: ProjectMember[];
  isOwner: boolean;
  onClose: () => void;
  onSave: (values: {
    title: string;
    description: string;
    status: TaskStatus;
    priority: TaskPriority;
    dueDate: string | null;
    assigneeId: string | null;
  }) => Promise<void>;
}

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  return iso.slice(0, 10);
}

export function TaskFormModal({
  mode,
  task,
  members,
  isOwner,
  onClose,
  onSave,
}: TaskFormModalProps) {
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'pending');
  const [priority, setPriority] = useState<TaskPriority>(
    task?.priority ?? 'medium',
  );
  const [dueDate, setDueDate] = useState(toDateInputValue(task?.dueDate));
  const [assigneeId, setAssigneeId] = useState(task?.assigneeId ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await onSave({
        title: title.trim(),
        description: description.trim(),
        status,
        priority,
        dueDate: dueDate ? new Date(`${dueDate}T12:00:00Z`).toISOString() : null,
        assigneeId: assigneeId || null,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo guardar la tarea.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <h2>{mode === 'create' ? 'Nueva tarea' : 'Editar tarea'}</h2>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cerrar
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="task-title">
              Título
            </label>
            <input
              id="task-title"
              className="form-input"
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="task-desc">
              Descripción
            </label>
            <textarea
              id="task-desc"
              className="form-input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="two-col-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="task-status">
                Estado
              </label>
              <select
                id="task-status"
                className="form-input"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
              >
                <option value="pending">Pendiente</option>
                <option value="in_progress">En progreso</option>
                <option value="completed">Completada</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="task-priority">
                Prioridad
              </label>
              <select
                id="task-priority"
                className="form-input"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
              >
                <option value="low">Baja</option>
                <option value="medium">Media</option>
                <option value="high">Alta</option>
              </select>
            </div>
          </div>

          <div className="two-col-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="task-due">
                Fecha límite
              </label>
              <input
                id="task-due"
                className="form-input"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="task-assignee">
                Asignado a
              </label>
              <select
                id="task-assignee"
                className="form-input"
                value={assigneeId}
                disabled={!isOwner}
                onChange={(e) => setAssigneeId(e.target.value)}
              >
                <option value="">Sin asignar</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.email})
                  </option>
                ))}
              </select>
              {!isOwner && (
                <span className="muted">
                  Solo el dueño del proyecto puede reasignar tareas.
                </span>
              )}
            </div>
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-auto"
              disabled={submitting}
            >
              {submitting ? 'Guardando...' : 'Guardar tarea'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
