import { useRef } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeListApi } from '@/test/fakeListApi';
import { CategorySelect } from '@/components/categories/CategorySelect';
import { MemberToggleGroup } from '@/components/members/MemberToggleGroup';
import { TransactionTagPicker } from '@/components/transactions/TransactionTagPicker';
import { useGetCategories } from '@/lib/data-access/categories';
import { useGetHouseholdMembers } from '@/lib/data-access/household';
import { getListStatus } from '@/lib/data-access/listStatus';
import type * as QueryClientModule from '@/lib/queryClient';
import { ListLoadError } from './ListLoadError';

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: (await import('@/test/fakeListApi')).fetchFakeList,
}));

const onMembersChange = vi.fn();

const Categories = () => {
  const query = useGetCategories();
  return (
    <CategorySelect
      categories={query.data ?? []}
      status={getListStatus(query)}
      onRetry={() => void query.refetch()}
      value=""
      onValueChange={vi.fn()}
      ariaLabel="Category"
    />
  );
};

const Members = () => {
  const query = useGetHouseholdMembers();
  return (
    <MemberToggleGroup
      members={query.data ?? []}
      status={getListStatus(query)}
      onRetry={() => void query.refetch()}
      value={[]}
      onChange={onMembersChange}
    />
  );
};

const Tags = () => (
  <TransactionTagPicker value={[]} onChange={vi.fn()} inputAriaLabel="Tags" />
);

const LISTS = [
  {
    path: '/api/categories',
    label: 'categories',
    Control: Categories,
    control: () => screen.findByRole('combobox', { name: 'Category' }),
  },
  {
    path: '/api/households/members',
    label: 'members',
    Control: Members,
    control: () => screen.findByRole('button', { name: 'Ada Lovelace' }),
  },
  {
    path: '/api/tags',
    label: 'tags',
    Control: Tags,
    control: () => screen.findByRole('combobox', { name: 'Tags' }),
  },
];

const renderWithQueries = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {ui}
    </QueryClientProvider>
  );

const retryButton = (label: string) =>
  screen.findByRole('button', { name: `Try again to load ${label}` });

/** Lays out the message, which jsdom gives no size. */
const placeMessage = (button: HTMLElement) => {
  vi.spyOn(button.parentElement!, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 100, 300, 40)
  );
};

describe('ListLoadError', () => {
  beforeEach(() => {
    onMembersChange.mockClear();
    fakeListApi.failing.clear();
    fakeListApi.lists = {
      '/api/categories': [{ id: 'cat_1', name: 'Dining' }],
      '/api/households/members': [
        {
          id: 'member_1',
          email: 'ada@example.com',
          firstName: 'Ada',
          lastName: 'Lovelace',
          imageUrl: null,
        },
      ],
      '/api/tags': [{ id: 'tag_1', name: 'Holiday', archivedAt: null }],
    };
  });

  it.each(LISTS)(
    'keeps the $label message, button and focus through a failed retry, then focuses the control',
    async ({ path, label, Control, control }) => {
      const user = userEvent.setup();
      fakeListApi.failing.add(path);
      renderWithQueries(<Control />);

      const button = await retryButton(label);
      const message = screen.getByText(`Couldn't load ${label}`);
      await user.click(button);
      await waitFor(() =>
        expect(button).toHaveAttribute('aria-disabled', 'true')
      );
      expect(message).toBeInTheDocument();
      expect(button).toHaveFocus();

      await waitFor(() =>
        expect(button).not.toHaveAttribute('aria-disabled', 'true')
      );
      expect(message).toBeInTheDocument();
      expect(button).toHaveFocus();

      fakeListApi.failing.clear();
      await user.click(button);
      const loaded = await control();
      expect(message).not.toBeInTheDocument();
      await waitFor(() => expect(loaded).toHaveFocus());
    }
  );

  it('leaves the focus alone when the member has moved on', async () => {
    const user = userEvent.setup();
    fakeListApi.failing.add('/api/categories');
    renderWithQueries(
      <>
        <Categories />
        <input aria-label="Description" />
      </>
    );

    const button = await retryButton('categories');
    fakeListApi.failing.clear();
    await user.click(button);
    await user.click(screen.getByLabelText('Description'));
    await screen.findByRole('combobox', { name: 'Category' });

    expect(screen.getByLabelText('Description')).toHaveFocus();
  });

  it("can't be pressed while it tries again", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const Retrying = () => (
      <ListLoadError
        label="tags"
        status="retrying"
        onRetry={onRetry}
        controlRef={useRef<HTMLElement>(null)}
      />
    );
    render(<Retrying />);

    const button = await retryButton('tags');
    await user.click(button);
    button.focus();
    await user.keyboard('{Enter}');
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('drops a second tap where the message was, and takes a later one', async () => {
    const user = userEvent.setup();
    fakeListApi.failing.add('/api/households/members');
    renderWithQueries(<Members />);

    const button = await retryButton('members');
    placeMessage(button);
    fakeListApi.failing.clear();
    await user.click(button);
    const member = await screen.findByRole('button', { name: 'Ada Lovelace' });
    await waitFor(() => expect(member).toHaveFocus());

    const tap = { clientX: 150, clientY: 120, detail: 1 };
    fireEvent.click(member, tap);
    await user.keyboard('{Enter}');
    expect(onMembersChange).not.toHaveBeenCalled();

    await new Promise((resolve) => setTimeout(resolve, 550));
    fireEvent.click(member, tap);
    expect(onMembersChange).toHaveBeenCalledExactlyOnceWith(['member_1']);
  });

  it('announces each failed list once, however often it shows', async () => {
    fakeListApi.failing.add('/api/categories').add('/api/tags');
    renderWithQueries(
      <>
        <Categories />
        <Categories />
        <Tags />
      </>
    );

    await waitFor(() =>
      expect(screen.getAllByText(/Couldn't load/)).toHaveLength(3)
    );
    expect(
      screen.getAllByRole('alert').map((alert) => alert.textContent)
    ).toEqual(["Couldn't load categories", "Couldn't load tags"]);
  });
});
