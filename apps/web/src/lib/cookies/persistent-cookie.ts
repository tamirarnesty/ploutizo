import { createIsomorphicFn } from '@tanstack/react-start';
import { useSyncExternalStore } from 'react';
import { cookieValueFrom } from './cookie-value';
import { getRequestCookie } from './request-cookie.server';

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export const COOKIE_ATTRIBUTES = `; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;

const writeListeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  writeListeners.add(listener);
  // Another tab may have written it meanwhile, and cookies announce nothing.
  window.addEventListener('focus', listener);
  return () => {
    writeListeners.delete(listener);
    window.removeEventListener('focus', listener);
  };
};

/** Readable on the server too, so the first render already uses the viewer's preference. */
export const readCookie = createIsomorphicFn()
  .client((name: string) => cookieValueFrom(document.cookie, name))
  .server((name: string) => getRequestCookie(name));

/** `value` must need no cookie encoding, so it reads back the same however many times it is decoded. */
export const writeCookie = (name: string, value: string) => {
  document.cookie = `${name}=${value}${COOKIE_ATTRIBUTES}`;
  for (const listener of writeListeners) {
    listener();
  }
};

/** A cookie's value, kept current with writes by this tab and, on focus, by others. */
export const useCookie = (name: string) => {
  const read = () => readCookie(name);
  return useSyncExternalStore(subscribe, read, read);
};
