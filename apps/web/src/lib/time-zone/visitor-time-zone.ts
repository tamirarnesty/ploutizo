import { tz } from '@date-fns/tz';
import { toCalendarDate } from '@ploutizo/utils/dashboard-period';
import { createIsomorphicFn } from '@tanstack/react-start';
import { COOKIE_ATTRIBUTES, readCookie } from '@/lib/cookies/persistent-cookie';

const TIME_ZONE_COOKIE = 'tz';

/** Runs in the head of every page, so later requests tell the server the browser's zone. */
export const TIME_ZONE_SCRIPT = `document.cookie='${TIME_ZONE_COOKIE}='+Intl.DateTimeFormat().resolvedOptions().timeZone+'${COOKIE_ATTRIBUTES}'`;

// The cookie comes from the browser, and `Intl` throws on a zone it doesn't know.
const supportedTimeZone = (timeZone = 'UTC') => {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone });
    return timeZone;
  } catch {
    return 'UTC';
  }
};

export const visitorTimeZone = createIsomorphicFn()
  .client(() =>
    supportedTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
  )
  .server(() => supportedTimeZone(readCookie(TIME_ZONE_COOKIE)));

/** `YYYY-MM-DD` for the current day in that zone. */
export const calendarDateIn = (timeZone: string) =>
  toCalendarDate(tz(timeZone)(new Date()));
