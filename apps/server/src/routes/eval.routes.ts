import { Router, type Router as ExpressRouter } from 'express';
import { createEvalController } from '../controllers/eval.controller.js';
import type { AuthService } from '../services/auth.service.js';

export function createEvalRouter(authService: AuthService): ExpressRouter {
  const router: ExpressRouter = Router();
  const controller = createEvalController(authService);

  router.post('/token', controller.createToken);

  return router;
}
