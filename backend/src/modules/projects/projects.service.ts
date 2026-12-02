import { AppError } from '../../middlewares/errorHandler.js';
import {
  isValidEmail,
  isValidUuid,
  normalizeEmail,
} from '../../utils/validation.js';
import type {
  CreatedNotificationRecord,
  ProjectDetail,
  ProjectInvitationView,
  ProjectRole,
  ProjectsRepository,
  ProjectSummary,
} from './projects.types.js';

export interface ProjectsServiceOptions {
  onNotificationCreated?: (notification: CreatedNotificationRecord) => void;
}

/** Servicio de negocio para Proyectos, Miembros e Invitaciones in-app. */
export class ProjectsService {
  private readonly onNotificationCreated?: (
    notification: CreatedNotificationRecord,
  ) => void;

  constructor(
    private readonly repo: ProjectsRepository,
    options: ProjectsServiceOptions = {},
  ) {
    this.onNotificationCreated = options.onNotificationCreated;
  }

  private assertUuid(value: string, label: string): void {
    if (!isValidUuid(value)) {
      throw new AppError(400, 'VALIDATION_ERROR', `El ${label} no es válido.`);
    }
  }

  private async requireProjectAccess(
    projectId: string,
    userId: string,
    requiredRole?: ProjectRole,
  ): Promise<{
    project: {
      id: string;
      name: string;
      description: string | null;
      ownerId: string;
      createdAt: string;
    };
    role: ProjectRole;
  }> {
    this.assertUuid(projectId, 'identificador del proyecto');

    const project = await this.repo.findProjectById(projectId);
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'El proyecto no existe.');
    }

    const role = await this.repo.getMemberRole(projectId, userId);
    if (!role) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'No tienes acceso a este proyecto.',
      );
    }

    if (requiredRole === 'owner' && role !== 'owner') {
      throw new AppError(
        403,
        'OWNER_REQUIRED',
        'Solo el dueño del proyecto puede realizar esta acción.',
      );
    }

    return { project, role };
  }

  async listProjects(userId: string): Promise<{ projects: ProjectSummary[] }> {
    const projects = await this.repo.listProjectsForUser(userId);
    return { projects };
  }

  async createProject(
    userId: string,
    input: { name?: unknown; description?: unknown },
  ): Promise<{ project: ProjectSummary }> {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const rawDesc =
      typeof input.description === 'string' ? input.description.trim() : '';

    if (name.length < 2 || name.length > 120) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'El nombre del proyecto debe tener entre 2 y 120 caracteres.',
      );
    }

    const project = await this.repo.createProject({
      name,
      description: rawDesc ? rawDesc : null,
      ownerId: userId,
    });

    return { project };
  }

  async getProjectDetail(
    projectId: string,
    userId: string,
  ): Promise<{ project: ProjectDetail }> {
    const { role } = await this.requireProjectAccess(projectId, userId);
    const detail = await this.repo.getProjectDetail(projectId, role);
    if (!detail) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'El proyecto no existe.');
    }
    return { project: detail };
  }

  async deleteProject(
    projectId: string,
    userId: string,
  ): Promise<{ message: string }> {
    await this.requireProjectAccess(projectId, userId, 'owner');
    await this.repo.deleteProject(projectId);
    return { message: 'Proyecto eliminado correctamente.' };
  }

  async inviteMember(
    projectId: string,
    ownerId: string,
    input: { email?: unknown },
  ): Promise<{ invitation: ProjectInvitationView }> {
    const { project } = await this.requireProjectAccess(
      projectId,
      ownerId,
      'owner',
    );

    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Debes ingresar un correo electrónico válido.',
      );
    }

    const targetUser = await this.repo.findRegisteredUserByEmail(email);
    if (!targetUser) {
      throw new AppError(
        404,
        'USER_NOT_FOUND',
        'No existe un usuario registrado con ese correo.',
      );
    }

    const existingRole = await this.repo.getMemberRole(
      projectId,
      targetUser.id,
    );
    if (existingRole) {
      throw new AppError(
        409,
        'ALREADY_MEMBER',
        'Este usuario ya es miembro del proyecto.',
      );
    }

    const alreadyPending = await this.repo.hasPendingInvitation(
      projectId,
      targetUser.id,
    );
    if (alreadyPending) {
      throw new AppError(
        409,
        'INVITATION_ALREADY_PENDING',
        'Ya existe una invitación pendiente para este usuario en el proyecto.',
      );
    }

    const inviter = await this.repo.findUserById(ownerId);
    const { invitation, notification } =
      await this.repo.createInvitationWithNotification({
        projectId,
        projectName: project.name,
        invitedUserId: targetUser.id,
        invitedByUserId: ownerId,
        invitedByUserName: inviter?.name ?? 'El dueño',
      });

    this.onNotificationCreated?.(notification);

    return { invitation };
  }

  async listProjectInvitations(
    projectId: string,
    userId: string,
  ): Promise<{ invitations: ProjectInvitationView[] }> {
    await this.requireProjectAccess(projectId, userId, 'owner');
    const invitations =
      await this.repo.listPendingInvitationsForProject(projectId);
    return { invitations };
  }

  async removeMember(
    projectId: string,
    ownerId: string,
    memberUserId: string,
  ): Promise<{ message: string }> {
    await this.requireProjectAccess(projectId, ownerId, 'owner');
    this.assertUuid(memberUserId, 'identificador del usuario');

    if (memberUserId === ownerId) {
      throw new AppError(
        400,
        'CANNOT_REMOVE_OWNER',
        'No puedes eliminarte a ti mismo como dueño del proyecto.',
      );
    }

    const removed = await this.repo.removeMemberAndUnassignTasks(
      projectId,
      memberUserId,
    );
    if (!removed) {
      throw new AppError(
        404,
        'MEMBER_NOT_FOUND',
        'El usuario no es miembro de este proyecto.',
      );
    }

    return { message: 'Miembro eliminado del proyecto correctamente.' };
  }

  async listUserInvitations(
    userId: string,
  ): Promise<{ invitations: ProjectInvitationView[] }> {
    const invitations = await this.repo.listPendingInvitationsForUser(userId);
    return { invitations };
  }

  async respondToInvitation(
    invitationId: string,
    userId: string,
    input: { action?: unknown },
  ): Promise<{
    invitation: ProjectInvitationView;
    membershipCreated: boolean;
  }> {
    this.assertUuid(invitationId, 'identificador de la invitación');

    if (input.action !== 'accept' && input.action !== 'reject') {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'La acción debe ser "accept" o "reject".',
      );
    }

    const invitation = await this.repo.findInvitationById(invitationId);
    if (!invitation) {
      throw new AppError(
        404,
        'INVITATION_NOT_FOUND',
        'La invitación no existe.',
      );
    }

    if (invitation.invitedUserId !== userId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Solo el usuario invitado puede responder esta invitación.',
      );
    }

    if (invitation.status !== 'pending') {
      throw new AppError(
        409,
        'INVITATION_ALREADY_RESPONDED',
        'Esta invitación ya fue respondida anteriormente.',
      );
    }

    return this.repo.respondToInvitation({
      invitationId: invitation.id,
      projectId: invitation.projectId,
      userId,
      action: input.action,
    });
  }
}
