import { Router, type RequestHandler } from 'express';
import type { ProjectsService } from './projects.service.js';

/** Rutas REST de proyectos y miembros (/api/projects). */
export function createProjectsRouter(
  projectsService: ProjectsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const result = await projectsService.listProjects(req.authUser!.sub);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const result = await projectsService.createProject(
        req.authUser!.sub,
        req.body ?? {},
      );
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:projectId', async (req, res, next) => {
    try {
      const result = await projectsService.getProjectDetail(
        req.params.projectId,
        req.authUser!.sub,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:projectId', async (req, res, next) => {
    try {
      const result = await projectsService.deleteProject(
        req.params.projectId,
        req.authUser!.sub,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:projectId/invitations', async (req, res, next) => {
    try {
      const result = await projectsService.inviteMember(
        req.params.projectId,
        req.authUser!.sub,
        req.body ?? {},
      );
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:projectId/invitations', async (req, res, next) => {
    try {
      const result = await projectsService.listProjectInvitations(
        req.params.projectId,
        req.authUser!.sub,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:projectId/members/:userId', async (req, res, next) => {
    try {
      const result = await projectsService.removeMember(
        req.params.projectId,
        req.authUser!.sub,
        req.params.userId,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

/** Rutas REST de invitaciones recibidas por el usuario (/api/invitations). */
export function createInvitationsRouter(
  projectsService: ProjectsService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const result = await projectsService.listUserInvitations(
        req.authUser!.sub,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:invitationId/respond', async (req, res, next) => {
    try {
      const result = await projectsService.respondToInvitation(
        req.params.invitationId,
        req.authUser!.sub,
        req.body ?? {},
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
