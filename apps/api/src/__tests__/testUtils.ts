import { Hono as HonoConstructor } from 'hono';
import { createOrgContext } from '@ploutizo/db/org';
import { registerApiErrorHandlers } from '../lib/apiErrorResponse';
import type { Hono } from 'hono';
import type { AppEnv } from '../types';

export const TEST_ORG_ID = 'org_test123';

/** Route test app with a signed-in member and household, plus shared error handlers. */
export const createRouteTestApp = (
  configure: (testApp: Hono<AppEnv>) => void,
  orgId = TEST_ORG_ID
): Hono<AppEnv> => {
  const app = new HonoConstructor<AppEnv>();
  app.use('*', async (c, next) => {
    c.set('principal', { signedInMemberId: 'user_clerk_abc' });
    c.set('org', createOrgContext(orgId));
    await next();
  });
  configure(app);
  registerApiErrorHandlers(app);
  return app;
};
