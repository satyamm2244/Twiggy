import { ERROR_CODES, HTTP_STATUS, type ErrorCode } from '../constants/index.js';
import type { ErrorDetail } from '../types/index.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: ErrorDetail[];
  public readonly isOperational: boolean;

  constructor(options: {
    message: string;
    statusCode: number;
    code: ErrorCode;
    details?: ErrorDetail[];
    isOperational?: boolean;
  }) {
    super(options.message);
    this.name = this.constructor.name;
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
    const errorWithCapture = Error as typeof Error & {
      captureStackTrace?: (target: object, constructorOpt?: object) => void;
    };
    errorWithCapture.captureStackTrace?.(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: ErrorDetail[]) {
    super({
      message,
      statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
      code: ERROR_CODES.VALIDATION_ERROR,
      details,
    });
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details?: ErrorDetail[]) {
    super({
      message,
      statusCode: HTTP_STATUS.BAD_REQUEST,
      code: ERROR_CODES.BAD_REQUEST,
      details,
    });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super({
      message,
      statusCode: HTTP_STATUS.UNAUTHORIZED,
      code: ERROR_CODES.UNAUTHORIZED,
    });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access denied') {
    super({
      message,
      statusCode: HTTP_STATUS.FORBIDDEN,
      code: ERROR_CODES.FORBIDDEN,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super({
      message,
      statusCode: HTTP_STATUS.NOT_FOUND,
      code: ERROR_CODES.NOT_FOUND,
    });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict') {
    super({
      message,
      statusCode: HTTP_STATUS.CONFLICT,
      code: ERROR_CODES.CONFLICT,
    });
  }
}

export class InternalServerError extends AppError {
  constructor(message = 'Internal server error') {
    super({
      message,
      statusCode: HTTP_STATUS.INTERNAL_SERVER_ERROR,
      code: ERROR_CODES.INTERNAL_ERROR,
      isOperational: false,
    });
  }
}
