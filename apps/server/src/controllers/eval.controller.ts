import type { Request, Response } from 'express';
import { HTTP_STATUS, evalTokenRequestSchema, type EvalTokenResponse } from '@twiggy-genie/shared';
import type { AuthService } from '../services/auth.service.js';

export function createEvalController(authService: AuthService) {
  return {
    async createToken(req: Request, res: Response<EvalTokenResponse>): Promise<void> {
      const input = evalTokenRequestSchema.parse(req.body);
      const result = await authService.createEvalToken(input);
      res.status(HTTP_STATUS.CREATED).json(result);
    },
  };
}
