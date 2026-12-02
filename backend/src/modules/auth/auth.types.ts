/** Representación interna de usuario almacenado en base de datos. */
export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

/** Datos públicos del usuario expuestos en respuestas de la API. */
export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt?: string;
}

/** Carga útil decodificada de un token JWT válido. */
export interface AuthTokenPayload {
  sub: string;
  email: string;
}

/** Contrato de persistencia para el módulo de autenticación. */
export interface AuthRepository {
  createUserWithLimitCheck(input: {
    name: string;
    email: string;
    passwordHash: string;
    maxUsers: number;
  }): Promise<UserRecord>;
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
}
