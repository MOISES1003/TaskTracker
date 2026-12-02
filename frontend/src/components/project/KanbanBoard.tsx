import { useState } from 'react';
import type { TaskStatus } from '../../api/dashboard';
import type { ProjectTask } from '../../api/tasks';
import {
  formatShortDate,
  PRIORITY_LABELS,
  STATUS_LABELS,
} from '../../utils/labels';

const COLUMNS: TaskStatus[] = ['pending', 'in_progress', 'completed'];

interface KanbanBoardProps {
  tasks: ProjectTask[];
  isOwner: boolean;
  currentUserId: string;
  onMoveStatus: (taskId: string, nextStatus: TaskStatus) => Promise<void>;
  onEditTask: (task: ProjectTask) => void;
  onDeleteTask: (task: ProjectTask) => void;
}

export function KanbanBoard({
  tasks,
  isOwner,
  currentUserId,
  onMoveStatus,
  onEditTask,
  onDeleteTask,
}: KanbanBoardProps) {
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

  function canModify(task: ProjectTask): boolean {
    return isOwner || task.assigneeId === currentUserId;
  }

  return (
    <div className="kanban-grid">
      {COLUMNS.map((colStatus) => {
        const colTasks = tasks.filter((t) => t.status === colStatus);
        return (
          <section
            key={colStatus}
            className={
              dragOverColumn === colStatus
                ? 'kanban-col drag-over'
                : 'kanban-col'
            }
            onDragOver={(e) => {
              if (!draggingTaskId) return;
              e.preventDefault();
              setDragOverColumn(colStatus);
            }}
            onDragLeave={() => {
              if (dragOverColumn === colStatus) setDragOverColumn(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const droppedId =
                e.dataTransfer.getData('text/plain') || draggingTaskId;
              setDragOverColumn(null);
              setDraggingTaskId(null);
              if (!droppedId) return;
              const target = tasks.find((t) => t.id === droppedId);
              if (!target || target.status === colStatus || !canModify(target)) {
                return;
              }
              void onMoveStatus(target.id, colStatus);
            }}
          >
            <header className="kanban-col-header">
              <h3>{STATUS_LABELS[colStatus]}</h3>
              <span className="pill">{colTasks.length}</span>
            </header>

            <div className="kanban-cards">
              {colTasks.length === 0 ? (
                <p className="kanban-empty">Sin tareas en esta columna</p>
              ) : (
                colTasks.map((task) => {
                  const editable = canModify(task);
                  return (
                    <article
                      key={task.id}
                      className={
                        editable ? 'task-card draggable' : 'task-card'
                      }
                      draggable={editable}
                      onDragStart={(e) => {
                        if (!editable) return;
                        setDraggingTaskId(task.id);
                        e.dataTransfer.setData('text/plain', task.id);
                      }}
                      onDragEnd={() => {
                        setDraggingTaskId(null);
                        setDragOverColumn(null);
                      }}
                    >
                      <div className="task-card-top">
                        <strong>{task.title}</strong>
                        <span className={`pill priority-${task.priority}`}>
                          {PRIORITY_LABELS[task.priority]}
                        </span>
                      </div>

                      {task.description && (
                        <p className="task-desc">{task.description}</p>
                      )}

                      <div className="task-meta">
                        <span>
                          {task.assignee ? task.assignee.name : 'Sin asignar'}
                        </span>
                        <span>{formatShortDate(task.dueDate)}</span>
                      </div>

                      {(editable || isOwner) && (
                        <div className="task-actions">
                          {editable && (
                            <>
                              <select
                                aria-label={`Cambiar estado de ${task.title}`}
                                className="status-select"
                                value={task.status}
                                onChange={(e) =>
                                  void onMoveStatus(
                                    task.id,
                                    e.target.value as TaskStatus,
                                  )
                                }
                              >
                                <option value="pending">Pendiente</option>
                                <option value="in_progress">En progreso</option>
                                <option value="completed">Completada</option>
                              </select>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => onEditTask(task)}
                              >
                                Editar
                              </button>
                            </>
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
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
