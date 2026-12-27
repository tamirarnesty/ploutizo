/// <reference types="vite/client" />

import { createRootRouteWithContext } from '@tanstack/react-router';
import geistLatin from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url';
import appCss from '@ploutizo/ui/globals.css?url';
import { RootDocument } from '../app/RootDocument';
import { NotFound } from '../components/not-found/NotFound';
import { ErrorBoundary } from '../components/error-boundary/ErrorBoundary';
import { installLinks, installMeta } from '../pwa/install-document';
import type { RouterContext } from '../router';

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      ...installMeta,
      {
        name: 'color-scheme',
        content: 'light dark',
      },
      {
        title: 'ploutizo',
      },
    ],
    links: [
      {
        rel: 'preload',
        href: geistLatin,
        as: 'font',
        type: 'font/woff2',
        crossOrigin: 'anonymous',
      },
      {
        rel: 'stylesheet',
        href: appCss,
      },
      ...installLinks,
    ],
  }),
  // A signed-in page names the member and household, the not-found page too.
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  shellComponent: RootDocument,
  notFoundComponent: NotFound,
  errorComponent: ErrorBoundary,
});
