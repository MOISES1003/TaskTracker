# 07 - Plan de Implementación Incremental (Paso a Paso)

Siguiendo la regla de `AGENTS.md` (*"Cambios pequeños: una tarea a la vez"*), el desarrollo se divide en iteraciones pequeñas, verificables con pruebas antes de pasar a la siguiente.

## Fase 1: Base de Datos y Esqueleto del Backend
1. **Esquema en Neon PostgreSQL:** Ejecutar el DDL de `specs/01-modelo-de-datos.md` en Neon (vía Neon MCP o script SQL versionado en `/backend/sql/001_init.sql` sin credenciales).
2. **Inicializar `/backend`:** `package.json`, TypeScript, Express, `pg` (pool con SSL para Neon), Socket.io, Vitest, middleware de errores y `.env.example`. Endpoint `GET /api/health` que valide conexión básica.

## Fase 2: Backend por Módulos (con Vitest en cada módulo)
3. **Módulo Auth (`specs/02`):** `register` (con límite atómico de 20 usuarios), `login`, `me`, middleware JWT + tests en Vitest.
4. **Módulo Proyectos e Invitaciones (`specs/03`):** CRUD básico de proyectos, miembros, invitaciones in-app (aceptar/rechazar) y tests de permisos (`owner` vs `member` vs ajeno).
5. **Módulo Tareas, Filtros y Auditoría (`specs/04`):** endpoints de tareas, reglas de permiso (`owner` vs usuario asignado vs miembro no asignado), filtros y registro automático en `task_history` + tests.
6. **Tiempo Real, Notificaciones y Dashboard (`specs/04` y `specs/05`):** integración de Socket.io (salas `project:<id>` y `user:<id>`), generación de notificaciones in-app, endpoints de notificaciones y `GET /api/dashboard` + tests.

## Fase 3: Frontend en React + Vite (`/frontend`)
7. **Base Frontend y Auth:** inicializar Vite + React + TypeScript, rutas protegidas, `/login` y `/register` (con manejo del error de cupo de 20 usuarios).
8. **Layout, Notificaciones y Dashboard:** barra superior con campanita, panel de invitaciones pendientes, `/dashboard` y `/projects`.
9. **Detalle de Proyecto (Lista, Kanban, Filtros, Auditoría y Tiempo Real):** vistas Lista y Kanban sincronizadas, filtros (sin texto), modal de creación/edición respetando permisos, panel de historial y cliente Socket.io en vivo.

## Fase 4: Despliegue Gratuito (Opcional al finalizar)
10. **Base de datos:** Neon.tech (plan gratuito).
11. **Backend:** Render (Web Service gratuito para Node.js + variables de entorno `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN`).
12. **Frontend:** Vercel o Cloudflare Pages (`VITE_API_URL` apuntando al backend en Render).
