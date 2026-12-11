import { describe, expect, it } from 'vitest';
import type { TelemetryAttributes } from '../attributes';

describe('telemetry attribute schemas', () => {
  it('rejects attributes outside the operation schema at compile time', () => {
    const attrs: TelemetryAttributes<'browser.api_request'> = {
      status: 200,
      // @ts-expect-error entity identifiers are not part of list telemetry
      accountId: '550e8400-e29b-41d4-a716-446655440000',
    };

    expect(attrs.status).toBe(200);
  });
});
