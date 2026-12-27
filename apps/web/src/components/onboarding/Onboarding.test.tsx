import { render, screen } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import { Onboarding } from './Onboarding';
import type { CreateOrganization } from '@clerk/tanstack-react-start';
import type { ComponentProps } from 'react';

type FormProps = ComponentProps<typeof CreateOrganization>;

// Stands in for Clerk's form, and shows where it goes once it has made a household.
vi.mock('@clerk/tanstack-react-start', () => ({
  CreateOrganization: ({ afterCreateOrganizationUrl: after }: FormProps) => (
    <output>{typeof after === 'function' ? after({} as never) : after}</output>
  ),
}));

const openOnboarding = async (href: string) => {
  render(
    <RouterProvider
      router={createRouter({
        routeTree: createRootRoute({ component: Onboarding }),
        history: createMemoryHistory({ initialEntries: [href] }),
      })}
    />
  );
  return screen.findByRole('status');
};

describe('Onboarding', () => {
  it('goes on to the requested page once the household exists', async () => {
    expect(
      await openOnboarding(
        '/onboarding?redirect_url=%2Ftransactions%3Fsearch%3D%25222024%2522'
      )
    ).toHaveTextContent('/transactions?search=%222024%22');
  });

  it.each([
    ['no return path', '/onboarding'],
    ['another site', '/onboarding?redirect_url=https%3A%2F%2Fevil.example%2F'],
  ])('goes on to the dashboard with %s', async (_, href) => {
    expect(await openOnboarding(href)).toHaveTextContent('/dashboard');
  });
});
