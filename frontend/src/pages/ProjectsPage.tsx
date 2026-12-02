import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client';
import {
  createProject,
  fetchProjects,
  fetchUserInvitations,
  respondInvitation,
  type ProjectInvitation,
  type ProjectSummary,
} from '../api/projects';
import { ROLE_LABELS } from '../utils/labels';

export function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [invitations, setInvitations] = useState<ProjectInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [projRes, invRes] = await Promise.all([
        fetchProjects(),
        fetchUserInvitations(),
      ]);
      setProjects(projRes.projects);
      setInvitations(invRes.invitations);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudieron cargar los proyectos.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setCreating(true);
    try {
      const res = await createProject({
        name,
        description: description.trim() || undefined,
      });
      setProjects((prev) => [res.project, ...prev]);
      setName('');
      setDescription('');
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo crear el proyecto.',
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleRespond(
    invitationId: string,
    action: 'accept' | 'reject',
  ) {
    setRespondingId(invitationId);
    try {
      await respondInvitation(invitationId, action);
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo responder la invitación.',
      );
    } finally {
      setRespondingId(null);
    }
  }

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Proyectos</h1>
          <p className="page-subtitle">
            Crea espacios de trabajo o responde invitaciones de tu equipo.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {invitations.length > 0 && (
        <section className="card">
          <div className="card-header">
            <h2>Invitaciones pendientes</h2>
            <span className="pill pill-warning">{invitations.length}</span>
          </div>
          <ul className="simple-list">
            {invitations.map((inv) => (
              <li key={inv.id} className="list-row">
                <div>
                  <strong className="row-title">{inv.projectName}</strong>
                  <div className="row-meta">
                    Invitado por {inv.invitedByUserName}
                  </div>
                </div>
                <div className="row-right">
                  <button
                    type="button"
                    className="btn btn-primary btn-auto"
                    disabled={respondingId === inv.id}
                    onClick={() => void handleRespond(inv.id, 'accept')}
                  >
                    Aceptar
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={respondingId === inv.id}
                    onClick={() => void handleRespond(inv.id, 'reject')}
                  >
                    Rechazar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="two-col-grid projects-layout">
        <section className="card">
          <h2 style={{ marginTop: 0 }}>Nuevo proyecto</h2>
          {formError && <div className="alert alert-error">{formError}</div>}

          <form onSubmit={handleCreateProject}>
            <div className="form-group">
              <label className="form-label" htmlFor="proj-name">
                Nombre del proyecto
              </label>
              <input
                id="proj-name"
                className="form-input"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Lanzamiento Web"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="proj-desc">
                Descripción (opcional)
              </label>
              <textarea
                id="proj-desc"
                className="form-input"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Objetivo breve del proyecto..."
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={creating}
            >
              {creating ? 'Creando...' : 'Crear proyecto'}
            </button>
          </form>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>Mis proyectos</h2>
            <span className="muted">{projects.length} proyecto(s)</span>
          </div>

          {loading ? (
            <p className="muted">Cargando proyectos...</p>
          ) : projects.length === 0 ? (
            <p className="muted">
              Aún no perteneces a ningún proyecto. Crea uno nuevo desde el
              formulario.
            </p>
          ) : (
            <div className="projects-cards">
              {projects.map((project) => (
                <article key={project.id} className="project-item">
                  <div className="project-item-top">
                    <Link
                      to={`/projects/${project.id}`}
                      className="row-title"
                    >
                      {project.name}
                    </Link>
                    <span className="pill">{ROLE_LABELS[project.role]}</span>
                  </div>
                  {project.description && (
                    <p className="project-desc">{project.description}</p>
                  )}
                  <div className="project-item-foot">
                    <span className="muted">
                      {project.memberCount} miembro(s) · {project.taskCount}{' '}
                      tarea(s)
                    </span>
                    <Link to={`/projects/${project.id}`}>Abrir tablero →</Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
