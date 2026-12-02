# 00 - Visión y Alcance de TaskTracker

## 1. Propósito
TaskTracker es una aplicación web colaborativa de gestión de tareas por proyectos, diseñada para aprender y practicar desarrollo guiado por especificaciones y agentes de IA.

## 2. Stack Tecnológico
Según lo definido en `AGENTS.md`:
- **Backend:** Node.js + TypeScript (Express, Socket.io)
- **Base de datos:** PostgreSQL en la nube (Neon.tech)
- **Frontend:** React + Vite (TypeScript)
- **Pruebas backend:** Vitest

## 3. Reglas Transversales
- Idioma del proyecto, comentarios, mensajes de error orientados al usuario y documentación: **español**.
- **Seguridad:** Nunca guardar contraseñas reales, tokens JWT secretos ni cadenas de conexión reales en el repositorio. Usar `.env.example` con valores de ejemplo.
- **Autorización estricta en backend:** Ninguna regla de permisos depende únicamente de ocultar botones en el frontend; el backend valida cada acción.
- **Formato de fechas:** Todas las fechas se almacenan y envían en formato ISO 8601 (UTC).
- **Formato de IDs:** UUID v4.

## 4. Módulos Incluidos en el Alcance (MVP)
1. **Autenticación y cupo de usuarios:** Registro (con tope máximo de 20 usuarios registrados), inicio de sesión con correo/contraseña y JWT, cierre de sesión.
2. **Proyectos e invitaciones in-app:** Creación de proyectos, rol de dueño (`owner`) y miembros (`member`), invitaciones directas dentro de la app (aceptar/rechazar).
3. **Tareas y permisos:** Campos básicos, estados fijos (`Pendiente`, `En progreso`, `Completada`), permisos diferenciados para dueño y usuario asignado, vistas Lista y Kanban, filtros (estado, prioridad, asignado).
4. **Tiempo real (WebSockets):** Sincronización en vivo del movimiento y cambios de tareas entre miembros conectados mediante Socket.io.
5. **Historial y auditoría:** Registro visible para todos los miembros del proyecto sobre quién creó, editó, asignó, movió o eliminó cada tarea y cuándo.
6. **Notificaciones in-app simples:** Avisos dentro de la app (invitaciones, asignaciones, movimientos) con estado leído/no leído.
7. **Dashboard y métricas:** Resumen de mis tareas asignadas, contadores por estado, tareas vencidas y resumen de proyectos.

## 5. Explícitamente Fuera de Alcance
Las siguientes funcionalidades **no** se implementarán en esta versión:
- Envío de correos electrónicos reales (SMTP), verificación por email o recuperación de contraseña olvidada.
- Subtareas, comentarios en tareas, etiquetas/tags y adjuntos de archivos.
- Buscador por texto libre en tareas o proyectos.
- Columnas o estados personalizables por proyecto (solo existen los 3 estados fijos).
- Edición avanzada de perfil, avatares o rol global de superadministrador.
- Exportación de datos (CSV/PDF), integraciones con terceros o aplicación móvil nativa.
