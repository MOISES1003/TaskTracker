# TaskTracker

Aplicación web colaborativa de registro y seguimiento de tareas por proyectos, construida bajo desarrollo guiado por especificaciones (`/specs`) y reglas para agentes (`AGENTS.md`).

---

## Stack Tecnológico

- **Backend:** Node.js + TypeScript (Express, Socket.io)
- **Base de datos:** PostgreSQL en la nube ([Neon.tech](https://neon.tech))
- **Frontend:** React + Vite (TypeScript)
- **Pruebas backend:** Vitest + Supertest + `socket.io-client`

---

## Estructura del Repositorio

```text
TaskTracker/
├── AGENTS.md                  # Reglas de trabajo y stack para agentes
├── README.md                  # Documentación general del proyecto
├── specs/                     # Especificaciones funcionales y técnicas (fuente de verdad)
│   ├── 00-vision-y-alcance.md
│   ├── 01-modelo-de-datos.md
│   ├── 02-modulo-autenticacion.md
│   ├── 03-modulo-proyectos-e-invitaciones.md
│   ├── 04-modulo-tareas-tiempo-real-y-auditoria.md
│   ├── 05-modulo-notificaciones-y-dashboard.md
│   ├── 06-frontend-react.md
│   └── 07-plan-de-implementacion.md
├── backend/                   # API REST + servidor Socket.io en Node.js/TypeScript
│   ├── sql/001_init.sql       # DDL de tablas e índices para PostgreSQL (Neon)
│   ├── src/
│   │   ├── config/            # Variables de entorno
│   │   ├── db/                # Pool de conexión PostgreSQL
│   │   ├── middlewares/       # Manejo consistente de errores
│   │   ├── modules/           # auth, projects, tasks, notifications, dashboard
│   │   ├── realtime/          # Configuración y eventos Socket.io
│   │   └── utils/             # Utilidades de validación
│   └── tests/                 # Suite de pruebas en Vitest
└── frontend/                  # Aplicación SPA en React + Vite
    └── src/
        ├── api/               # Cliente HTTP y módulos API
        ├── components/        # Layout, rutas protegidas, Kanban, Lista, modales e historial
        ├── context/           # AuthContext (JWT) y SocketContext (Socket.io)
        ├── pages/             # Login, Registro, Dashboard, Proyectos y Detalle de Proyecto
        ├── styles/            # Estilos globales
        └── utils/             # Etiquetas y formateo de fechas en español
```

---

## Funcionalidades Principales (MVP)

1. **Autenticación y cupo máximo de usuarios**
   - Registro e inicio de sesión con correo y contraseña (hash con `bcryptjs`, sesión con JWT).
   - Límite máximo atómico de **20 usuarios registrados** (`USER_LIMIT_REACHED`).
2. **Proyectos, miembros e invitaciones in-app**
   - El creador de un proyecto es su **Dueño (`owner`)**.
   - Invitaciones directas dentro de la aplicación (por correo de usuario ya registrado) para aceptar o rechazar.
   - Al remover a un miembro, sus tareas asignadas pasan a quedar sin asignar (`assignee_id = NULL`).
3. **Tareas, vistas, filtros y permisos**
   - Estados fijos: `Pendiente`, `En progreso`, `Completada`.
   - Prioridades: `Baja`, `Media`, `Alta`.
   - Permisos:
     - **Dueño:** crea, asigna/reasigna, edita, cambia de estado y elimina tareas; invita/remueve miembros y elimina el proyecto.
     - **Usuario asignado:** ve, edita y cambia el estado de sus tareas asignadas (no puede reasignar ni eliminar).
     - **Otros miembros:** pueden ver el tablero y el historial en modo solo lectura.
   - Vistas **Tablero Kanban** (arrastrar/soltar + selector rápido) y **Vista Lista/Tabla**, con filtros por estado, prioridad y asignado.
4. **Tiempo real (Socket.io)**
   - Autenticación del socket mediante JWT.
   - Salas por proyecto (`project:<id>`) y por usuario (`user:<id>`).
   - Actualización en vivo de creación, edición, movimiento de estado, eliminación, historial y notificaciones.
5. **Historial y auditoría**
   - Registro automático en `task_history` de quién creó, editó, asignó, movió o eliminó cada tarea y cuándo (se conserva incluso si la tarea es eliminada).
6. **Notificaciones in-app**
   - Campanita en la barra superior con avisos de invitaciones, asignaciones y movimientos de tareas, con contador de no leídas.
7. **Dashboard y métricas**
   - Resumen de tareas propias por estado, tareas vencidas, listado de "Mis tareas asignadas" y resumen por proyectos.

### Fuera de alcance
- Envío de correos SMTP reales, verificación por email o recuperación de contraseña olvidada.
- Subtareas, comentarios, etiquetas y adjuntos.
- Buscador por texto libre.
- Columnas/estados personalizables por proyecto.
- Roles globales de superadministrador o exportación PDF/CSV.

---

## Requisitos Previos

- **Node.js** v20+ (probado con v22.12.0) y **npm**
- Una base de datos PostgreSQL en **[Neon.tech](https://neon.tech)** (u otra instancia PostgreSQL compatible)

---

## Configuración e Instalación Local

> **Importante:** Nunca escribas ni subas contraseñas, secretos JWT ni cadenas de conexión reales al repositorio.

### 1. Crear tablas en Neon PostgreSQL
1. Crea un proyecto/base de datos en **Neon.tech**.
2. Abre el **SQL Editor** de Neon, copia el contenido de [`backend/sql/001_init.sql`](backend/sql/001_init.sql) y ejecútalo.

### 2. Configurar y ejecutar el Backend (`/backend`)
```powershell
cd backend
npm install
```

Crea el archivo local `backend/.env` tomando como plantilla [`backend/.env.example`](backend/.env.example):
```env
PORT=4000
DATABASE_URL=postgresql://USUARIO:CONTRASENA@HOST.neon.tech/NOMBRE_BD?sslmode=require
JWT_SECRET=reemplazar_con_un_secreto_largo_y_seguro
JWT_EXPIRES_IN=7d
CORS_ORIGIN=http://localhost:5173
```

Inicia el servidor en modo desarrollo:
```powershell
npm run dev
```
El backend quedará escuchando en `http://localhost:4000`. Puedes comprobar `GET /api/health`.

### 3. Configurar y ejecutar el Frontend (`/frontend`)
En otra terminal:
```powershell
cd frontend
npm install
```

*(Opcional)* Crea `frontend/.env` a partir de [`frontend/.env.example`](frontend/.env.example) si deseas apuntar a otra URL distinta de `http://localhost:4000`:
```env
VITE_API_URL=http://localhost:4000
```

Inicia la aplicación React:
```powershell
npm run dev
```
El frontend quedará disponible en `http://localhost:5173`.

---

## Scripts Disponibles

### Backend (`/backend`)
| Script | Comando | Descripción |
| :--- | :--- | :--- |
| Desarrollo | `npm run dev` | Inicia el servidor con recarga automática (`tsx watch`) |
| Typecheck | `npm run typecheck` | Verifica tipos TypeScript sin emitir archivos (`tsc --noEmit`) |
| Build | `npm run build` | Compila TypeScript en `backend/dist` |
| Producción | `npm start` | Ejecuta `node dist/server.js` |
| Pruebas | `npm test` | Ejecuta la suite de pruebas en Vitest (`vitest run`) |

### Frontend (`/frontend`)
| Script | Comando | Descripción |
| :--- | :--- | :--- |
| Desarrollo | `npm run dev` | Levanta Vite en `http://localhost:5173` |
| Typecheck | `npm run typecheck` | Verifica tipos TypeScript (`tsc -b --noEmit`) |
| Build | `npm run build` | Verifica tipos y genera el bundle de producción en `frontend/dist` |
| Preview | `npm run preview` | Previsualiza el build de producción |

---

## Resumen de API REST y WebSockets

### Endpoints HTTP
- **Salud:** `GET /api/health`
- **Auth:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- **Proyectos y miembros:** `GET /api/projects`, `POST /api/projects`, `GET /api/projects/:projectId`, `DELETE /api/projects/:projectId`, `POST /api/projects/:projectId/invitations`, `GET /api/projects/:projectId/invitations`, `DELETE /api/projects/:projectId/members/:userId`
- **Invitaciones:** `GET /api/invitations`, `POST /api/invitations/:invitationId/respond`
- **Tareas e historial:** `GET /api/projects/:projectId/tasks`, `POST /api/projects/:projectId/tasks`, `GET /api/projects/:projectId/history`, `PATCH /api/tasks/:taskId`, `PATCH /api/tasks/:taskId/move`, `DELETE /api/tasks/:taskId`, `GET /api/tasks/:taskId/history`
- **Notificaciones:** `GET /api/notifications`, `PATCH /api/notifications/:notificationId/read`, `PATCH /api/notifications/read-all`
- **Dashboard:** `GET /api/dashboard`

### Eventos Socket.io
- **Cliente → Servidor:** `project:join`, `project:leave`
- **Servidor → Cliente:** `task:created`, `task:updated`, `task:moved`, `task:deleted`, `history:created`, `notification:new`

---

## Pruebas

La suite de pruebas del backend cubre salud, autenticación (incluido el límite de 20 usuarios), proyectos/invitaciones, tareas/permisos/filtros/auditoría, notificaciones, dashboard y Socket.io en tiempo real usando repositorios en memoria:

```powershell
cd backend
npm test
```
