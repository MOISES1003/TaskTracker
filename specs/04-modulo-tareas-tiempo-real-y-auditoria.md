# 04 - Módulo de Tareas, Tiempo Real (WebSockets) y Auditoría

## 1. Reglas de Negocio y Permisos de Tareas
1. **Estados fijos permitidos:** `'pending'` (Pendiente), `'in_progress'` (En progreso), `'completed'` (Completada). No existen estados personalizados por proyecto.
2. **Prioridades permitidas:** `'low'` (Baja), `'medium'` (Media), `'high'` (Alta).
3. **Permisos dentro del proyecto:**
   - **Ver tareas e historial:** cualquier miembro del proyecto (`owner` o `member`).
   - **Crear tarea:** **solo el `owner`** del proyecto. Si especifica `assigneeId`, ese usuario debe ser miembro activo del proyecto (`400` si no pertenece).
   - **Asignar / Reasignar tarea (`assigneeId`):** **solo el `owner`** del proyecto.
   - **Editar tarea / Cambiar estado y posición:** permitido para el **`owner`** del proyecto **o** para el **usuario asignado (`assignee_id === currentUser.id`)**. Un `member` asignado no puede reasignar la tarea a otra persona (`403` si intenta cambiar `assigneeId`).
   - **Eliminar tarea:** **solo el `owner`** del proyecto.
4. **Filtros (sin búsqueda por texto):**
   - El listado soporta filtros por `status`, `priority` y `assigneeId` (incluyendo valor especial `unassigned` para tareas sin asignar). No hay parámetro de búsqueda por texto libre.

## 2. Endpoints HTTP (todos requieren JWT)

### Tareas
- **`GET /api/projects/:projectId/tasks`**
  - Requiere ser miembro del proyecto.
  - Query params opcionales: `status`, `priority`, `assigneeId`.
  - Devuelve tareas ordenadas por `position ASC, created_at ASC`, incluyendo datos básicos del asignado (`id`, `name`, `email`).
- **`POST /api/projects/:projectId/tasks`**
  - Requiere ser `owner`.
  - **Body:** `{ "title": string, "description"?: string, "status"?: "pending"|"in_progress"|"completed", "priority"?: "low"|"medium"|"high", "dueDate"?: string|null, "assigneeId"?: string|null }`
  - Crea la tarea, registra evento `'created'` (y `'assigned'` si aplica) en `task_history`, crea notificación `task_assigned` si se asignó a otro miembro, y emite evento en tiempo real.
- **`PATCH /api/tasks/:taskId`**
  - Requiere ser `owner` o el usuario actualmente asignado (`assignee_id`).
  - Solo el `owner` puede modificar `assigneeId`.
  - Actualiza campos enviados, registra los cambios en `task_history`, genera notificaciones si aplica (asignación o cambio de estado) y emite evento en tiempo real.
- **`PATCH /api/tasks/:taskId/move`** (o cambio de estado/posición en Kanban)
  - Requiere ser `owner` o usuario asignado.
  - **Body:** `{ "status": "pending"|"in_progress"|"completed", "position"?: number }`
  - Actualiza estado/posición y `updated_at`, inserta en `task_history` con `action = 'status_changed'` y `{ from: anterior, to: nuevo }`, y emite `task:moved` por Socket.io.
- **`DELETE /api/tasks/:taskId`**
  - Requiere ser `owner`.
  - Registra `'deleted'` en `task_history` (conservando `task_title` y `project_id`), elimina la tarea y emite `task:deleted`.

### Historial y Auditoría
- **`GET /api/projects/:projectId/history`**
  - Requiere ser miembro del proyecto.
  - Devuelve la lista cronológica descendente (`created_at DESC`) de registros en `task_history` con `actor` (`id`, `name`), `taskId`, `taskTitle`, `action`, `changes` y `createdAt`, para que todo el equipo vea quién movió o modificó cada tarea.
- **`GET /api/tasks/:taskId/history`**
  - Requiere ser miembro del proyecto de esa tarea.
  - Devuelve el historial específico de esa tarea.

## 3. Tiempo Real con Socket.io
1. **Autenticación del Socket:**
   - El cliente envía el JWT en `auth: { token }`. El servidor valida el JWT en el middleware de Socket.io; si es inválido, rechaza la conexión.
   - Al conectar, el socket se une automáticamente a su sala personal `user:<userId>` (para notificaciones en vivo).
2. **Salas de Proyecto:**
   - Evento cliente -> servidor: `project:join` con `{ projectId }`. El servidor verifica en `project_members` que el usuario pertenezca al proyecto antes de hacer `socket.join("project:" + projectId)`.
   - Evento cliente -> servidor: `project:leave` con `{ projectId }`.
3. **Eventos emitidos por el servidor a `project:<projectId>`:**
   - `task:created`: `{ task }`
   - `task:updated`: `{ task }`
   - `task:moved`: `{ taskId, status, position, updatedBy }`
   - `task:deleted`: `{ taskId }`
   - `history:created`: `{ entry }` (registro de auditoría listo para mostrarse en el panel de historial en vivo).

## 4. Criterios de Aceptación (Pruebas Vitest)
- Un miembro no asignado ni dueño recibe `403` al intentar crear, editar, mover o eliminar una tarea.
- Un miembro asignado puede editar y mover su tarea asignada, pero recibe `403` si intenta eliminarla o reasignarla a otro usuario.
- Toda creación, edición, asignación, movimiento y eliminación genera un registro en `task_history` con el `actor_id` correcto.
- Al eliminar una tarea, su historial permanece visible en `GET /api/projects/:projectId/history`.
- Los filtros `status`, `priority` y `assigneeId` devuelven únicamente las tareas coincidentes.
- Al mover una tarea vía API, el servidor emite `task:moved` y `history:created` a la sala `project:<projectId>`.
