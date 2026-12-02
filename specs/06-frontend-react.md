# 06 - Especificación del Frontend (React + Vite + TypeScript)

## 1. Arquitectura General
- SPA en `/frontend` con React + Vite + TypeScript.
- Comunicación REST con el backend usando `VITE_API_URL` (nunca URLs de credenciales hardcodeadas).
- Cliente Socket.io conectado con el JWT almacenado en sesión del navegador al iniciar sesión y desconectado al cerrar sesión.
- Toda la interfaz, etiquetas, estados (`Pendiente`, `En progreso`, `Completada`), prioridades (`Baja`, `Media`, `Alta`) y mensajes de error se muestran en **español**.

## 2. Rutas y Pantallas

### Públicas
- **`/login`:** Formulario de correo y contraseña. Redirige a `/dashboard` al iniciar sesión.
- **`/register`:** Formulario de nombre, correo y contraseña (mín. 8 caracteres). Si el backend responde `USER_LIMIT_REACHED` (límite de 20 usuarios), muestra un aviso destacado claro explicando que la aplicación alcanzó su cupo máximo de 20 usuarios.

### Privadas (requieren sesión activa; si no, redirigen a `/login`)
- **Barra de navegación superior común:**
  - Enlaces a **Dashboard** (`/dashboard`) y **Proyectos** (`/projects`).
  - **Campanita de notificaciones:** muestra badge con cantidad no leída, desplegable con notificaciones recientes y botón "Marcar todas como leídas".
  - **Invitaciones pendientes:** acceso directo (en barra superior o sección en proyectos/dashboard) para aceptar o rechazar invitaciones recibidas.
  - Nombre del usuario actual y botón **Cerrar sesión**.

- **`/dashboard` (Inicio tras login):**
  - Tarjetas de métricas: Mis tareas pendientes, En progreso, Completadas, Vencidas y Total de proyectos.
  - Bloque **"Mis tareas asignadas"** con enlace directo al proyecto correspondiente y marcador visual si está vencida.
  - Bloque **"Resumen de proyectos"** con rol (`Dueño` / `Miembro`) y conteo de tareas por estado.

- **`/projects`:**
  - Listado de proyectos donde participa el usuario.
  - Formulario/modal **"Crear proyecto"** (nombre y descripción opcional).
  - Sección **"Invitaciones pendientes"** para aceptar o rechazar invitaciones recibidas.

- **`/projects/:projectId`:**
  - **Cabecera del proyecto:** título, descripción, rol del usuario actual y botón de gestionar miembros (visible para el `owner`: invitar por correo, ver invitaciones pendientes, remover miembros o eliminar proyecto).
  - **Selector de vista:** alternar entre **Tablero Kanban** y **Vista Lista/Tabla**.
  - **Barra de filtros (sin buscador de texto):**
    - Select de **Estado** (`Todos`, `Pendiente`, `En progreso`, `Completada`).
    - Select de **Prioridad** (`Todas`, `Baja`, `Media`, `Alta`).
    - Select de **Asignado** (`Todos`, `Sin asignar`, o miembros del proyecto).
  - **Botón "Nueva tarea":** visible solo si el usuario actual es `owner`.
  - **Vista Kanban:** 3 columnas fijas (`Pendiente`, `En progreso`, `Completada`). Permite cambiar estado de tarea mediante arrastrar y soltar o selector/botón rápido únicamente si el usuario tiene permiso (`owner` o usuario asignado a esa tarea).
  - **Vista Lista/Tabla:** muestra las mismas tareas filtradas en filas con título, estado, prioridad, asignado, fecha límite y acciones disponibles según permiso.
  - **Panel / Pestaña de Historial y Auditoría:** lista cronológica visible para todos los miembros mostrando quién creó, editó, asignó, movió (`Pendiente → En progreso`) o eliminó cada tarea y en qué fecha/hora.

## 3. Comportamiento en Tiempo Real (Frontend)
- Al entrar en `/projects/:projectId`, el frontend emite `project:join` y al salir emite `project:leave`.
- Cuando llegan eventos `task:created`, `task:updated`, `task:moved`, `task:deleted` o `history:created`, el estado de React se actualiza inmediatamente sin recargar la página.
- Cuando llega `notification:new`, incrementa el contador de la campanita y agrega la notificación al listado.
