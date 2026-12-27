import { auth } from '@clerk/tanstack-react-start/server';
import { setResponseHeader } from '@tanstack/react-start/server';
import { toAccessState } from './access-state';
import type { AccessState } from './access-state';

export const getRequestSession = async (): Promise<AccessState> => {
  const { isAuthenticated, userId, orgId } = await auth();
  const session = toAccessState({ isAuthenticated, userId, orgId });
  if (session.status !== 'signed-out') {
    setResponseHeader('Cache-Control', 'private, no-store');
  }
  return session;
};

export const getRequestBearer = async () => {
  const { getToken } = await auth();
  return getToken();
};
