import { useState, type FormEvent } from 'react';
import type { ProjectInvitation, ProjectMember } from '../../api/projects';
import { ROLE_LABELS } from '../../utils/labels';

interface ProjectMembersModalProps {
  projectName: string;
  isOwner: boolean;
  members: ProjectMember[];
  invitations: ProjectInvitation[];
  onClose: () => void;
  onInvite: (email: string) => Promise<void>;
  onRemoveMember: (userId: string) => Promise<void>;
  onDeleteProject: () => Promise<void>;
}

export function ProjectMembersModal({
  projectName,
  isOwner,
  members,
  invitations,
  onClose,
  onInvite,
  onRemoveMember,
  onDeleteProject,
}: ProjectMembersModalProps) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleInviteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      await onInvite(email);
      setEmail('');
      setFeedback('Invitación enviada dentro de la app.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo enviar la invitación.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <div className="modal-header">
          <h2>Miembros · {projectName}</h2>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cerrar
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {feedback && <div className="alert alert-success">{feedback}</div>}

        {isOwner && (
          <form onSubmit={handleInviteSubmit} className="invite-form">
            <label className="form-label" htmlFor="invite-email">
              Invitar miembro registrado (por correo)
            </label>
            <div className="invite-row">
              <input
                id="invite-email"
                className="form-input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="companero@correo.com"
              />
              <button
                type="submit"
                className="btn btn-primary btn-auto"
                disabled={submitting}
              >
                {submitting ? 'Enviando...' : 'Invitar'}
              </button>
            </div>
          </form>
        )}

        <div className="stack-md">
          <div>
            <h3>Miembros activos ({members.length})</h3>
            <ul className="simple-list">
              {members.map((m) => (
                <li key={m.id} className="list-row">
                  <div>
                    <div className="row-title">{m.name}</div>
                    <div className="row-meta">{m.email}</div>
                  </div>
                  <div className="row-right">
                    <span className="pill">{ROLE_LABELS[m.role]}</span>
                    {isOwner && m.role === 'member' && (
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => void onRemoveMember(m.id)}
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {isOwner && invitations.length > 0 && (
            <div>
              <h3>Invitaciones pendientes ({invitations.length})</h3>
              <ul className="simple-list">
                {invitations.map((inv) => (
                  <li key={inv.id} className="list-row">
                    <div>
                      <div className="row-title">{inv.invitedUserName}</div>
                      <div className="row-meta">{inv.invitedUserEmail}</div>
                    </div>
                    <span className="pill pill-warning">Pendiente</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {isOwner && (
            <div className="danger-zone">
              <span className="muted">
                Eliminar el proyecto borrará sus tareas e historial de forma
                permanente.
              </span>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void onDeleteProject()}
              >
                Eliminar proyecto
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
