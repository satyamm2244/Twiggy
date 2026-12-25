import jwt, { type SignOptions } from 'jsonwebtoken';
import { InternalServerError, UnauthorizedError } from '@twiggy-genie/shared';
import { env } from '../config/env.js';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  type: 'access' | 'eval';
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET ?? env.JWT_SECRET;
  if (!secret || secret.trim().length < 32) {
    throw new InternalServerError('JWT_SECRET is not configured (minimum 32 characters required)');
  }
  return secret;
}

export function signAuthToken(payload: AuthTokenPayload): { token: string; expiresIn: string } {
  const secret = getJwtSecret();
  const expiresIn = env.JWT_EXPIRES_IN;
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: expiresIn as SignOptions['expiresIn'],
  };

  const token = jwt.sign(payload, secret, options);
  return { token, expiresIn };
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const secret = getJwtSecret();

  try {
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.email !== 'string' ||
      (decoded.type !== 'access' && decoded.type !== 'eval')
    ) {
      throw new UnauthorizedError('Invalid authentication token payload');
    }

    return {
      sub: decoded.sub,
      email: decoded.email,
      type: decoded.type,
    };
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof InternalServerError) {
      throw err;
    }
    throw new UnauthorizedError('Invalid or expired authentication token');
  }
}
