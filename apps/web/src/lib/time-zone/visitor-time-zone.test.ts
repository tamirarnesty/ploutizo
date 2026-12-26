import { afterEach, describe, expect, it, vi } from 'vitest';
import { calendarDateIn, visitorTimeZone } from './visitor-time-zone';

// Outside Start's compiler, the server side of `visitorTimeZone` runs.
const cookie = vi.hoisted(() => ({
  value: undefined as string | undefined,
}));

vi.mock('@/lib/cookies/request-cookie.server', () => ({
  getRequestCookie: () => cookie.value,
}));

afterEach(() => {
  vi.useRealTimers();
});

describe('visitorTimeZone on the server', () => {
  it('is the zone the browser sent', () => {
    cookie.value = 'Pacific/Honolulu';

    expect(visitorTimeZone()).toBe('Pacific/Honolulu');
  });

  it.each([undefined, '', 'Not/AZone', '<script>'])(
    'is UTC when the cookie is %j',
    (value) => {
      cookie.value = value;

      expect(visitorTimeZone()).toBe('UTC');
    }
  );
});

describe('calendarDateIn', () => {
  it.each([
    ['UTC', '2026-01-01'],
    ['America/Toronto', '2025-12-31'],
    ['Pacific/Honolulu', '2025-12-31'],
    ['Pacific/Kiritimati', '2026-01-01'],
    ['Etc/GMT+12', '2025-12-31'],
  ])('is the current day in %s', (timeZone, day) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-01T02:00:00Z'));

    expect(calendarDateIn(timeZone)).toBe(day);
  });
});
