import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { UnauthorizedError, type Coordinates, type UserProfile } from '@twiggy-genie/shared';
import type { UserRepository } from '../repositories/user.repository.js';
import { verifyAuthToken } from '../utils/jwt.js';

export interface AuthenticatedRequest extends Request {
  auth?: {
    userId: string;
    email: string;
    tokenType: 'access' | 'eval';
  };
  userProfile?: UserProfile;
  customerCoords?: Coordinates | null;
}

export function extractBearerToken(authorizationHeader: string | undefined): string {
  if (!authorizationHeader) {
    throw new UnauthorizedError('Missing Authorization header');
  }

  const [scheme, token, ...extra] = authorizationHeader.trim().split(/\s+/);
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token || extra.length > 0) {
    throw new UnauthorizedError('Authorization header must use Bearer <token> format');
  }

  return token;
}

async function attachAuthenticatedContext(
  req: AuthenticatedRequest,
  userRepository: UserRepository,
): Promise<void> {
  const token = extractBearerToken(req.headers.authorization);
  const payload = verifyAuthToken(token);

  const existingUser = await userRepository.findProfileById(payload.sub);
  if (!existingUser) {
    throw new UnauthorizedError('Authenticated user not found');
  }

  req.auth = {
    userId: payload.sub,
    email: payload.email,
    tokenType: payload.type,
  };
  req.userProfile = existingUser;

  if (userRepository.findDefaultAddressCoords) {
    req.customerCoords = await userRepository.findDefaultAddressCoords(payload.sub);
  }
}

export function createRequireAuth(userRepository: UserRepository): RequestHandler {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> => {
    await attachAuthenticatedContext(req, userRepository);
    next();
  };
}

export function createOptionalAuth(userRepository: UserRepository): RequestHandler {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.headers.authorization) {
      next();
      return;
    }

    await attachAuthenticatedContext(req, userRepository);
    next();
  };
}
