import '@/test/mockTanstackRouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@ploutizo/ui/components/tooltip';
import type { ImportReviewRow } from '@ploutizo/types';
import type * as QueryClientModule from '@/lib/queryClient';
import {
  makeImportDraft,
  makeImportDraftRow,
} from '../test-fixtures/importDraft';
import { ImportDraftReview } from './ImportDraftReview';

type ListPath =
  '/api/accounts' | '/api/categories' | '/api/households/members' | '/api/tags';

const api = vi.hoisted(() => ({
  lists: {} as Record<string, unknown[]>,
  failing: new Set<string>(),
}));

vi.mock('@/lib/queryClient', async (importOriginal) => ({
  ...(await importOriginal<typeof QueryClientModule>()),
  apiFetch: async (path: string) => {
    const list = path.split('?')[0];
    // Long enough for the loading state to render, as it does for a member.
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (api.failing.has(list)) throw new Error(`${list} failed`);
    return { data: api.lists[list] ?? [] };
  },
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
  api.failing.add(path);
  return {
    user,
    retry: async () => {
      api.failing.delete(path);
      await user.click(
        await screen.findByRole('button', { name: `Retry loading ${label}` })
      );
    },
  };
};

describe('ImportDraftReview when a list fails to load', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.failing.clear();
    api.lists = {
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
    api.lists['/api/categories'] = [];
    renderReview({ reviewCategoryId: null });

    const picker = await screen.findByRole('combobox', {
      name: 'Category for Coffee',
    });
    await waitFor(() => expect(picker).toHaveTextContent('Select category'));
    expect(picker).toBeEnabled();
    expect(screen.queryByText(/Couldn't load/)).not.toBeInTheDocument();
  });
});
