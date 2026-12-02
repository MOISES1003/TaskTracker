# 03 - Módulo de Proyectos, Miembros e Invitaciones

## 1. Reglas de Negocio
1. Todo usuario autenticado puede crear proyectos. Quien crea el proyecto queda registrado automáticamente en `project_members` con `role = 'owner'`.
2. Un usuario solo puede consultar proyectos en los que figure en `project_members` (ya sea como `owner` o `member`).
3. **Solo el `owner` del proyecto** puede:
   - Eliminar el proyecto.
   - Enviar invitaciones a otros usuarios registrados.
   - Remover a un `member` del proyecto.
4. **Invitaciones directas dentro de la app:**
   - El `owner` invita ingresando el `email` de un usuario **ya registrado** en la app.
   - Si el correo no corresponde a ningún usuario registrado, responde `404` (`"No existe un usuario registrado con ese correo."`).
   - No se puede invitar a alguien que ya es miembro ni duplicar una invitación en estado `pending`.
   - Al crearse la invitación, se genera una notificación in-app de tipo `project_invitation` para el usuario invitado.
   - El usuario invitado puede aceptar (`accept`) o rechazar (`reject`) la invitación. Solo el destinatario de la invitación puede responderla.
   - Al aceptar, se marca la invitación como `accepted` (con `responded_at`) y se inserta al usuario en `project_members` con `role = 'member'`.
5. Al remover a un miembro del proyecto, las tareas que tenía asignadas en ese proyecto pasan a tener `assignee_id = NULL`.

## 2. Endpoints HTTP (todos requieren JWT)

### Proyectos
- **`GET /api/projects`**
  - Lista los proyectos donde el usuario actual es miembro (incluye su `role`, cantidad de miembros y cantidad de tareas).
- **`POST /api/projects`**
  - **Body:** `{ "name": string, "description"?: string }`
  - Crea el proyecto y el registro `owner` en `project_members` dentro de una transacción.
  - **Respuesta `201`:** proyecto creado.
- **`GET /api/projects/:projectId`**
  - Requiere ser miembro del proyecto (`403` si no lo es, `404` si no existe).
  - Devuelve los datos del proyecto y la lista de miembros (`id`, `name`, `email`, `role`).
- **`DELETE /api/projects/:projectId`**
  - Requiere ser `owner` (`403` si es `member`).
  - Elimina el proyecto y sus datos asociados en cascada.

### Miembros e Invitaciones
- **`POST /api/projects/:projectId/invitations`**
  - Requiere ser `owner`.
  - **Body:** `{ "email": string }`
  - Crea registro en `project_invitations` y notificación al invitado.
  - **Respuesta `201`:** datos de la invitación.
- **`GET /api/projects/:projectId/invitations`**
  - Requiere ser `owner`. Lista invitaciones pendientes del proyecto.
- **`DELETE /api/projects/:projectId/members/:userId`**
  - Requiere ser `owner`. No permite eliminar al propio `owner`.
- **`GET /api/invitations`**
  - Lista las invitaciones en estado `pending` recibidas por el usuario autenticado (con nombre del proyecto y nombre de quien invita).
- **`POST /api/invitations/:invitationId/respond`**
  - Requiere ser `invited_user_id` de esa invitación y que su estado siga en `pending`.
  - **Body:** `{ "action": "accept" | "reject" }`
  - **Respuesta `200`:** estado actualizado y, si aceptó, membresía creada.

## 3. Criterios de Aceptación (Pruebas Vitest)
- Un usuario que no pertenece al proyecto recibe `403` al intentar verlo o listar sus tareas.
- Solo el `owner` puede invitar usuarios o eliminar el proyecto; un `member` recibe `403`.
- Aceptar una invitación otorga acceso al proyecto como `member`; rechazarla no otorga acceso.
- No se pueden duplicar invitaciones pendientes para el mismo usuario en el mismo proyecto.
- Al remover un miembro, sus tareas asignadas quedan sin asignar (`assignee_id = null`).
