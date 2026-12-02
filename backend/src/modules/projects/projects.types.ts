export type ProjectRole = 'owner' | 'member';
export type InvitationStatus = 'pending' | 'accepted' | 'rejected';

export interface ProjectSummary {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
  role: ProjectRole;
  memberCount: number;
  taskCount: number;
  createdAt: string;
}

export interface ProjectMemberInfo {
  id: string;
  name: string;
  email: string;
  role: ProjectRole;
  joinedAt: string;
}

export interface ProjectDetail {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
  role: ProjectRole;
  createdAt: string;
  members: ProjectMemberInfo[];
}

export interface ProjectInvitationView {
  id: string;
  projectId: string;
  projectName: string;
  invitedUserId: string;
  invitedUserName: string;
  invitedUserEmail: string;
  invitedByUserId: string;
  invitedByUserName: string;
  status: InvitationStatus;
  createdAt: string;
  respondedAt: string | null;
}

export interface CreatedNotificationRecord {
  id: string;
  userId: string;
  type: 'project_invitation';
  message: string;
  projectId: string;
  referenceId: string;
  isRead: boolean;
  createdAt: string;
}

/** Contrato de persistencia para Proyectos, Miembros e Invitaciones. */
export interface ProjectsRepository {
  listProjectsForUser(userId: string): Promise<ProjectSummary[]>;
  createProject(input: {
    name: string;
    description: string | null;
    ownerId: string;
  }): Promise<ProjectSummary>;
  findProjectById(
    projectId: string,
  ): Promise<{
    id: string;
    name: string;
    description: string | null;
    ownerId: string;
    createdAt: string;
  } | null>;
  getMemberRole(projectId: string, userId: string): Promise<ProjectRole | null>;
  getProjectDetail(
    projectId: string,
    currentUserRole: ProjectRole,
  ): Promise<ProjectDetail | null>;
  deleteProject(projectId: string): Promise<void>;

  findRegisteredUserByEmail(
    email: string,
  ): Promise<{ id: string; name: string; email: string } | null>;
  findUserById(
    userId: string,
  ): Promise<{ id: string; name: string; email: string } | null>;
  hasPendingInvitation(projectId: string, userId: string): Promise<boolean>;
  createInvitationWithNotification(input: {
    projectId: string;
    projectName: string;
    invitedUserId: string;
    invitedByUserId: string;
    invitedByUserName: string;
  }): Promise<{
    invitation: ProjectInvitationView;
    notification: CreatedNotificationRecord;
  }>;
  listPendingInvitationsForProject(
    projectId: string,
  ): Promise<ProjectInvitationView[]>;
  listPendingInvitationsForUser(
    userId: string,
  ): Promise<ProjectInvitationView[]>;
  findInvitationById(invitationId: string): Promise<{
    id: string;
    projectId: string;
    invitedUserId: string;
    status: InvitationStatus;
  } | null>;
  respondToInvitation(input: {
    invitationId: string;
    projectId: string;
    userId: string;
    action: 'accept' | 'reject';
  }): Promise<{
    invitation: ProjectInvitationView;
    membershipCreated: boolean;
  }>;
  removeMemberAndUnassignTasks(
    projectId: string,
    userId: string,
  ): Promise<boolean>;
}
