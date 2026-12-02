import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from '../api/notifications';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { formatDateTime } from '../utils/labels';

export function AppLayout() {
  const { user, logout } = useAuth();
  const { socket, connected } = useSocket();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetchNotifications()
      .then((res) => {
        if (!active) return;
        setNotifications(res.notifications);
        setUnreadCount(res.unreadCount);
      })
      .catch(() => {
        // Silencioso en caso de fallo transitorio al cargar
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!socket) return;

    const handleNewNotification = (payload: {
      notification: AppNotification;
    }) => {
      setNotifications((prev) =>
        [payload.notification, ...prev].slice(0, 30),
      );
      setUnreadCount((prev) => prev + 1);
    };

    socket.on('notification:new', handleNewNotification);
    return () => {
      socket.off('notification:new', handleNewNotification);
    };
  }, [socket]);

  async function handleNotificationClick(item: AppNotification) {
    if (!item.isRead) {
      try {
        await markNotificationRead(item.id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      } catch {
        // Continuamos con la navegación
      }
    }

    setBellOpen(false);
    if (item.type === 'project_invitation') {
      navigate('/projects');
    } else if (item.projectId) {
      navigate(`/projects/${item.projectId}`);
    }
  }

  async function handleMarkAllRead() {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignorado
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <NavLink to="/dashboard" className="brand">
            TaskTracker
          </NavLink>
          <nav className="nav-links">
            <NavLink
              to="/dashboard"
              className={({ isActive }) =>
                isActive ? 'nav-link active' : 'nav-link'
              }
            >
              Dashboard
            </NavLink>
            <NavLink
              to="/projects"
              className={({ isActive }) =>
                isActive ? 'nav-link active' : 'nav-link'
              }
            >
              Proyectos
            </NavLink>
          </nav>
        </div>

        <div className="topbar-right">
          <span
            className={connected ? 'ws-badge online' : 'ws-badge offline'}
            title={
              connected
                ? 'Conectado en tiempo real'
                : 'Desconectado del canal en tiempo real'
            }
          >
            {connected ? 'En vivo' : 'Sin conexión'}
          </span>

          <div className="bell-container">
            <button
              type="button"
              className="btn btn-secondary bell-btn"
              onClick={() => setBellOpen((prev) => !prev)}
              aria-label="Notificaciones"
            >
              Notificaciones
              {unreadCount > 0 && (
                <span className="badge-count">{unreadCount}</span>
              )}
            </button>

            {bellOpen && (
              <div className="bell-dropdown">
                <div className="bell-header">
                  <strong>Notificaciones</strong>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => void handleMarkAllRead()}
                    >
                      Marcar todas como leídas
                    </button>
                  )}
                </div>

                {notifications.length === 0 ? (
                  <p className="bell-empty">No tienes notificaciones.</p>
                ) : (
                  <ul className="bell-list">
                    {notifications.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={
                            item.isRead ? 'bell-item read' : 'bell-item unread'
                          }
                          onClick={() => void handleNotificationClick(item)}
                        >
                          <span className="bell-msg">{item.message}</span>
                          <span className="bell-time">
                            {formatDateTime(item.createdAt)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <span className="user-pill">{user?.name}</span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void logout()}
          >
            Cerrar sesión
          </button>
        </div>
      </header>

      <main className="container">
        <Outlet />
      </main>
    </div>
  );
}
