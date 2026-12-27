import '@/test/mockTanstackRouter';
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@ploutizo/ui/components/tooltip';
import type { ImportReviewRow } from '@ploutizo/types';
import { fakeListApi } from '@/test/fakeListApi';
import type * as QueryClientModule from '@/lib/queryClient';
import {
  makeImportDraft,
  makeImportDraftRow,
} from '../test-fixtures/importDraft';
import { ImportDraftReview } from './ImportDraftReview';

type ListPath =
  '/api/accounts' | '/api/categories' | '/api/households/members' | '/api/tags';

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: (await import('@/test/fakeListApi')).fetchFakeList,
}));

const savedRows = vi.hoisted(() => new Map<string, ImportReviewRow>());

vi.mock('@/lib/data-access/imports/useImportReviewRow', () => ({
  useImportReviewRow: (_draftId: string, rowId: string) => savedRows.get(rowId),
}));

const dining = { id: 'cat_1', name: 'Dining' };
const tamir = {
  id: 'member_1',
  email: 'tamir@example.com',
  firstName: 'Tamir',
  lastName: 'Arnesty',
  imageUrl: null,
};
const holiday = { id: 'tag_1', name: 'Holiday', archivedAt: null };

const renderReview = (row: Partial<ImportReviewRow> = {}) => {
  const { rows, ...meta } = makeImportDraft({
    rows: [makeImportDraftRow({ reviewDescription: 'Coffee', ...row })],
  });
  savedRows.clear();
  for (const saved of rows) savedRows.set(saved.id, saved);
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TooltipProvider>
        <ImportDraftReview
          meta={meta}
          rows={rows}
          updateRow={vi.fn()}
          setSelection={vi.fn()}
          flush={() => Promise.resolve(true)}
        />
      </TooltipProvider>
    </QueryClientProvider>
  );
};

const failThenRecover = ({
  path,
  label,
}: {
  path: ListPath;
  label: string;
}) => {
  const user = userEvent.setup();
  fakeListApi.failing.add(path);
  return {
    user,
    retry: async () => {
      fakeListApi.failing.delete(path);
      await user.click(
        await screen.findByRole('button', {
          name: `Try again to load ${label}`,
        })
      );
    },
  };
};

describe('ImportDraftReview when a list fails to load', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fakeListApi.failing.clear();
    fakeListApi.lists = {
      '/api/categories': [dining],
      '/api/households/members': [tamir],
      '/api/tags': [holiday],
    };
  });

  it('says the categories failed, and a retry loads them', async () => {
    const { user, retry } = failThenRecover({
      path: '/api/categories',
      label: 'categories',
    });
    renderReview({ reviewCategoryId: null });

    expect(
      await screen.findByText("Couldn't load categories")
    ).toBeInTheDocument();

    await retry();

    await user.click(
      await screen.findByRole('combobox', { name: 'Category for Coffee' })
    );
    expect(
      await screen.findByRole('option', { name: 'Dining' })
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't load categories")
    ).not.toBeInTheDocument();
  });

  it('says the members failed, and a retry loads them', async () => {
    const { retry } = failThenRecover({
      path: '/api/households/members',
      label: 'members',
    });
    renderReview();

    expect(
      await screen.findByText("Couldn't load members")
    ).toBeInTheDocument();

    await retry();

    expect(
      await screen.findByRole('button', { name: 'Tamir Arnesty' })
    ).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load members")).not.toBeInTheDocument();
  });

  it('keeps the table and an edit in progress while the members retry', async () => {
    const { user, retry } = failThenRecover({
      path: '/api/households/members',
      label: 'members',
    });
    renderReview();

    const description = await screen.findByRole('textbox', {
      name: 'Description for Coffee',
    });
    await user.clear(description);
    await user.type(description, 'Lunch');

    await retry();
    await screen.findByRole('button', { name: 'Tamir Arnesty' });

    expect(
      screen.getByRole('textbox', { name: 'Description for Coffee' })
    ).toHaveValue('Lunch');
  });

  it('says the tags failed, and a retry loads them', async () => {
    const { retry } = failThenRecover({
      path: '/api/tags',
      label: 'tags',
    });
    renderReview({ reviewTagIds: ['tag_1'] });

    expect(await screen.findByText("Couldn't load tags")).toBeInTheDocument();

    await retry();

    expect(await screen.findByText('Holiday')).toBeInTheDocument();
  });

  it('keeps the normal picker for a household with no categories', async () => {
    fakeListApi.lists['/api/categories'] = [];
    renderReview({ reviewCategoryId: null });

    const picker = await screen.findByRole('combobox', {
      name: 'Category for Coffee',
    });
    await waitFor(() => expect(picker).toHaveTextContent('Select category'));
    expect(picker).toBeEnabled();
    expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument();
  });

  it('holds the rows back until the members load when it starts offline', async () => {
    onlineManager.setOnline(false);
    renderReview();
    expect(
      screen.queryByRole('textbox', { name: 'Description for Coffee' })
    ).not.toBeInTheDocument();

    act(() => onlineManager.setOnline(true));

    expect(
      await screen.findByRole('button', { name: 'Tamir Arnesty' })
    ).toBeInTheDocument();
  });
});
