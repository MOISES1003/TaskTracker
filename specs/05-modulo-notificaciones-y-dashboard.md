# 05 - Módulo de Notificaciones In-App y Dashboard

## 1. Notificaciones In-App Simples

### Eventos que generan notificación
1. **`project_invitation`:** Cuando el dueño invita a un usuario a un proyecto (destinatario: usuario invitado).
2. **`task_assigned`:** Cuando el dueño asigna una tarea a un miembro distinto de sí mismo (destinatario: usuario asignado).
3. **`task_moved`:** Cuando un miembro mueve una tarea asignada o creada por el dueño (si el actor es distinto al dueño, notifica al dueño; si el dueño mueve la tarea de un asignado, notifica al asignado).

### Endpoints HTTP (requieren JWT)
- **`GET /api/notifications`**
  - Devuelve las últimas 30 notificaciones del usuario autenticado ordenadas por `created_at DESC` y el contador `unreadCount`.
- **`PATCH /api/notifications/:notificationId/read`**
  - Marca como leída una notificación perteneciente al usuario actual (`403` si pertenece a otro usuario).
- **`PATCH /api/notifications/read-all`**
  - Marca todas las notificaciones del usuario actual como leídas.

### Tiempo real para notificaciones
- Al crearse una notificación para `userId`, el servidor emite `notification:new` a la sala `user:<userId>` si está conectado por Socket.io.

---

## 2. Dashboard y Métricas

### Endpoint `GET /api/dashboard` (requiere JWT)
Calculado únicamente sobre los proyectos en los que el usuario es miembro (`owner` o `member`) y sus tareas asignadas:

```json
{
  "summary": {
    "totalProjects": 2,
    "pendingInvitations": 1,
    "myTasks": {
      "total": 5,
      "pending": 2,
      "inProgress": 2,
      "completed": 1,
      "overdue": 1
    },
    "workspaceTasks": {
      "pending": 6,
      "inProgress": 4,
      "completed": 8
    }
  },
  "myAssignedTasks": [
    {
      "id": "uuid",
      "title": "Configurar Neon",
      "status": "in_progress",
      "priority": "high",
      "dueDate": "2026-12-05T00:00:00.000Z",
      "isOverdue": false,
      "project": { "id": "uuid", "name": "Backend API" }
    }
  ],
  "projectsSummary": [
    {
      "id": "uuid",
      "name": "Backend API",
      "role": "owner",
      "taskCounts": { "pending": 3, "inProgress": 2, "completed": 4 }
    }
  ]
}
```

### Reglas de cálculo
- **Tarea vencida (`overdue`):** `due_date IS NOT NULL AND due_date < NOW() AND status <> 'completed'`.
- **`myAssignedTasks`:** Tareas asignadas al usuario actual con `status <> 'completed'`, ordenadas por vencidas primero, luego `due_date ASC NULLS LAST` y `priority` (`high`, `medium`, `low`).

## 3. Criterios de Aceptación (Pruebas Vitest)
- Un usuario solo ve y puede marcar como leídas sus propias notificaciones.
- El dashboard contabiliza correctamente tareas pendientes, en progreso, completadas y vencidas sin filtrar datos de proyectos ajenos.
