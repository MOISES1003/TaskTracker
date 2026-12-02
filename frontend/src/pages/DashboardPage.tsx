import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client';
import { fetchDashboard, type DashboardResponse } from '../api/dashboard';
import {
  formatShortDate,
  PRIORITY_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
} from '../utils/labels';

export function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchDashboard()
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'No se pudo cargar el resumen del dashboard.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <p className="muted">Cargando métricas del dashboard...</p>;
  }

  if (error || !data) {
    return (
      <div className="alert alert-error">
        {error ?? 'No hay datos disponibles.'}
      </div>
    );
  }

  const { summary, myAssignedTasks, projectsSummary } = data;

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">
            Resumen general de tus tareas asignadas y proyectos compartidos.
          </p>
        </div>
        <Link to="/projects" className="btn btn-primary btn-auto">
          Ir a Proyectos
        </Link>
      </div>

      {summary.pendingInvitations > 0 && (
        <div className="alert alert-warning">
          Tienes <strong>{summary.pendingInvitations}</strong> invitación(es)
          pendiente(s) a proyectos.{' '}
          <Link to="/projects">Revisar invitaciones</Link>
        </div>
      )}

      <section className="metrics-grid">
        <article className="metric-card">
          <span className="metric-label">Mis tareas pendientes</span>
          <strong className="metric-value">{summary.myTasks.pending}</strong>
        </article>
        <article className="metric-card">
          <span className="metric-label">Mis tareas en progreso</span>
          <strong className="metric-value">{summary.myTasks.inProgress}</strong>
        </article>
        <article className="metric-card">
          <span className="metric-label">Mis tareas completadas</span>
          <strong className="metric-value">{summary.myTasks.completed}</strong>
        </article>
        <article className="metric-card metric-danger">
          <span className="metric-label">Tareas vencidas</span>
          <strong className="metric-value">{summary.myTasks.overdue}</strong>
        </article>
        <article className="metric-card">
          <span className="metric-label">Proyectos activos</span>
          <strong className="metric-value">{summary.totalProjects}</strong>
        </article>
      </section>

      <div className="two-col-grid">
        <section className="card">
          <div className="card-header">
            <h2>Mis tareas asignadas</h2>
            <span className="muted">
              {myAssignedTasks.length} abierta(s)
            </span>
          </div>

          {myAssignedTasks.length === 0 ? (
            <p className="muted">
              No tienes tareas abiertas asignadas en este momento.
            </p>
          ) : (
            <ul className="simple-list">
              {myAssignedTasks.map((task) => (
                <li key={task.id} className="list-row">
                  <div>
                    <Link
                      to={`/projects/${task.project.id}`}
                      className="row-title"
                    >
                      {task.title}
                    </Link>
                    <div className="row-meta">
                      <span>{task.project.name}</span> ·{' '}
                      <span>{STATUS_LABELS[task.status]}</span> ·{' '}
                      <span>Prioridad {PRIORITY_LABELS[task.priority]}</span>
                    </div>
                  </div>
                  <div className="row-right">
                    {task.isOverdue && (
                      <span className="pill pill-danger">Vencida</span>
                    )}
                    <span className="muted">
                      {formatShortDate(task.dueDate)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h2>Resumen de proyectos</h2>
            <span className="muted">
              Espacio global: {summary.workspaceTasks.pending} pend. /{' '}
              {summary.workspaceTasks.inProgress} prog. /{' '}
              {summary.workspaceTasks.completed} comp.
            </span>
          </div>

          {projectsSummary.length === 0 ? (
            <p className="muted">
              Todavía no participas en ningún proyecto.{' '}
              <Link to="/projects">Crea el primero</Link>.
            </p>
          ) : (
            <ul className="simple-list">
              {projectsSummary.map((proj) => (
                <li key={proj.id} className="list-row">
                  <div>
                    <Link to={`/projects/${proj.id}`} className="row-title">
                      {proj.name}
                    </Link>
                    <div className="row-meta">
                      Rol: {ROLE_LABELS[proj.role]}
                    </div>
                  </div>
                  <div className="row-right">
                    <span className="pill">
                      {proj.taskCounts.pending} pend.
                    </span>
                    <span className="pill">
                      {proj.taskCounts.inProgress} prog.
                    </span>
                    <span className="pill">
                      {proj.taskCounts.completed} comp.
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
