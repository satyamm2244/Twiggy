import crypto from 'node:crypto';
import {
  ConflictError,
  UnauthorizedError,
  type AuthResponse,
  type EvalTokenRequest,
  type EvalTokenResponse,
  type LoginRequest,
  type RegisterRequest,
  type UserProfile,
} from '@twiggy-genie/shared';
import type { UserRepository } from '../repositories/user.repository.js';
import { signAuthToken } from '../utils/jwt.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

export interface AuthService {
  signup(input: RegisterRequest): Promise<AuthResponse>;
  login(input: LoginRequest): Promise<AuthResponse>;
  getProfile(userId: string): Promise<UserProfile>;
  createEvalToken(input: EvalTokenRequest): Promise<EvalTokenResponse>;
}

export function createAuthService(userRepository: UserRepository): AuthService {
  return {
    async signup(input: RegisterRequest): Promise<AuthResponse> {
      const existing = await userRepository.findByEmailForAuth(input.email);
      if (existing) {
        throw new ConflictError('An account with this email already exists');
      }

      const passwordHash = await hashPassword(input.password);
      const user = await userRepository.createUserWithProfile({
        name: input.name,
        email: input.email,
        passwordHash,
        ...(input.phone ? { phone: input.phone } : {}),
        isEvalUser: false,
        profile: {
          diet: input.diet,
          allergens: input.allergens,
          ...(input.city ? { city: input.city } : {}),
          ...(input.budget !== undefined ? { defaultBudgetInr: input.budget } : {}),
        },
        ...(input.address ? { address: input.address } : {}),
      });

      const { token, expiresIn } = signAuthToken({
        sub: user.id,
        email: user.email,
        type: 'access',
      });

      return {
        accessToken: token,
        tokenType: 'Bearer',
        expiresIn,
        user,
      };
    },

    async login(input: LoginRequest): Promise<AuthResponse> {
      const record = await userRepository.findByEmailForAuth(input.email);
      if (!record) {
        throw new UnauthorizedError('Invalid email or password');
      }

      const isValid = await verifyPassword(input.password, record.passwordHash);
      if (!isValid) {
        throw new UnauthorizedError('Invalid email or password');
      }

      const { token, expiresIn } = signAuthToken({
        sub: record.id,
        email: record.email,
        type: 'access',
      });

      return {
        accessToken: token,
        tokenType: 'Bearer',
        expiresIn,
        user: record.user,
      };
    },

    async getProfile(userId: string): Promise<UserProfile> {
      const user = await userRepository.findProfileById(userId);
      if (!user) {
        throw new UnauthorizedError('Authenticated user no longer exists');
      }
      return user;
    },

    async createEvalToken(input: EvalTokenRequest): Promise<EvalTokenResponse> {
      const uniqueId = crypto.randomUUID();
      const randomPassword = crypto.randomBytes(32).toString('base64url');
      const passwordHash = await hashPassword(randomPassword);

      const user = await userRepository.createUserWithProfile({
        name: `Eval User ${uniqueId.slice(0, 8)}`,
        email: `eval-${uniqueId}@eval.twiggy-genie.local`,
        passwordHash,
        isEvalUser: true,
        profile: {
          diet: input.diet,
          allergens: input.allergens,
          city: input.city,
          defaultBudgetInr: input.budget,
        },
      });

      const { token } = signAuthToken({
        sub: user.id,
        email: user.email,
        type: 'eval',
      });

      return { token };
    },
  };
}
