import type { TaskStatus } from '../../api/dashboard';
import type { TaskHistoryEntry } from '../../api/tasks';
import { formatDateTime, STATUS_LABELS } from '../../utils/labels';

function describeHistoryEntry(entry: TaskHistoryEntry): string {
  const changes = entry.changes as Record<string, unknown>;

  if (entry.action === 'created') {
    return `creó la tarea "${entry.taskTitle}"`;
  }

  if (entry.action === 'deleted') {
    return `eliminó la tarea "${entry.taskTitle}"`;
  }

  if (entry.action === 'status_changed') {
    const st = changes.status as
      | { from?: TaskStatus; to?: TaskStatus }
      | undefined;
    const fromLabel = st?.from ? STATUS_LABELS[st.from] : '';
    const toLabel = st?.to ? STATUS_LABELS[st.to] : '';
    if (fromLabel && toLabel) {
      return `movió "${entry.taskTitle}" de ${fromLabel} a ${toLabel}`;
    }
    return `cambió el estado de "${entry.taskTitle}"`;
  }

  if (entry.action === 'assigned') {
    const names = changes.assigneeName as
      | { from?: string | null; to?: string | null }
      | undefined;
    if (names?.to) {
      return `asignó "${entry.taskTitle}" a ${names.to}`;
    }
    return `quitó la asignación de "${entry.taskTitle}"`;
  }

  const fields = Object.keys(changes);
  if (fields.length > 0) {
    return `actualizó "${entry.taskTitle}" (${fields.join(', ')})`;
  }
  return `actualizó "${entry.taskTitle}"`;
}

export function ProjectHistoryPanel({
  history,
}: {
  history: TaskHistoryEntry[];
}) {
  return (
    <section className="card">
      <div className="card-header">
        <h2>Historial y auditoría de movimientos</h2>
        <span className="muted">{history.length} evento(s)</span>
      </div>

      {history.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          Todavía no hay movimientos registrados en este proyecto.
        </p>
      ) : (
        <ul className="simple-list">
          {history.map((entry) => (
            <li key={entry.id} className="list-row">
              <div>
                <strong>{entry.actorName}</strong>{' '}
                <span>{describeHistoryEntry(entry)}</span>
              </div>
              <span className="muted">{formatDateTime(entry.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
