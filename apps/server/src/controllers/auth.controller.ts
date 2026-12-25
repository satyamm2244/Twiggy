import type { Response } from 'express';
import {
  HTTP_STATUS,
  UnauthorizedError,
  loginRequestSchema,
  registerRequestSchema,
  type AuthResponse,
  type UserProfile,
} from '@twiggy-genie/shared';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { AuthService } from '../services/auth.service.js';

export function createAuthController(authService: AuthService) {
  return {
    async signup(req: AuthenticatedRequest, res: Response<AuthResponse>): Promise<void> {
      const input = registerRequestSchema.parse(req.body);
      const result = await authService.signup(input);
      res.status(HTTP_STATUS.CREATED).json(result);
    },

    async login(req: AuthenticatedRequest, res: Response<AuthResponse>): Promise<void> {
      const input = loginRequestSchema.parse(req.body);
      const result = await authService.login(input);
      res.status(HTTP_STATUS.OK).json(result);
    },

    async getMe(req: AuthenticatedRequest, res: Response<UserProfile>): Promise<void> {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const profile = await authService.getProfile(req.auth.userId);
      res.status(HTTP_STATUS.OK).json(profile);
    },
  };
}
