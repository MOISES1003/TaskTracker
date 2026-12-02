import { apiRequest } from './client';
import type { ProjectRole } from './dashboard';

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

export interface ProjectMember {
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
  members: ProjectMember[];
}

export interface ProjectInvitation {
  id: string;
  projectId: string;
  projectName: string;
  invitedUserId: string;
  invitedUserName: string;
  invitedUserEmail: string;
  invitedByUserId: string;
  invitedByUserName: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
  respondedAt: string | null;
}

export function fetchProjects(): Promise<{ projects: ProjectSummary[] }> {
  return apiRequest('/api/projects');
}

export function createProject(input: {
  name: string;
  description?: string;
}): Promise<{ project: ProjectSummary }> {
  return apiRequest('/api/projects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function fetchProjectDetail(
  projectId: string,
): Promise<{ project: ProjectDetail }> {
  return apiRequest(`/api/projects/${projectId}`);
}

export function deleteProject(
  projectId: string,
): Promise<{ message: string }> {
  return apiRequest(`/api/projects/${projectId}`, {
    method: 'DELETE',
  });
}

export function inviteProjectMember(
  projectId: string,
  email: string,
): Promise<{ invitation: ProjectInvitation }> {
  return apiRequest(`/api/projects/${projectId}/invitations`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function fetchProjectInvitations(
  projectId: string,
): Promise<{ invitations: ProjectInvitation[] }> {
  return apiRequest(`/api/projects/${projectId}/invitations`);
}

export function removeProjectMember(
  projectId: string,
  userId: string,
): Promise<{ message: string }> {
  return apiRequest(`/api/projects/${projectId}/members/${userId}`, {
    method: 'DELETE',
  });
}

export function fetchUserInvitations(): Promise<{
  invitations: ProjectInvitation[];
}> {
  return apiRequest('/api/invitations');
}

export function respondInvitation(
  invitationId: string,
  action: 'accept' | 'reject',
): Promise<{
  invitation: ProjectInvitation;
  membershipCreated: boolean;
}> {
  return apiRequest(`/api/invitations/${invitationId}/respond`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
}
