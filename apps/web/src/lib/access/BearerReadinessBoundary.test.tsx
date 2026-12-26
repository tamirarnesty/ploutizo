import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { householdJwt } from '@/test/jwt-fixture';
import { AppAuthShell } from '@/app/AppAuthShell';
import { createTestClerk } from '@/test/clerk-browser-fixture';
import {
  renderAccessShellTree,
  resetAccessShellTestState,
} from '@/test/access-shell-harness';
import { BearerReadinessBoundary } from './BearerReadinessBoundary';
import type { ReactNode } from 'react';

const householdAJwt = householdJwt('user_a', 'org_a');

const renderBoundaryShell = async (
  clerk = createTestClerk({
    isSignedIn: true,
    userId: 'user_a',
    orgId: 'org_a',
    getToken: vi.fn((options?: { skipCache?: boolean }) =>
      Promise.resolve(options?.skipCache ? householdAJwt : null)
    ),
  })
) => {
  const shell = ({ children }: { children: ReactNode }) => (
    <AppAuthShell clerk={clerk}>
      <BearerReadinessBoundary>{children}</BearerReadinessBoundary>
    </AppAuthShell>
  );

  return renderAccessShellTree({ shell });
};

describe('BearerReadinessBoundary', () => {
  afterEach(() => {
    resetAccessShellTestState();
  });

  it('shows bearer blocked UI when household bearer cannot be resolved', async () => {
    const { view } = await renderBoundaryShell(
      createTestClerk({
        isSignedIn: true,
        userId: 'user_a',
        orgId: 'org_a',
        getToken: vi.fn(() => Promise.resolve(null)),
      })
    );

    await waitFor(() => {
      expect(
        view.getByRole('heading', { name: "Couldn't verify your session" })
      ).toBeInTheDocument();
    });
  });

  it('shows route content once signed-out access is ready', async () => {
    const { view } = await renderBoundaryShell(
      createTestClerk({ isSignedIn: false })
    );

    await waitFor(() => {
      expect(view.getByTestId('index-page')).toBeInTheDocument();
    });
  });

  it('shows a pending skeleton until the household bearer is ready', async () => {
    let releaseToken: (token: string | null) => void = () => {
      throw new Error('releaseToken called before getToken');
    };
    const tokenPromise = new Promise<string | null>((resolve) => {
      releaseToken = resolve;
    });
    const getToken = vi.fn(async (options?: { skipCache?: boolean }) => {
      if (options?.skipCache) {
        return tokenPromise;
      }
      return null;
    });

    const { view } = await renderBoundaryShell(
      createTestClerk({
        isSignedIn: true,
        userId: 'user_a',
        orgId: 'org_a',
        getToken,
      })
    );

    expect(view.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(view.queryByTestId('index-page')).not.toBeInTheDocument();

    releaseToken(householdAJwt);

    await waitFor(() => {
      expect(view.getByTestId('index-page')).toBeInTheDocument();
    });
    expect(
      view.queryByRole('status', { name: 'Loading' })
    ).not.toBeInTheDocument();
  });
});
