# 02 - Módulo de Autenticación y Cupo de Usuarios

## 1. Reglas de Negocio
1. **Registro libre hasta 20 usuarios:**
   - El sistema permite un máximo de **20 usuarios registrados** en la tabla `users`.
   - Si ya existen 20 usuarios y alguien intenta registrarse, la API debe rechazar la solicitud con HTTP `403` (o `409`) y código de error `USER_LIMIT_REACHED`, devolviendo el mensaje:
     `"Se alcanzó el límite máximo de 20 usuarios registrados para esta aplicación."`
   - La verificación del conteo y la inserción deben ejecutarse de forma atómica (transacción o bloqueo adecuado) para evitar que solicitudes concurrentes superen el tope de 20.
2. **Validación de credenciales:**
   - `name`: obligatorio, entre 2 y 100 caracteres.
   - `email`: obligatorio, formato válido, normalizado a minúsculas y sin espacios alrededor; debe ser único (`409 EMAIL_ALREADY_EXISTS` si ya existe).
   - `password`: obligatoria, mínimo 8 caracteres. Se almacena hasheada (por ejemplo con `bcrypt`).
3. **Autenticación JWT:**
   - El token JWT incluye `sub` (`user.id`) y `email`, con expiración configurable mediante variable de entorno (por defecto `7d`).
   - El secreto `JWT_SECRET` nunca se guarda en el código fuente.

## 2. Endpoints HTTP

### `POST /api/auth/register`
- **Público**
- **Body:** `{ "name": string, "email": string, "password": string }`
- **Respuesta `201 Created`:**
  ```json
  {
    "token": "<jwt>",
    "user": {
      "id": "uuid",
      "name": "Ana",
      "email": "ana@ejemplo.com"
    }
  }
  ```
- **Errores posibles:**
  - `400`: datos inválidos o faltantes.
  - `403`: `USER_LIMIT_REACHED` (ya hay 20 usuarios).
  - `409`: `EMAIL_ALREADY_EXISTS`.

### `POST /api/auth/login`
- **Público**
- **Body:** `{ "email": string, "password": string }`
- **Respuesta `200 OK`:** mismo formato que `/register` (`token` + `user`).
- **Errores posibles:**
  - `400`: formato inválido.
  - `401`: credenciales inválidas (`"Correo o contraseña incorrectos."`).

### `GET /api/auth/me`
- **Privado** (requiere `Authorization: Bearer <token>`)
- **Respuesta `200 OK`:**
  ```json
  {
    "user": {
      "id": "uuid",
      "name": "Ana",
      "email": "ana@ejemplo.com",
      "createdAt": "2026-..."
    }
  }
  ```
- **Errores:** `401` si falta el token o es inválido/expirado.

### `POST /api/auth/logout`
- **Privado** (opcional para consistencia en cliente; en JWT stateless el cliente borra el token).
- **Respuesta `200 OK`:** `{ "message": "Sesión cerrada correctamente." }`

## 3. Criterios de Aceptación (Pruebas Vitest)
- Permite registrar usuarios 1 al 20 exitosamente y devuelve JWT válido.
- Al intentar registrar el usuario 21, responde `403` con `USER_LIMIT_REACHED` y no inserta fila en `users`.
- Rechaza correos duplicados sin revelar `password_hash` en ninguna respuesta.
- `login` valida contraseña hasheada y rechaza contraseñas incorrectas con `401`.
- `GET /api/auth/me` falla con `401` sin token y retorna el usuario correcto con token válido.
