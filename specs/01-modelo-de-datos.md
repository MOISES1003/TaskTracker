# 01 - Modelo de Datos (PostgreSQL / Neon)

El esquema se diseña para PostgreSQL (compatible con Neon.tech). Se recomienda habilitar la extensión `pgcrypto` (o usar `gen_random_uuid()`) para generar UUIDs.

## 1. Tablas

### `users`
Almacena las cuentas registradas (máximo 20 registros totales según la regla de negocio).
| Columna | Tipo | Restricciones | Descripción |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único |
| `name` | `VARCHAR(100)` | `NOT NULL` | Nombre visible del usuario |
| `email` | `VARCHAR(255)` | `NOT NULL UNIQUE` | Correo en minúsculas |
| `password_hash` | `TEXT` | `NOT NULL` | Hash seguro (bcrypt/argon2) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Fecha de registro |

### `projects`
Proyectos o espacios de trabajo compartidos.
| Columna | Tipo | Restricciones | Descripción |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único |
| `name` | `VARCHAR(120)` | `NOT NULL` | Nombre del proyecto |
| `description` | `TEXT` | `NULL` | Descripción opcional |
| `owner_id` | `UUID` | `NOT NULL REFERENCES users(id)` | Dueño del proyecto |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Fecha de creación |

### `project_members`
Relación de usuarios que ya pertenecen activamente a un proyecto (incluye al `owner`).
| Columna | Tipo | Restricciones | Descripción |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único |
| `project_id` | `UUID` | `NOT NULL REFERENCES projects(id) ON DELETE CASCADE` | Proyecto |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Usuario miembro |
| `role` | `VARCHAR(20)` | `NOT NULL CHECK (role IN ('owner', 'member'))` | Rol en el proyecto |
| `joined_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Fecha de ingreso |
- **Restricción única:** `UNIQUE (project_id, user_id)`

### `project_invitations`
Invitaciones directas dentro de la app pendientes o resueltas.
| Columna | Tipo | Restricciones | Descripción |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único |
| `project_id` | `UUID` | `NOT NULL REFERENCES projects(id) ON DELETE CASCADE` | Proyecto |
| `invited_user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Usuario invitado |
| `invited_by_user_id` | `UUID` | `NOT NULL REFERENCES users(id)` | Dueño que invita |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected'))` | Estado de la invitación |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Fecha de envío |
| `responded_at` | `TIMESTAMPTZ` | `NULL` | Fecha de respuesta |
- **Índice único parcial recomendado:** evitar más de una invitación `pending` para la misma dupla `(project_id, invited_user_id)`.

### `tasks`
Tareas pertenecientes a un proyecto.
| Columna | Tipo | Restricciones | Descripción |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único |
| `project_id` | `UUID` | `NOT NULL REFERENCES projects(id) ON DELETE CASCADE` | Proyecto al que pertenece |
| `title` | `VARCHAR(160)` | `NOT NULL` | Título de la tarea |
| `description` | `TEXT` | `NULL` | Descripción opcional |
| `status` | `VARCHAR(20)` | `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed'))` | Estado fijo |
| `priority` | `VARCHAR(20)` | `NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high'))` | Prioridad |
| `position` | `INTEGER` | `NOT NULL DEFAULT 0` | Orden dentro de columna Kanban |
| `due_date` | `TIMESTAMPTZ` | `NULL` | Fecha límite opcional |
| `assignee_id` | `UUID` | `NULL REFERENCES users(id) ON DELETE SET NULL` | Miembro asignado |
| `created_by` | `UUID` | `NOT NULL REFERENCES users(id)` | Creador (dueño) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Fecha de creación |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Última actualización |

### `task_history`
Registro de auditoría visible para los miembros del proyecto. Se conserva incluso si la tarea es eliminada (`task_id` pasa a `NULL` manteniendo `task_title`).
| Columna | Tipo | Restricciones | Descripción |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único |
| `project_id` | `UUID` | `NOT NULL REFERENCES projects(id) ON DELETE CASCADE` | Proyecto |
| `task_id` | `UUID` | `NULL REFERENCES tasks(id) ON DELETE SET NULL` | Tarea relacionada |
| `task_title` | `VARCHAR(160)` | `NOT NULL` | Nombre de la tarea en ese momento |
| `actor_id` | `UUID` | `NOT NULL REFERENCES users(id)` | Usuario que realizó la acción |
| `action` | `VARCHAR(30)` | `NOT NULL CHECK (action IN ('created', 'updated', 'status_changed', 'assigned', 'deleted'))` | Tipo de evento |
| `changes` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` | Detalle anterior/nuevo |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Momento exacto del cambio |

### `notifications`
Notificaciones simples dentro de la aplicación.
| Columna | Tipo | Restricciones | Descripción |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Identificador único |
| `user_id` | `UUID` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | Destinatario |
| `type` | `VARCHAR(30)` | `NOT NULL CHECK (type IN ('project_invitation', 'task_assigned', 'task_moved'))` | Categoría |
| `message` | `TEXT` | `NOT NULL` | Texto legible en español |
| `project_id` | `UUID` | `NULL REFERENCES projects(id) ON DELETE CASCADE` | Proyecto relacionado |
| `reference_id` | `UUID` | `NULL` | ID de invitación o tarea |
| `is_read` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Estado de lectura |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Fecha de creación |

## 2. Índices Recomendados
- `idx_project_members_user` en `project_members(user_id)`
- `idx_project_invitations_user_status` en `project_invitations(invited_user_id, status)`
- `idx_tasks_project_status` en `tasks(project_id, status)`
- `idx_tasks_assignee` en `tasks(assignee_id)`
- `idx_task_history_project_created` en `task_history(project_id, created_at DESC)`
- `idx_notifications_user_read` en `notifications(user_id, is_read, created_at DESC)`
