import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiResponseContractError, apiFetch } from './queryClient';

const answer = (body: ReadableStream | string) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(body)))
  );

describe('reading an answer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports a connection lost halfway as that, not as a wrong answer', async () => {
    const lost = new TypeError('network error');
    answer(
      new ReadableStream({
        start: (controller) => controller.error(lost),
      })
    );

    await expect(apiFetch('/api/cards', z.object({}))).rejects.toBe(lost);
  });

  it('reports an answer that is not JSON as a wrong answer', async () => {
    answer('<html></html>');

    await expect(apiFetch('/api/cards', z.object({}))).rejects.toBeInstanceOf(
      ApiResponseContractError
    );
  });
});
