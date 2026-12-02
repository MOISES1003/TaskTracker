import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/** Protege rutas privadas redirigiendo a /login si no hay sesión activa. */
export function ProtectedRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="loading-screen">Verificando sesión...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

/** Evita que usuarios ya autenticados entren a /login o /register. */
export function PublicOnlyRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="loading-screen">Cargando...</div>;
  }

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
