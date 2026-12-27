import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAccount } from '@/test/overlayFixtures';
import { fakeListApi } from '@/test/fakeListApi';
import type * as QueryClientModule from '@/lib/queryClient';
import { AccountForm } from './AccountForm';

const OWNERS_PATH = '/api/accounts/acct-checking/members';
const MEMBERS_PATH = '/api/households/members';
const ADA_ID = '123e4567-e89b-12d3-a456-426614174000';
const ALAN_ID = '123e4567-e89b-12d3-a456-426614174001';

const { requests } = vi.hoisted(() => ({
  requests: [] as { path: string; init?: RequestInit }[],
}));

vi.mock('@/lib/queryClient', async (importOriginal) => {
  const { fetchFakeList } = await import('@/test/fakeListApi');
  return {
    ...(await importOriginal<typeof QueryClientModule>()),
    apiFetch: (path: string, _schema: unknown, init?: RequestInit) => {
      requests.push({ path, init });
      return fetchFakeList(path);
    },
  };
});

vi.mock('@clerk/tanstack-react-start', () => ({
  useUser: () => ({ user: { id: 'user_1' } }),
}));

const renderForm = () => {
  const onClose = vi.fn();
  const dirtyRef = { current: () => false };
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AccountForm
        account={mockAccount()}
        onClose={onClose}
        dirtyRef={dirtyRef}
      />
    </QueryClientProvider>
  );
  return { onClose, dirtyRef };
};

const saves = () => requests.filter(({ init }) => init?.method === 'PATCH');

describe("AccountForm when the account's owners fail to load", () => {
  beforeEach(() => {
    requests.length = 0;
    fakeListApi.failing.clear();
    fakeListApi.lists = {
      [OWNERS_PATH]: [
        { id: 'am_1', accountId: 'acct-checking', memberId: ALAN_ID },
      ],
      [MEMBERS_PATH]: [
        {
          id: ADA_ID,
          externalId: 'user_1',
          email: 'ada@example.com',
          firstName: 'Ada',
          lastName: null,
          imageUrl: null,
        },
        {
          id: ALAN_ID,
          externalId: 'user_2',
          email: 'alan@example.com',
          firstName: 'Alan',
          lastName: null,
          imageUrl: null,
        },
      ],
    };
  });

  it('says so, and a retry selects the saved owners and keeps what was typed', async () => {
    const user = userEvent.setup();
    fakeListApi.failing.add(OWNERS_PATH);
    const { dirtyRef } = renderForm();

    expect(await screen.findByText("Couldn't load owners")).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Ada' })
    ).not.toBeInTheDocument();

    const name = screen.getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Bills');

    fakeListApi.failing.clear();
    await user.click(
      screen.getByRole('button', { name: 'Try again to load owners' })
    );

    expect(await screen.findByRole('button', { name: 'Alan' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Ada' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.getByLabelText('Name')).toHaveValue('Bills');

    // Only the name is left to discard, so putting it back leaves nothing.
    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Chequing');
    expect(dirtyRef.current()).toBe(false);
  });

  it("can't save over the owners until they load", async () => {
    const user = userEvent.setup();
    fakeListApi.failing.add(OWNERS_PATH);
    const { onClose } = renderForm();
    await screen.findByText("Couldn't load owners");

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(screen.getByText('Owners').parentElement).toHaveAttribute(
        'data-invalid'
      )
    );
    expect(saves()).toEqual([]);
    // Nobody can be picked yet, so asking for an owner would mislead.
    expect(
      screen.queryByText(/Choose at least one owner/)
    ).not.toBeInTheDocument();

    fakeListApi.failing.clear();
    await user.click(
      screen.getByRole('button', { name: 'Try again to load owners' })
    );
    await screen.findByRole('button', { name: 'Alan' });
    expect(
      screen.queryByText(/Choose at least one owner/)
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(JSON.parse(saves()[0].init?.body as string)).toMatchObject({
      memberIds: [ALAN_ID],
    });
  });

  it('loads both lists from one retry when the household members failed too', async () => {
    const user = userEvent.setup();
    fakeListApi.failing.add(OWNERS_PATH).add(MEMBERS_PATH);
    renderForm();

    await user.click(
      await screen.findByRole('button', { name: 'Try again to load owners' })
    );
    await screen.findByRole('button', { name: 'Try again to load owners' });

    fakeListApi.failing.clear();
    await user.click(
      screen.getByRole('button', { name: 'Try again to load owners' })
    );

    expect(await screen.findByRole('button', { name: 'Alan' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('asks for an owner on save once the lists load and none is selected', async () => {
    const user = userEvent.setup();
    fakeListApi.lists[OWNERS_PATH] = [];
    renderForm();

    expect(await screen.findByRole('button', { name: 'Ada' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText(/Choose at least one owner/)
    ).toBeInTheDocument();
    expect(saves()).toEqual([]);
  });
});
