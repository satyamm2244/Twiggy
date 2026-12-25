import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentSseEvent } from '@twiggy-genie/shared';
import { ApiClientError, twiggyApi } from './api';
import { formatInr, readStoredToken, writeStoredToken } from './session';

function createSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe('session helpers', () => {
  it('formats INR amounts with rupee symbol', () => {
    const formatted = formatInr(1234.5);
    expect(formatted).toContain('1,234.5');
    expect(formatted).toContain('₹');
  });

  it('handles SSR environments safely without window', () => {
    expect(readStoredToken()).toBeNull();
    expect(() => writeStoredToken('tok')).not.toThrow();
    expect(() => writeStoredToken(null)).not.toThrow();
  });
});

describe('twiggyApi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws ApiClientError with backend code and message on HTTP errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: 'ALLERGEN_CONFLICT',
              message: 'Dish contains peanuts which are blocked in your profile.',
            },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    await expect(twiggyApi.addCartItem('tok-1', 'D0001', 1)).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 400,
      code: 'ALLERGEN_CONFLICT',
      message: 'Dish contains peanuts which are blocked in your profile.',
    });
  });

  it('parses chunked SSE events including tool_call_start, tool_call_result, and text_delta', async () => {
    const frame1 =
      'data: {"type":"tool_call_start","callId":"c1","toolName":"search_restaurants","source":"mcp","args":{"city":"Bengaluru"}}\n\n';
    const frame2 =
      'data: {"type":"tool_call_result","trace":{"callId":"c1","toolName":"search_restaurants","source":"mcp","args":{"city":"Bengaluru"},"ok":true,"durationMs":12,"summary":"Found 3 restaurant(s)."}}\n\n';
    const frame3 = 'data: {"type":"text_delta","delta":"Here are 3 options."}\n\n';

    const midpoint = Math.floor(frame1.length / 2);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            createSseStream([frame1.slice(0, midpoint), frame1.slice(midpoint), frame2, frame3]),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          ),
        ),
    );

    const received: AgentSseEvent[] = [];
    await twiggyApi.streamConversationMessage({
      token: 'tok-1',
      conversationId: 'conv-1',
      content: 'Find restaurants',
      onEvent: (event) => received.push(event),
    });

    expect(received).toHaveLength(3);
    expect(received[0]?.type).toBe('tool_call_start');
    expect(received[1]?.type).toBe('tool_call_result');
    expect(received[2]).toEqual({ type: 'text_delta', delta: 'Here are 3 options.' });
  });

  it('raises ApiClientError when SSE endpoint returns HTTP 429 before streaming', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: 'RATE_LIMITED',
              message: 'Too many agent requests. Please wait a moment.',
            },
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    await expect(
      twiggyApi.streamConversationMessage({
        token: 'tok-1',
        conversationId: 'conv-1',
        content: 'Hello',
        onEvent: vi.fn(),
      }),
    ).rejects.toBeInstanceOf(ApiClientError);
  });

  it('forwards optional highValueApprovalToken to confirmConversationOrder', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 'ord-1' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await twiggyApi.confirmConversationOrder('tok-1', 'conv-1', {
      confirmationId: 'conf-abc',
      highValueApprovalToken: 'hv-xyz',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/conversations/conv-1/confirm-order');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      confirmationId: 'conf-abc',
      highValueApprovalToken: 'hv-xyz',
    });
  });
});
