import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLimitReached(false);
    setSubmitting(true);

    try {
      await register(name, email, password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'USER_LIMIT_REACHED') {
          setLimitReached(true);
        }
        setError(err.message);
      } else {
        setError('No se pudo completar el registro. Intenta nuevamente.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-wrapper">
      <section className="auth-card">
        <h1 className="auth-title">Crear cuenta</h1>
        <p className="auth-subtitle">
          Únete a TaskTracker (cupo máximo de 20 usuarios registrados).
        </p>

        {limitReached && (
          <div className="alert alert-warning" role="alert">
            <strong>Cupo completo:</strong> Esta aplicación de práctica alcanzó
            el límite máximo de <strong>20 usuarios registrados</strong> y no
            permite crear nuevas cuentas por el momento.
          </div>
        )}

        {error && !limitReached && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-name">
              Nombre completo
            </label>
            <input
              id="reg-name"
              className="form-input"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ana García"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-email">
              Correo electrónico
            </label>
            <input
              id="reg-email"
              className="form-input"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ana@correo.com"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-password">
              Contraseña (mínimo 8 caracteres)
            </label>
            <input
              id="reg-password"
              className="form-input"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting ? 'Creando cuenta...' : 'Registrarme'}
          </button>
        </form>

        <p className="auth-footer">
          ¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link>
        </p>
      </section>
    </main>
  );
}
