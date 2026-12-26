import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvitedMemberRow } from './InvitedMemberRow';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('InvitedMemberRow', () => {
  // Toronto's clocks went back between these instants, and UTC's did not.
  it.each(['UTC', 'America/Toronto', 'Pacific/Kiritimati'])(
    'counts from the given time, running in %s',
    (processZone) => {
      vi.stubEnv('TZ', processZone);
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));

      render(
        <InvitedMemberRow
          invitation={{
            id: 'inv_1',
            email: 'grace@example.com',
            status: 'pending',
            createdAt: '2026-10-31T12:00:00.000Z',
            expiresAt: '2026-11-30T12:00:00.000Z',
          }}
          fetchedAt={Date.parse('2026-11-03T00:30:00.000Z')}
          onRevoke={vi.fn()}
        />
      );

      expect(screen.getByText('Invited 3 days ago')).toBeInTheDocument();
      expect(screen.getByText('· Expires in 28 days')).toBeInTheDocument();
    }
  );
});
