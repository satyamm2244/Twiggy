import type { IncomingMessage } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Router, type RequestHandler, type Response, type Router as ExpressRouter } from 'express';
import { UnauthorizedError } from '@twiggy-genie/shared';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { logger } from '../utils/logger.js';
import type { McpServices } from './context.js';
import { createTwiggyMcpServer } from './server.factory.js';

function sendMethodNotAllowed(res: Response): void {
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Method not allowed. This MCP endpoint operates in stateless Streamable HTTP mode.',
    },
    id: null,
  });
}

export function createMcpRouter(services: McpServices, requireAuth: RequestHandler): ExpressRouter {
  const router: ExpressRouter = Router();

  // Authenticate every HTTP request independently via Bearer token before initializing MCP.
  router.use(requireAuth);

  router.post('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    if (!req.auth || !req.userProfile) {
      throw new UnauthorizedError('Authentication required');
    }

    const mcpServer = createTwiggyMcpServer(services, {
      userId: req.auth.userId,
      userProfile: req.userProfile,
      customerCoords: req.customerCoords ?? null,
    });

    const transport = new StreamableHTTPServerTransport({
      // Stateless mode: no session IDs, no shared in-memory session map, zero cross-user leakage.
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    let cleanedUp = false;
    const cleanup = (): void => {
      if (cleanedUp) {
        return;
      }
      cleanedUp = true;
      void transport.close().catch(() => {});
      void mcpServer.close().catch(() => {});
    };

    res.once('close', cleanup);
    res.once('finish', cleanup);

    try {
      await mcpServer.connect(transport);
      // Tools read authenticated identity exclusively from closure-bound userContext, not req.auth/extra.authInfo.
      await transport.handleRequest(req as unknown as IncomingMessage, res, req.body);
    } catch (err) {
      logger.error('MCP transport error', {
        error: err instanceof Error ? err.message : String(err),
      });
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: 'Internal server error',
          },
          id: null,
        });
      }
      cleanup();
    }
  });

  router.get('/', (_req, res) => sendMethodNotAllowed(res));
  router.delete('/', (_req, res) => sendMethodNotAllowed(res));

  return router;
}
