import { describe, expect, it } from 'vitest';
import { enforceAccessPolicy } from './enforce-access-policy';
import type { AccessState } from './access-state';

const signedOut: AccessState = { status: 'signed-out' };
const signedInWithHousehold: AccessState = {
  status: 'signed-in-with-active-household',
  signedInMemberId: 'user_123',
  activeHouseholdId: 'org_123',
};

describe('enforceAccessPolicy', () => {
  it('does not redirect while Clerk identity is still loading on the client', async () => {
    await expect(
      enforceAccessPolicy(
        { access: signedOut, identityLoaded: false },
        'active-household',
        '/accounts'
      )
    ).resolves.toBeUndefined();
  });

  it('redirects a signed-in visitor off a guest route before bearer readiness', async () => {
    await expect(
      enforceAccessPolicy(
        { access: signedInWithHousehold, identityLoaded: true },
        'guest',
        '/sign-in'
      )
    ).rejects.toThrow();
  });
});
