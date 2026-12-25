import { Router, type RequestHandler, type Router as ExpressRouter } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import type { AuthService } from '../services/auth.service.js';

export function createAuthRouter(
  authService: AuthService,
  requireAuth: RequestHandler,
): ExpressRouter {
  const router: ExpressRouter = Router();
  const controller = createAuthController(authService);

  router.post('/signup', controller.signup);
  router.post('/login', controller.login);
  router.get('/me', requireAuth, controller.getMe);

  return router;
}
