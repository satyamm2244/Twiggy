import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  API_ROUTES,
  ERROR_CODES,
  HTTP_STATUS,
  SERVER_SERVICE_NAME,
  apiErrorResponseSchema,
  healthResponseSchema,
} from '@twiggy-genie/shared';
import { createApp } from '../app.js';

describe('Twiggy Genie server foundation', () => {
  const app = createApp();

  it('GET /api/health returns a valid ok health payload', async () => {
    const response = await request(app).get(API_ROUTES.HEALTH);

    expect(response.status).toBe(HTTP_STATUS.OK);
    const parsed = healthResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.status).toBe('ok');
      expect(parsed.data.service).toBe(SERVER_SERVICE_NAME);
      expect(parsed.data.uptimeSeconds).toBeGreaterThanOrEqual(0);
    }
  });

  it('returns standardized 404 JSON for unknown routes', async () => {
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
    const parsed = apiErrorResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.error.code).toBe(ERROR_CODES.NOT_FOUND);
    }
  });

  it('returns 400 BAD_REQUEST for malformed JSON payloads', async () => {
    const response = await request(app)
      .post(API_ROUTES.HEALTH)
      .set('Content-Type', 'application/json')
      .send('{invalid-json');

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    const parsed = apiErrorResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.error.code).toBe(ERROR_CODES.BAD_REQUEST);
    }
  });
});
