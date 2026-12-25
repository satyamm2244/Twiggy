import { ZodError } from 'zod';
import { AppError, ERROR_CODES, type McpToolError } from '@twiggy-genie/shared';
import { logger } from '../utils/logger.js';

export type McpCallToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

export function createToolSuccessResult<T extends Record<string, unknown>>(
  data: T,
): McpCallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

export function mapToolError(err: unknown, toolName: string): McpToolError {
  if (err instanceof AppError) {
    return {
      code: err.code,
      message: err.message,
      ...(err.details && err.details.length > 0 ? { details: err.details } : {}),
    };
  }

  if (err instanceof ZodError) {
    return {
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Invalid tool arguments',
      details: err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }

  // Never expose stack traces, SQL, secrets, or internal details to MCP clients.
  logger.error('Unhandled MCP tool error', {
    toolName,
    error: err instanceof Error ? err.message : String(err),
  });

  return {
    code: ERROR_CODES.INTERNAL_ERROR,
    message: 'An unexpected error occurred while executing this tool.',
  };
}

export function createToolErrorResult(err: unknown, toolName: string): McpCallToolResult {
  const payload = mapToolError(err, toolName);
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify({ error: payload }) }],
  };
}

export async function runMcpTool<T extends Record<string, unknown>>(
  toolName: string,
  handler: () => Promise<T>,
): Promise<McpCallToolResult> {
  try {
    const result = await handler();
    return createToolSuccessResult(result);
  } catch (err) {
    return createToolErrorResult(err, toolName);
  }
}
