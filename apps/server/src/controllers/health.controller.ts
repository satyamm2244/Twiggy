import type { Request, Response } from 'express';
import { HTTP_STATUS, SERVER_SERVICE_NAME, type HealthResponse } from '@twiggy-genie/shared';
import { env } from '../config/env.js';

export function getHealth(_req: Request, res: Response<HealthResponse>): void {
  const payload: HealthResponse = {
    status: 'ok',
    service: SERVER_SERVICE_NAME,
    environment: env.NODE_ENV,
    version: process.env.npm_package_version ?? '0.1.0',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
  };

  res.status(HTTP_STATUS.OK).json(payload);
}
