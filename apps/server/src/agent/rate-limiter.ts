import { AppError, ERROR_CODES } from '@twiggy-genie/shared';

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests. Please wait a moment and try again.') {
    super({
      message,
      statusCode: 429,
      code: ERROR_CODES.BAD_REQUEST,
    });
  }
}

export interface UserRateLimiter {
  consume(userId: string, now?: number): void;
  reset(): void;
}

export function createUserRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
}): UserRateLimiter {
  const hitsByUser = new Map<string, number[]>();

  return {
    consume(userId: string, now: number = Date.now()): void {
      const windowStart = now - options.windowMs;
      const existing = hitsByUser.get(userId) ?? [];
      const active = existing.filter((timestamp) => timestamp > windowStart);

      if (active.length >= options.maxRequests) {
        hitsByUser.set(userId, active);
        throw new RateLimitError(
          `Rate limit exceeded (${options.maxRequests} messages per ${Math.round(options.windowMs / 1000)}s). Please try again shortly.`,
        );
      }

      active.push(now);
      hitsByUser.set(userId, active);
    },

    reset(): void {
      hitsByUser.clear();
    },
  };
}
